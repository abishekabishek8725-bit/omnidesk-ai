import 'dotenv/config';
import express from 'express';
import rateLimit from 'express-rate-limit';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  addRoomMessage,
  appendMessage,
  createConversation,
  createDocument,
  createProject,
  createProjectPrompt,
  createRoom,
  deleteConversation,
  deleteDocument,
  deleteProject,
  deleteProjectPrompt,
  deleteUserAccount,
  getConversationWithMessages,
  getDocumentById,
  getOrCreateUser,
  getProjectById,
  getRoomDetails,
  getRoomMembership,
  getUsageSummary,
  joinRoomByCode,
  listConversations,
  listDocuments,
  listProjectPrompts,
  listProjects,
  listRoomsForUser,
  recordUsage,
  touchConversation,
  truncateConversationFromMessage,
  updateProject,
  updateRoomMemberRole,
  updateUserProfile,
} from './src/db/repository.ts';
import {
  extractPdfContentWithGemini,
  generateCompletion,
  getProviderAvailability,
  streamCompletion,
  summarizeTextDocument,
} from './src/lib/ai-gateway.ts';
import { COUNCIL_AGENTS, getModelById, MODEL_CATALOG } from './src/lib/models.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));

// Reject cross-origin requests from unexpected origins while allowing same-origin preview iframe
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many AI requests. Please wait a moment before trying again.' },
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
});

app.use('/api', apiLimiter);

// Helper to resolve DB user from verified Firebase token
async function resolveDbUser(req: AuthRequest) {
  const token = req.user!;
  return getOrCreateUser({
    uid: token.uid,
    email: token.email ?? `${token.uid}@omnidesk.local`,
    displayName: token.name ?? null,
    photoUrl: token.picture ?? null,
  });
}

// Track live WebSocket room clients: roomId -> Set<ClientEntry>
interface WsClient {
  ws: WebSocket;
  userId: number;
  displayName: string;
  roomId: number;
}
const roomSockets = new Map<number, Set<WsClient>>();

function broadcastToRoom(roomId: number, payload: Record<string, unknown>) {
  const set = roomSockets.get(roomId);
  if (!set) return;
  const serialized = JSON.stringify(payload);
  for (const client of set) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

function getPresenceList(roomId: number) {
  const set = roomSockets.get(roomId);
  if (!set) return [];
  const seen = new Map<number, { userId: number; displayName: string }>();
  for (const client of set) {
    seen.set(client.userId, { userId: client.userId, displayName: client.displayName });
  }
  return Array.from(seen.values());
}

function parsePositiveInt(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// ---------- Public Configuration ----------
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/config', (_req, res) => {
  res.json({
    models: MODEL_CATALOG,
    councilAgents: COUNCIL_AGENTS.map(({ role, title, focus, defaultModelId }) => ({
      role,
      title,
      focus,
      defaultModelId,
    })),
    providers: getProviderAvailability(),
  });
});

// ---------- Profile & Preferences ----------
app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveDbUser(req);
    res.json({ user });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load profile' });
  }
});

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  themePreference: z.enum(['dark', 'light']).optional(),
  defaultModelId: z.string().trim().min(1).max(120).optional(),
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile update payload.' });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const updated = await updateUserProfile(dbUser.id, parsed.data);
    res.json({ user: updated });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update profile' });
  }
});

app.delete('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    const deleted = await deleteUserAccount(dbUser.id);
    if (!deleted) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete account' });
  }
});

// ---------- Projects ----------
const projectSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional().default(''),
  systemInstructions: z.string().trim().max(4000).optional().default(''),
  accentColor: z.enum(['indigo', 'blue', 'violet', 'slate', 'emerald']).optional().default('indigo'),
});

app.get('/api/projects', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    const rows = await listProjects(dbUser.id);
    res.json({ projects: rows });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to list projects' });
  }
});

app.post('/api/projects', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = projectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid project name.' });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const project = await createProject(dbUser.id, parsed.data);
    res.status(201).json({ project });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to create project' });
  }
});

app.patch('/api/projects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = parsePositiveInt(req.params.id);
    if (!projectId) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }
    const parsed = projectSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid project fields.' });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const project = await updateProject(dbUser.id, projectId, parsed.data);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.json({ project });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update project' });
  }
});

app.delete('/api/projects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = parsePositiveInt(req.params.id);
    if (!projectId) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const deleted = await deleteProject(dbUser.id, projectId);
    if (!deleted) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete project' });
  }
});

// Project Saved Prompts
const projectPromptSchema = z.object({
  title: z.string().trim().min(1).max(120),
  promptText: z.string().trim().min(1).max(8000),
});

app.get('/api/projects/:id/prompts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = parsePositiveInt(req.params.id);
    if (!projectId) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const prompts = await listProjectPrompts(dbUser.id, projectId);
    res.json({ prompts });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load saved prompts' });
  }
});

app.post('/api/projects/:id/prompts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = parsePositiveInt(req.params.id);
    if (!projectId) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }
    const parsed = projectPromptSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide both a prompt title and prompt text.' });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const prompt = await createProjectPrompt(dbUser.id, projectId, parsed.data);
    if (!prompt) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    res.status(201).json({ prompt });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to save prompt' });
  }
});

app.delete('/api/project-prompts/:promptId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const promptId = parsePositiveInt(req.params.promptId);
    if (!promptId) {
      res.status(400).json({ error: 'Invalid prompt ID.' });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const deleted = await deleteProjectPrompt(dbUser.id, promptId);
    if (!deleted) {
      res.status(404).json({ error: 'Saved prompt not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete saved prompt' });
  }
});

// Truncate messages starting at a user message (used when editing a previous prompt)
app.delete('/api/conversations/:id/messages/:messageId/from', requireAuth, async (req: AuthRequest, res) => {
  try {
    const convId = parsePositiveInt(req.params.id);
    const msgId = parsePositiveInt(req.params.messageId);
    if (!convId || !msgId) {
      res.status(400).json({ error: 'Invalid conversation or message ID.' });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const ok = await truncateConversationFromMessage(dbUser.id, convId, msgId);
    if (!ok) {
      res.status(404).json({ error: 'Message not found or not editable.' });
      return;
    }
    res.json({ truncated: true });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update conversation' });
  }
});

// ---------- Conversations ----------
app.get('/api/conversations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    const mode = typeof req.query.mode === 'string' ? req.query.mode : undefined;
    const rows = await listConversations(dbUser.id, mode);
    res.json({ conversations: rows });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load conversations' });
  }
});

app.get('/api/conversations/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const convId = parsePositiveInt(req.params.id);
    if (!convId) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const data = await getConversationWithMessages(dbUser.id, convId);
    if (!data) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load conversation' });
  }
});

app.delete('/api/conversations/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const convId = parsePositiveInt(req.params.id);
    if (!convId) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const deleted = await deleteConversation(dbUser.id, convId);
    if (!deleted) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete conversation' });
  }
});

// ---------- Streaming AI Chat ----------
const chatStreamSchema = z.object({
  conversationId: z.number().int().positive().nullable().optional(),
  projectId: z.number().int().positive().nullable().optional(),
  modelId: z.string().trim().min(1).max(120),
  prompt: z.string().trim().min(1).max(20000),
});

app.post('/api/chat/stream', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  const parsed = chatStreamSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid prompt.' });
    return;
  }

  let dbUser;
  try {
    dbUser = await resolveDbUser(req);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Authentication error' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const model = getModelById(parsed.data.modelId);
    let conversationId = parsed.data.conversationId ?? null;
    let projectInstructions = '';
    let history: Array<{ role: 'user' | 'assistant'; content: string }> = [];

    if (conversationId) {
      const existing = await getConversationWithMessages(dbUser.id, conversationId);
      if (!existing) {
        sendEvent('error', { error: 'Conversation not found.' });
        res.end();
        return;
      }
      history = existing.messages.map((m) => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content,
      }));
      const effectiveProjectId = parsed.data.projectId ?? existing.conversation.projectId;
      if (effectiveProjectId) {
        const proj = await getProjectById(dbUser.id, effectiveProjectId);
        if (proj) projectInstructions = proj.systemInstructions;
      }
      await touchConversation(dbUser.id, conversationId, {
        modelId: model.id,
        ...(parsed.data.projectId !== undefined ? { projectId: parsed.data.projectId } : {}),
      });
    } else {
      if (parsed.data.projectId) {
        const proj = await getProjectById(dbUser.id, parsed.data.projectId);
        if (proj) projectInstructions = proj.systemInstructions;
      }
      const title =
        parsed.data.prompt.length > 56
          ? `${parsed.data.prompt.slice(0, 56).trim()}…`
          : parsed.data.prompt;
      const created = await createConversation(dbUser.id, {
        title,
        mode: 'chat',
        modelId: model.id,
        projectId: parsed.data.projectId ?? null,
      });
      conversationId = created.id;
    }

    const userMsg = await appendMessage({
      conversationId,
      userId: dbUser.id,
      role: 'user',
      content: parsed.data.prompt,
      modelId: model.id,
    });

    sendEvent('meta', { conversationId, userMessageId: userMsg.id, modelId: model.id });

    const systemInstruction = [
      'You are OmniDesk AI, a clear, accurate, and thoughtful AI assistant. Format responses cleanly with Markdown when helpful, and include concise explanations with code blocks.',
      projectInstructions ? `Project instructions:\n${projectInstructions}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const result = await streamCompletion({
      modelId: model.id,
      prompt: parsed.data.prompt,
      systemInstruction,
      history,
      onDelta: (chunk) => sendEvent('delta', { text: chunk }),
    });

    const assistantMsg = await appendMessage({
      conversationId,
      userId: dbUser.id,
      role: 'assistant',
      content: result.text,
      modelId: result.modelId,
      metadata: {
        provider: result.provider,
        promptTokens: result.promptTokens,
        completionTokens: result.completionTokens,
        estimatedCostUsd: result.estimatedCostUsd,
        latencyMs: result.latencyMs,
      },
    });

    await recordUsage({
      userId: dbUser.id,
      feature: 'chat',
      provider: result.provider,
      modelId: result.modelId,
      promptTokens: result.promptTokens,
      completionTokens: result.completionTokens,
      estimatedCostUsd: result.estimatedCostUsd,
      latencyMs: result.latencyMs,
    });

    sendEvent('done', {
      conversationId,
      message: assistantMsg,
      usage: {
        promptTokens: result.promptTokens,
        completionTokens: result.completionTokens,
        estimatedCostUsd: result.estimatedCostUsd,
        latencyMs: result.latencyMs,
      },
    });
    res.end();
  } catch (error) {
    console.error('Streaming chat error:', error);
    sendEvent('error', {
      error: error instanceof Error ? error.message : 'Unable to generate response right now.',
    });
    res.end();
  }
});

// ---------- Multi-Model Comparison ----------
const compareSchema = z.object({
  prompt: z.string().trim().min(1).max(16000),
  modelIds: z.array(z.string().trim().min(1)).min(2).max(3),
  projectId: z.number().int().positive().nullable().optional(),
});

app.post('/api/compare', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  try {
    const parsed = compareSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Select 2 or 3 models and enter a prompt.' });
      return;
    }

    const dbUser = await resolveDbUser(req);
    let projectInstructions = '';
    if (parsed.data.projectId) {
      const proj = await getProjectById(dbUser.id, parsed.data.projectId);
      if (proj) projectInstructions = proj.systemInstructions;
    }

    const uniqueModelIds = Array.from(new Set(parsed.data.modelIds)).slice(0, 3);
    const systemInstruction = projectInstructions
      ? `Answer clearly and accurately with structured Markdown.\n\nProject instructions:\n${projectInstructions}`
      : 'Answer clearly and accurately with structured Markdown.';

    const settled = await Promise.allSettled(
      uniqueModelIds.map((modelId) =>
        generateCompletion({
          modelId,
          prompt: parsed.data.prompt,
          systemInstruction,
        }),
      ),
    );

    const results = await Promise.all(
      settled.map(async (outcome, idx) => {
        const model = getModelById(uniqueModelIds[idx]);
        if (outcome.status === 'fulfilled') {
          await recordUsage({
            userId: dbUser.id,
            feature: 'compare',
            provider: outcome.value.provider,
            modelId: outcome.value.modelId,
            promptTokens: outcome.value.promptTokens,
            completionTokens: outcome.value.completionTokens,
            estimatedCostUsd: outcome.value.estimatedCostUsd,
            latencyMs: outcome.value.latencyMs,
          });
          return {
            modelId: model.id,
            label: model.label,
            provider: model.provider,
            ok: true as const,
            text: outcome.value.text,
            promptTokens: outcome.value.promptTokens,
            completionTokens: outcome.value.completionTokens,
            estimatedCostUsd: outcome.value.estimatedCostUsd,
            latencyMs: outcome.value.latencyMs,
          };
        }
        return {
          modelId: model.id,
          label: model.label,
          provider: model.provider,
          ok: false as const,
          error:
            outcome.reason instanceof Error ? outcome.reason.message : 'Model request failed.',
        };
      }),
    );

    const succeeded = results.filter((r) => r.ok);
    let analysis: {
      agreements: string[];
      differences: string[];
      recommendation: string;
    } | null = null;

    if (succeeded.length >= 2) {
      try {
        const digest = succeeded
          .map((r) => `### ${r.label}\n${r.text.slice(0, 3500)}`)
          .join('\n\n');
        const analysisRes = await generateCompletion({
          modelId: 'gemini-3.5-flash-lite',
          prompt: `Compare these AI model answers to the prompt: "${parsed.data.prompt}"\n\n${digest}`,
          systemInstruction:
            'You are an objective evaluator. Identify concrete points of agreement, key differences in depth/accuracy/approach, and a short recommendation on which response best fits the prompt.',
          jsonSchema: {
            type: 'object',
            properties: {
              agreements: { type: 'array', items: { type: 'string' } },
              differences: { type: 'array', items: { type: 'string' } },
              recommendation: { type: 'string' },
            },
            required: ['agreements', 'differences', 'recommendation'],
          },
        });
        analysis = JSON.parse(analysisRes.text);
      } catch (err) {
        console.error('Comparison summary failed:', err);
      }
    }

    const title =
      parsed.data.prompt.length > 52
        ? `Compare: ${parsed.data.prompt.slice(0, 52).trim()}…`
        : `Compare: ${parsed.data.prompt}`;
    const conv = await createConversation(dbUser.id, {
      title,
      mode: 'compare',
      modelId: uniqueModelIds[0],
      projectId: parsed.data.projectId ?? null,
    });
    await appendMessage({
      conversationId: conv.id,
      userId: dbUser.id,
      role: 'user',
      content: parsed.data.prompt,
    });
    await appendMessage({
      conversationId: conv.id,
      userId: dbUser.id,
      role: 'assistant',
      content: JSON.stringify({ results, analysis }),
      metadata: { type: 'comparison', modelIds: uniqueModelIds },
    });

    res.json({ conversationId: conv.id, results, analysis });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Comparison failed.' });
  }
});

// ---------- Signature Feature: AI Council ----------
const councilSchema = z.object({
  prompt: z.string().trim().min(1).max(16000),
  projectId: z.number().int().positive().nullable().optional(),
  agentModels: z
    .object({
      architect: z.string().optional(),
      developer: z.string().optional(),
      designer: z.string().optional(),
      reviewer: z.string().optional(),
    })
    .optional(),
});

app.post('/api/council', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  try {
    const parsed = councilSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a challenge or question for the AI Council.' });
      return;
    }

    const dbUser = await resolveDbUser(req);
    let projectInstructions = '';
    if (parsed.data.projectId) {
      const proj = await getProjectById(dbUser.id, parsed.data.projectId);
      if (proj) projectInstructions = proj.systemInstructions;
    }

    const extraContext = projectInstructions
      ? `Project context and instructions:\n${projectInstructions}`
      : undefined;

    // Step 1: Run all 4 specialist Council members independently in parallel
    const memberSettled = await Promise.allSettled(
      COUNCIL_AGENTS.map((agent) => {
        const chosenModelId = parsed.data.agentModels?.[agent.role] ?? agent.defaultModelId;
        return generateCompletion({
          modelId: chosenModelId,
          prompt: parsed.data.prompt,
          systemInstruction: agent.systemPrompt,
          extraContext,
          timeoutMs: 75000,
        });
      }),
    );

    const members = await Promise.all(
      memberSettled.map(async (outcome, idx) => {
        const spec = COUNCIL_AGENTS[idx];
        const chosenModel = getModelById(
          parsed.data.agentModels?.[spec.role] ?? spec.defaultModelId,
        );
        if (outcome.status === 'fulfilled') {
          await recordUsage({
            userId: dbUser.id,
            feature: 'council',
            provider: outcome.value.provider,
            modelId: outcome.value.modelId,
            promptTokens: outcome.value.promptTokens,
            completionTokens: outcome.value.completionTokens,
            estimatedCostUsd: outcome.value.estimatedCostUsd,
            latencyMs: outcome.value.latencyMs,
          });
          return {
            role: spec.role,
            title: spec.title,
            focus: spec.focus,
            modelId: chosenModel.id,
            modelLabel: chosenModel.label,
            ok: true as const,
            text: outcome.value.text,
            latencyMs: outcome.value.latencyMs,
            promptTokens: outcome.value.promptTokens,
            completionTokens: outcome.value.completionTokens,
            estimatedCostUsd: outcome.value.estimatedCostUsd,
          };
        }
        return {
          role: spec.role,
          title: spec.title,
          focus: spec.focus,
          modelId: chosenModel.id,
          modelLabel: chosenModel.label,
          ok: false as const,
          error:
            outcome.reason instanceof Error
              ? outcome.reason.message
              : 'Council member failed to respond.',
        };
      }),
    );

    const successfulMembers = members.filter((m) => m.ok);
    if (successfulMembers.length === 0) {
      res.status(502).json({
        error: 'No AI Council members returned a response. Please verify server AI configuration.',
        members,
      });
      return;
    }

    // Step 2: Real Synthesis Chair call combining all specialist responses
    const memberBrief = successfulMembers
      .map((m) => `## ${m.title} (${m.modelLabel})\n${m.text}`)
      .join('\n\n---\n\n');

    const synthesisResult = await generateCompletion({
      modelId: 'gemini-helium-deep',
      prompt: `User request:\n${parsed.data.prompt}\n\nIndependent Council submissions:\n\n${memberBrief}\n\nSynthesize these submissions into one authoritative final blueprint. Explicitly call out disagreements between specialists and unresolved uncertainties.`,
      systemInstruction:
        'You are the AI Council Synthesis Chair. Do not invent claims absent from the submissions. Resolve conflicts clearly, highlight genuine disagreements and uncertainties, and deliver a complete, ready-to-execute final Markdown blueprint in finalAnswer.',
      jsonSchema: {
        type: 'object',
        properties: {
          executiveSummary: { type: 'string' },
          consensusPoints: { type: 'array', items: { type: 'string' } },
          disagreements: { type: 'array', items: { type: 'string' } },
          uncertainties: { type: 'array', items: { type: 'string' } },
          finalAnswer: { type: 'string' },
        },
        required: [
          'executiveSummary',
          'consensusPoints',
          'disagreements',
          'uncertainties',
          'finalAnswer',
        ],
      },
      timeoutMs: 90000,
    });

    await recordUsage({
      userId: dbUser.id,
      feature: 'council',
      provider: synthesisResult.provider,
      modelId: synthesisResult.modelId,
      promptTokens: synthesisResult.promptTokens,
      completionTokens: synthesisResult.completionTokens,
      estimatedCostUsd: synthesisResult.estimatedCostUsd,
      latencyMs: synthesisResult.latencyMs,
    });

    const synthesis = JSON.parse(synthesisResult.text) as {
      executiveSummary: string;
      consensusPoints: string[];
      disagreements: string[];
      uncertainties: string[];
      finalAnswer: string;
    };

    const title =
      parsed.data.prompt.length > 52
        ? `Council: ${parsed.data.prompt.slice(0, 52).trim()}…`
        : `Council: ${parsed.data.prompt}`;

    const conv = await createConversation(dbUser.id, {
      title,
      mode: 'council',
      modelId: 'gemini-helium-deep',
      projectId: parsed.data.projectId ?? null,
    });

    await appendMessage({
      conversationId: conv.id,
      userId: dbUser.id,
      role: 'user',
      content: parsed.data.prompt,
    });

    for (const member of members) {
      if (member.ok) {
        await appendMessage({
          conversationId: conv.id,
          userId: dbUser.id,
          role: 'assistant',
          content: member.text,
          modelId: member.modelId,
          agentRole: member.role,
          metadata: {
            title: member.title,
            modelLabel: member.modelLabel,
            latencyMs: member.latencyMs,
            estimatedCostUsd: member.estimatedCostUsd,
          },
        });
      }
    }

    await appendMessage({
      conversationId: conv.id,
      userId: dbUser.id,
      role: 'assistant',
      content: synthesis.finalAnswer,
      modelId: 'gemini-helium-deep',
      agentRole: 'synthesis',
      metadata: {
        executiveSummary: synthesis.executiveSummary,
        consensusPoints: synthesis.consensusPoints,
        disagreements: synthesis.disagreements,
        uncertainties: synthesis.uncertainties,
        latencyMs: synthesisResult.latencyMs,
        estimatedCostUsd: synthesisResult.estimatedCostUsd,
      },
    });

    res.json({
      conversationId: conv.id,
      members,
      synthesis: {
        ...synthesis,
        latencyMs: synthesisResult.latencyMs,
        estimatedCostUsd: synthesisResult.estimatedCostUsd,
        modelLabel: 'Gemini Helium Deep',
      },
    });
  } catch (error) {
    console.error('AI Council error:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'AI Council execution failed.',
    });
  }
});

// ---------- Document Intelligence ----------
const ALLOWED_TEXT_EXT = /\.(txt|md|markdown|csv|json|ts|tsx|js|jsx|py|html|css|sql|yaml|yml)$/i;

const uploadDocSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().min(1).max(120),
  sizeBytes: z.number().int().min(1).max(6 * 1024 * 1024),
  contentBase64: z.string().optional(),
  rawText: z.string().max(150000).optional(),
  projectId: z.number().int().positive().nullable().optional(),
});

app.get('/api/documents', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    const docs = await listDocuments(dbUser.id);
    res.json({ documents: docs });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to list documents' });
  }
});

app.get('/api/documents/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const docId = parsePositiveInt(req.params.id);
    if (!docId) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const doc = await getDocumentById(dbUser.id, docId);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    res.json({ document: doc });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load document' });
  }
});

app.post('/api/documents', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  try {
    const parsed = uploadDocSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid document upload (max 6 MB).' });
      return;
    }

    const dbUser = await resolveDbUser(req);
    const { fileName, mimeType, sizeBytes, contentBase64, rawText, projectId } = parsed.data;
    const isPdf = mimeType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');
    const isText = mimeType.startsWith('text/') || ALLOWED_TEXT_EXT.test(fileName);

    if (!isPdf && !isText) {
      res.status(400).json({
        error: 'Supported formats: PDF, TXT, Markdown, CSV, JSON, and source code files.',
      });
      return;
    }

    let extractedText = '';
    let summary = '';
    const title = parsed.data.title || fileName.replace(/\.[^.]+$/, '');

    if (isPdf) {
      if (!contentBase64) {
        res.status(400).json({ error: 'PDF content payload is missing.' });
        return;
      }
      const extracted = await extractPdfContentWithGemini(contentBase64, fileName);
      extractedText = extracted.extractedText;
      summary = extracted.summary;
    } else {
      extractedText = (rawText ?? '').trim();
      if (!extractedText && contentBase64) {
        extractedText = Buffer.from(contentBase64, 'base64').toString('utf8').trim();
      }
      if (!extractedText) {
        res.status(400).json({ error: 'Document appears to be empty.' });
        return;
      }
      extractedText = extractedText.slice(0, 120000);
      summary = await summarizeTextDocument(extractedText, title);
    }

    const created = await createDocument({
      userId: dbUser.id,
      projectId: projectId ?? null,
      title,
      fileName,
      mimeType: isPdf ? 'application/pdf' : mimeType || 'text/plain',
      sizeBytes,
      extractedText,
      summary,
    });

    res.status(201).json({ document: created });
  } catch (error) {
    console.error('Document upload error:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to process document.',
    });
  }
});

app.delete('/api/documents/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const docId = parsePositiveInt(req.params.id);
    if (!docId) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const deleted = await deleteDocument(dbUser.id, docId);
    if (!deleted) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete document' });
  }
});

app.get('/api/documents/:id/search', requireAuth, async (req: AuthRequest, res) => {
  try {
    const docId = parsePositiveInt(req.params.id);
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!docId) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    if (!query || query.length > 200) {
      res.json({ hits: [] });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const doc = await getDocumentById(dbUser.id, docId);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    const lowerText = doc.extractedText.toLowerCase();
    const lowerQuery = query.toLowerCase();
    const hits: Array<{ index: number; snippet: string; matchText: string; lineNumber: number }> = [];
    let searchFrom = 0;

    while (hits.length < 15) {
      const idx = lowerText.indexOf(lowerQuery, searchFrom);
      if (idx === -1) break;
      const start = Math.max(0, idx - 80);
      const end = Math.min(doc.extractedText.length, idx + query.length + 120);
      const lineNumber = doc.extractedText.slice(0, idx).split('\n').length;
      hits.push({
        index: idx,
        snippet: doc.extractedText.slice(start, end).replace(/\s+/g, ' ').trim(),
        matchText: doc.extractedText.slice(idx, idx + query.length),
        lineNumber,
      });
      searchFrom = idx + Math.max(1, query.length);
    }

    res.json({ hits });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Document search failed.' });
  }
});

const askDocSchema = z.object({
  question: z.string().trim().min(1).max(8000),
  modelId: z.string().trim().min(1).max(120).optional().default('gemini-helium'),
});

app.post('/api/documents/:id/ask', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  try {
    const docId = parsePositiveInt(req.params.id);
    if (!docId) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const parsed = askDocSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a question.' });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const doc = await getDocumentById(dbUser.id, docId);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    const result = await generateCompletion({
      modelId: parsed.data.modelId,
      prompt: `Question about "${doc.title}":\n${parsed.data.question}`,
      systemInstruction:
        'Answer strictly using the provided document content. Quote short exact passages or section titles when supporting claims. If the document does not contain the answer, clearly state that it is not found in the document rather than guessing.',
      extraContext: `Uploaded document (${doc.fileName}):\n\n${doc.extractedText.slice(0, 60000)}`,
    });

    await recordUsage({
      userId: dbUser.id,
      feature: 'document',
      provider: result.provider,
      modelId: result.modelId,
      promptTokens: result.promptTokens,
      completionTokens: result.completionTokens,
      estimatedCostUsd: result.estimatedCostUsd,
      latencyMs: result.latencyMs,
    });

    res.json({
      answer: result.text,
      modelId: result.modelId,
      latencyMs: result.latencyMs,
      estimatedCostUsd: result.estimatedCostUsd,
    });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to answer document question.',
    });
  }
});

// ---------- Multiplayer AI Rooms ----------
const createRoomSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(400).optional().default(''),
  modelId: z.string().trim().min(1).max(120).optional().default('gemini-helium'),
});

app.get('/api/rooms', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    const rows = await listRoomsForUser(dbUser.id);
    res.json({ rooms: rows });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to list rooms' });
  }
});

app.post('/api/rooms', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = createRoomSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a room name.' });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const room = await createRoom(dbUser.id, parsed.data);
    res.status(201).json({ room });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to create room' });
  }
});

const joinRoomSchema = z.object({
  inviteCode: z.string().trim().min(4).max(20),
});

app.post('/api/rooms/join', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = joinRoomSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid invite code.' });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const room = await joinRoomByCode(dbUser.id, parsed.data.inviteCode);
    if (!room) {
      res.status(404).json({ error: 'No room matched that invite code.' });
      return;
    }
    res.json({ room });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to join room' });
  }
});

app.get('/api/rooms/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const roomId = parsePositiveInt(req.params.id);
    if (!roomId) {
      res.status(400).json({ error: 'Invalid room ID.' });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const details = await getRoomDetails(dbUser.id, roomId);
    if (!details) {
      res.status(404).json({ error: 'Room not found or access denied.' });
      return;
    }
    res.json({ ...details, presence: getPresenceList(roomId) });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load room' });
  }
});

const roleSchema = z.object({
  role: z.enum(['editor', 'viewer']),
});

app.patch('/api/rooms/:id/members/:userId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const roomId = parsePositiveInt(req.params.id);
    const targetUserId = parsePositiveInt(req.params.userId);
    if (!roomId || !targetUserId) {
      res.status(400).json({ error: 'Invalid room or user ID.' });
      return;
    }
    const parsed = roleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Role must be editor or viewer.' });
      return;
    }
    const dbUser = await resolveDbUser(req);
    const updated = await updateRoomMemberRole(dbUser.id, roomId, targetUserId, parsed.data.role);
    if (!updated) {
      res.status(403).json({ error: 'Only the room owner can change member permissions.' });
      return;
    }
    broadcastToRoom(roomId, {
      type: 'room:member_updated',
      userId: targetUserId,
      role: parsed.data.role,
    });
    res.json({ member: updated });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update role' });
  }
});

const roomMessageSchema = z.object({
  content: z.string().trim().min(1).max(8000),
  askAi: z.boolean().optional().default(false),
  modelId: z.string().trim().optional(),
});

app.post('/api/rooms/:id/messages', requireAuth, aiLimiter, async (req: AuthRequest, res) => {
  try {
    const roomId = parsePositiveInt(req.params.id);
    if (!roomId) {
      res.status(400).json({ error: 'Invalid room ID.' });
      return;
    }
    const parsed = roomMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Message content cannot be empty.' });
      return;
    }

    const dbUser = await resolveDbUser(req);
    const membership = await getRoomMembership(dbUser.id, roomId);
    if (!membership) {
      res.status(403).json({ error: 'You are not a member of this room.' });
      return;
    }
    if (membership.role === 'viewer') {
      res.status(403).json({ error: 'Viewers have read-only access in this room.' });
      return;
    }

    const userMsg = await addRoomMessage({
      roomId,
      userId: dbUser.id,
      senderName: dbUser.displayName,
      senderType: 'user',
      content: parsed.data.content,
    });

    broadcastToRoom(roomId, { type: 'room:message', message: userMsg });

    let aiMsg = null;
    if (parsed.data.askAi) {
      const details = await getRoomDetails(dbUser.id, roomId);
      const chosenModelId = parsed.data.modelId || details?.room.modelId || 'gemini-helium';
      const history = (details?.messages ?? []).slice(-12).map((m) => ({
        role: (m.senderType === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
        content: m.senderType === 'assistant' ? m.content : `${m.senderName}: ${m.content}`,
      }));

      const result = await generateCompletion({
        modelId: chosenModelId,
        prompt: `${dbUser.displayName} asks: ${parsed.data.content}`,
        systemInstruction:
          'You are the shared AI collaborator inside an OmniDesk AI multiplayer room. Address participants clearly, stay concise and actionable, and keep context from the group conversation.',
        history,
      });

      const modelInfo = getModelById(result.modelId);
      aiMsg = await addRoomMessage({
        roomId,
        userId: null,
        senderName: modelInfo.label,
        senderType: 'assistant',
        modelId: result.modelId,
        content: result.text,
      });

      broadcastToRoom(roomId, { type: 'room:message', message: aiMsg });

      await recordUsage({
        userId: dbUser.id,
        feature: 'room',
        provider: result.provider,
        modelId: result.modelId,
        promptTokens: result.promptTokens,
        completionTokens: result.completionTokens,
        estimatedCostUsd: result.estimatedCostUsd,
        latencyMs: result.latencyMs,
      });
    }

    res.status(201).json({ message: userMsg, aiMessage: aiMsg });
  } catch (error) {
    console.error('Room message error:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to send message' });
  }
});

// ---------- Usage Analytics ----------
app.get('/api/usage', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dbUser = await resolveDbUser(req);
    const summary = await getUsageSummary(dbUser.id);
    res.json(summary);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load usage' });
  }
});

// ---------- Vite Middleware / Static Serving ----------
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);

  // Real-time WebSocket Server for Multiplayer AI Rooms
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let entry: WsClient | null = null;

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          type?: string;
          token?: string;
          roomId?: number;
        };
        if (msg.type === 'room:join' && msg.token && typeof msg.roomId === 'number') {
          const decoded = await adminAuth.verifyIdToken(msg.token);
          const dbUser = await getOrCreateUser({
            uid: decoded.uid,
            email: decoded.email ?? `${decoded.uid}@omnidesk.local`,
            displayName: decoded.name ?? null,
            photoUrl: decoded.picture ?? null,
          });
          const membership = await getRoomMembership(dbUser.id, msg.roomId);
          if (!membership) {
            ws.send(JSON.stringify({ type: 'error', error: 'Access denied to room.' }));
            return;
          }

          if (entry) {
            const oldSet = roomSockets.get(entry.roomId);
            oldSet?.delete(entry);
            broadcastToRoom(entry.roomId, {
              type: 'room:presence',
              users: getPresenceList(entry.roomId),
            });
          }

          entry = {
            ws,
            userId: dbUser.id,
            displayName: dbUser.displayName,
            roomId: msg.roomId,
          };
          if (!roomSockets.has(msg.roomId)) {
            roomSockets.set(msg.roomId, new Set());
          }
          roomSockets.get(msg.roomId)!.add(entry);

          broadcastToRoom(msg.roomId, {
            type: 'room:presence',
            users: getPresenceList(msg.roomId),
          });
        }
      } catch (err) {
        console.error('WebSocket message error:', err);
      }
    });

    ws.on('close', () => {
      if (entry) {
        const set = roomSockets.get(entry.roomId);
        set?.delete(entry);
        broadcastToRoom(entry.roomId, {
          type: 'room:presence',
          users: getPresenceList(entry.roomId),
        });
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`OmniDesk AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start OmniDesk AI server:', err);
  process.exit(1);
});
