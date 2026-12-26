import { GoogleGenAI } from '@google/genai';
import {
  estimateCostUsd,
  estimateTokens,
  getModelById,
  type ModelConfig,
} from './models.ts';

let cachedGeminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please check Settings > Secrets.',
    );
  }
  if (!cachedGeminiClient) {
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedGeminiClient;
}

export function getProviderAvailability() {
  return {
    geminiAvailable: Boolean(process.env['GEMINI_API_KEY']),
    openRouterAvailable: Boolean(process.env['OPENROUTER_API_KEY']),
  };
}

export interface ChatTurnInput {
  role: 'user' | 'assistant';
  content: string;
}

export interface GenerateResult {
  text: string;
  modelId: string;
  provider: 'gemini' | 'openrouter';
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: string;
  latencyMs: number;
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error: unknown) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      const isRetryable =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('ECONNRESET') ||
        msg.includes('timeout');
      if (!isRetryable || attempt === maxAttempts) {
        throw error;
      }
      await new Promise((r) => setTimeout(r, 600 * attempt));
    }
  }
  throw lastError;
}

function buildConversationPrompt(
  history: ChatTurnInput[],
  prompt: string,
  extraContext?: string,
): string {
  const sections: string[] = [];
  if (extraContext?.trim()) {
    sections.push(extraContext.trim());
  }
  if (history.length > 0) {
    const transcript = history
      .slice(-12)
      .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
      .join('\n\n');
    sections.push(`Prior conversation:\n${transcript}`);
  }
  sections.push(prompt);
  return sections.join('\n\n---\n\n');
}

export async function generateCompletion(params: {
  modelId: string;
  prompt: string;
  systemInstruction?: string;
  history?: ChatTurnInput[];
  extraContext?: string;
  jsonSchema?: Record<string, unknown>;
  timeoutMs?: number;
}): Promise<GenerateResult> {
  const model = getModelById(params.modelId);
  const startedAt = Date.now();
  const fullInput = buildConversationPrompt(
    params.history ?? [],
    params.prompt,
    params.extraContext,
  );

  if (model.provider === 'openrouter') {
    return callOpenRouter(model, fullInput, params.systemInstruction, startedAt, params.timeoutMs);
  }

  return callGemini(
    model,
    fullInput,
    params.systemInstruction,
    startedAt,
    params.jsonSchema,
    params.timeoutMs,
  );
}

async function callGemini(
  model: ModelConfig,
  input: string,
  systemInstruction: string | undefined,
  startedAt: number,
  jsonSchema?: Record<string, unknown>,
  timeoutMs = 60000,
): Promise<GenerateResult> {
  const ai = getGeminiClient();

  const text = await withRetry(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const requestBody: Parameters<typeof ai.interactions.create>[0] = {
        model: model.apiModel,
        input,
        store: false,
      };
      if (systemInstruction?.trim()) {
        requestBody.system_instruction = systemInstruction.trim();
      }
      if (model.thinkingLevel) {
        requestBody.generation_config = {
          thinking_level: model.thinkingLevel,
        };
      }
      if (jsonSchema) {
        requestBody.response_format = {
          type: 'text',
          mime_type: 'application/json',
          schema: jsonSchema,
        };
      }
      const interaction = await ai.interactions.create(
        { ...requestBody, stream: false },
        { signal: controller.signal },
      );
      const output = interaction.output_text;
      if (!output || !output.trim()) {
        throw new Error(`Model "${model.label}" returned an empty response.`);
      }
      return output;
    } finally {
      clearTimeout(timer);
    }
  });

  const latencyMs = Date.now() - startedAt;
  const promptTokens = estimateTokens((systemInstruction ?? '') + input);
  const completionTokens = estimateTokens(text);

  return {
    text,
    modelId: model.id,
    provider: 'gemini',
    promptTokens,
    completionTokens,
    estimatedCostUsd: estimateCostUsd(model, promptTokens, completionTokens),
    latencyMs,
  };
}

async function callOpenRouter(
  model: ModelConfig,
  input: string,
  systemInstruction: string | undefined,
  startedAt: number,
  timeoutMs = 60000,
): Promise<GenerateResult> {
  const apiKey = process.env['OPENROUTER_API_KEY'];
  if (!apiKey) {
    throw new Error(
      `OPENROUTER_API_KEY is not configured on the server. Select a Gemini model or add OPENROUTER_API_KEY in Settings > Secrets.`,
    );
  }

  const messages: Array<{ role: string; content: string }> = [];
  if (systemInstruction?.trim()) {
    messages.push({ role: 'system', content: systemInstruction.trim() });
  }
  messages.push({ role: 'user', content: input });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env['APP_URL'] || 'https://omnidesk.local',
        'X-Title': 'OmniDesk AI',
      },
      body: JSON.stringify({
        model: model.apiModel,
        messages,
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(
        `OpenRouter returned ${response.status}: ${errText.slice(0, 240) || response.statusText}`,
      );
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error(`OpenRouter model "${model.label}" returned an empty response.`);
    }

    const latencyMs = Date.now() - startedAt;
    const promptTokens = data.usage?.prompt_tokens ?? estimateTokens(input);
    const completionTokens = data.usage?.completion_tokens ?? estimateTokens(text);

    return {
      text,
      modelId: model.id,
      provider: 'openrouter',
      promptTokens,
      completionTokens,
      estimatedCostUsd: estimateCostUsd(model, promptTokens, completionTokens),
      latencyMs,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function streamCompletion(params: {
  modelId: string;
  prompt: string;
  systemInstruction?: string;
  history?: ChatTurnInput[];
  extraContext?: string;
  onDelta: (chunk: string) => void;
}): Promise<GenerateResult> {
  const model = getModelById(params.modelId);
  const startedAt = Date.now();
  const fullInput = buildConversationPrompt(
    params.history ?? [],
    params.prompt,
    params.extraContext,
  );

  if (model.provider === 'openrouter') {
    const result = await callOpenRouter(model, fullInput, params.systemInstruction, startedAt);
    params.onDelta(result.text);
    return result;
  }

  const ai = getGeminiClient();
  const stream = await ai.interactions.create({
    model: model.apiModel,
    input: fullInput,
    store: false,
    stream: true,
    ...(params.systemInstruction?.trim()
      ? { system_instruction: params.systemInstruction.trim() }
      : {}),
    ...(model.thinkingLevel ? { generation_config: { thinking_level: model.thinkingLevel } } : {}),
  });
  let fullText = '';
  for await (const event of stream) {
    if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
      fullText += event.delta.text;
      params.onDelta(event.delta.text);
    }
  }

  if (!fullText.trim()) {
    throw new Error(`Model "${model.label}" returned an empty stream.`);
  }

  const latencyMs = Date.now() - startedAt;
  const promptTokens = estimateTokens((params.systemInstruction ?? '') + fullInput);
  const completionTokens = estimateTokens(fullText);

  return {
    text: fullText,
    modelId: model.id,
    provider: 'gemini',
    promptTokens,
    completionTokens,
    estimatedCostUsd: estimateCostUsd(model, promptTokens, completionTokens),
    latencyMs,
  };
}

export async function extractPdfContentWithGemini(
  base64Data: string,
  fileName: string,
): Promise<{ extractedText: string; summary: string }> {
  const ai = getGeminiClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: [
      {
        type: 'document',
        mime_type: 'application/pdf',
        data: base64Data,
      },
      {
        type: 'text',
        text: `Extract the full readable text and structured tables from "${fileName}" accurately. Do not invent or omit factual details. Preserve headings and section structure.`,
      },
    ],
    store: false,
  });

  const extractedText = interaction.output_text?.trim() ?? '';
  if (!extractedText) {
    throw new Error('Could not extract readable text from this PDF.');
  }

  const summaryInteraction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: `Write a crisp 2-3 sentence executive summary of the following document:\n\n${extractedText.slice(0, 12000)}`,
    store: false,
  });

  return {
    extractedText: extractedText.slice(0, 120000),
    summary: summaryInteraction.output_text?.trim() ?? 'Document indexed and ready for questions.',
  };
}

export async function summarizeTextDocument(text: string, title: string): Promise<string> {
  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: `Summarize "${title}" in 2 concise sentences focusing on key topics and takeaways:\n\n${text.slice(0, 12000)}`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });
    return interaction.output_text?.trim() || 'Document indexed and ready for grounded questions.';
  } catch {
    return 'Document indexed and ready for grounded questions.';
  }
}
