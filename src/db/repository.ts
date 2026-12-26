import crypto from 'crypto';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  conversations,
  documents,
  messages,
  projectPrompts,
  projects,
  roomMembers,
  roomMessages,
  rooms,
  usageRecords,
  users,
} from './schema.ts';

function wrapDbError(context: string, error: unknown): never {
  console.error(`Database error (${context}):`, error);
  throw new Error('A database error occurred. Please try again shortly.', {
    cause: error,
  });
}

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  photoUrl?: string | null;
}) {
  try {
    const cleanName = params.displayName?.trim() || params.email.split('@')[0] || 'Member';
    const [row] = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email,
        displayName: cleanName,
        photoUrl: params.photoUrl ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: params.email,
          photoUrl: params.photoUrl ?? sql`${users.photoUrl}`,
          updatedAt: new Date(),
        },
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('getOrCreateUser', error);
  }
}

export async function updateUserProfile(
  userId: number,
  updates: {
    displayName?: string;
    themePreference?: 'dark' | 'light';
    defaultModelId?: string;
  },
) {
  try {
    const [row] = await db
      .update(users)
      .set({
        ...(updates.displayName !== undefined ? { displayName: updates.displayName } : {}),
        ...(updates.themePreference !== undefined
          ? { themePreference: updates.themePreference }
          : {}),
        ...(updates.defaultModelId !== undefined
          ? { defaultModelId: updates.defaultModelId }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return row;
  } catch (error) {
    wrapDbError('updateUserProfile', error);
  }
}

// Projects
export async function listProjects(userId: number) {
  try {
    return await db
      .select()
      .from(projects)
      .where(eq(projects.userId, userId))
      .orderBy(desc(projects.updatedAt));
  } catch (error) {
    wrapDbError('listProjects', error);
  }
}

export async function getProjectById(userId: number, projectId: number) {
  try {
    const [row] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
    return row ?? null;
  } catch (error) {
    wrapDbError('getProjectById', error);
  }
}

export async function createProject(
  userId: number,
  input: {
    name: string;
    description: string;
    systemInstructions: string;
    accentColor: string;
  },
) {
  try {
    const [row] = await db
      .insert(projects)
      .values({ userId, ...input })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('createProject', error);
  }
}

export async function updateProject(
  userId: number,
  projectId: number,
  input: {
    name?: string;
    description?: string;
    systemInstructions?: string;
    accentColor?: string;
  },
) {
  try {
    const [row] = await db
      .update(projects)
      .set({ ...input, updatedAt: new Date() })
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('updateProject', error);
  }
}

export async function deleteProject(userId: number, projectId: number) {
  try {
    const [deleted] = await db
      .delete(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
      .returning({ id: projects.id });
    return Boolean(deleted);
  } catch (error) {
    wrapDbError('deleteProject', error);
  }
}

export async function listProjectPrompts(userId: number, projectId?: number) {
  try {
    const condition = projectId
      ? and(eq(projectPrompts.userId, userId), eq(projectPrompts.projectId, projectId))
      : eq(projectPrompts.userId, userId);
    return await db
      .select()
      .from(projectPrompts)
      .where(condition)
      .orderBy(desc(projectPrompts.createdAt));
  } catch (error) {
    wrapDbError('listProjectPrompts', error);
  }
}

export async function createProjectPrompt(
  userId: number,
  projectId: number,
  input: { title: string; promptText: string },
) {
  try {
    const ownerProject = await getProjectById(userId, projectId);
    if (!ownerProject) return null;
    const [row] = await db
      .insert(projectPrompts)
      .values({
        userId,
        projectId,
        title: input.title,
        promptText: input.promptText,
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('createProjectPrompt', error);
  }
}

export async function deleteProjectPrompt(userId: number, promptId: number) {
  try {
    const [deleted] = await db
      .delete(projectPrompts)
      .where(and(eq(projectPrompts.id, promptId), eq(projectPrompts.userId, userId)))
      .returning({ id: projectPrompts.id });
    return Boolean(deleted);
  } catch (error) {
    wrapDbError('deleteProjectPrompt', error);
  }
}

export async function deleteUserAccount(userId: number) {
  try {
    const [deleted] = await db
      .delete(users)
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    return Boolean(deleted);
  } catch (error) {
    wrapDbError('deleteUserAccount', error);
  }
}

export async function truncateConversationFromMessage(
  userId: number,
  conversationId: number,
  fromMessageId: number,
) {
  try {
    const [target] = await db
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.id, fromMessageId),
          eq(messages.conversationId, conversationId),
          eq(messages.userId, userId),
          eq(messages.role, 'user'),
        ),
      );
    if (!target) return false;

    await db
      .delete(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.userId, userId),
          gte(messages.id, fromMessageId),
        ),
      );
    return true;
  } catch (error) {
    wrapDbError('truncateConversationFromMessage', error);
  }
}

// Conversations & Messages
export async function listConversations(userId: number, mode?: string) {
  try {
    const condition = mode
      ? and(eq(conversations.userId, userId), eq(conversations.mode, mode))
      : eq(conversations.userId, userId);
    return await db
      .select()
      .from(conversations)
      .where(condition)
      .orderBy(desc(conversations.updatedAt))
      .limit(100);
  } catch (error) {
    wrapDbError('listConversations', error);
  }
}

export async function getConversationWithMessages(userId: number, conversationId: number) {
  try {
    const [conversation] = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)));
    if (!conversation) return null;

    const convMessages = await db
      .select()
      .from(messages)
      .where(
        and(eq(messages.conversationId, conversationId), eq(messages.userId, userId)),
      )
      .orderBy(messages.createdAt, messages.id);

    return { conversation, messages: convMessages };
  } catch (error) {
    wrapDbError('getConversationWithMessages', error);
  }
}

export async function createConversation(
  userId: number,
  input: {
    title: string;
    mode: string;
    modelId: string;
    projectId?: number | null;
  },
) {
  try {
    const [row] = await db
      .insert(conversations)
      .values({
        userId,
        title: input.title,
        mode: input.mode,
        modelId: input.modelId,
        projectId: input.projectId ?? null,
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('createConversation', error);
  }
}

export async function touchConversation(
  userId: number,
  conversationId: number,
  updates?: { title?: string; modelId?: string; projectId?: number | null },
) {
  try {
    const [row] = await db
      .update(conversations)
      .set({
        ...(updates?.title !== undefined ? { title: updates.title } : {}),
        ...(updates?.modelId !== undefined ? { modelId: updates.modelId } : {}),
        ...(updates?.projectId !== undefined ? { projectId: updates.projectId } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('touchConversation', error);
  }
}

export async function deleteConversation(userId: number, conversationId: number) {
  try {
    const [deleted] = await db
      .delete(conversations)
      .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
      .returning({ id: conversations.id });
    return Boolean(deleted);
  } catch (error) {
    wrapDbError('deleteConversation', error);
  }
}

export async function appendMessage(input: {
  conversationId: number;
  userId: number;
  role: 'user' | 'assistant';
  content: string;
  modelId?: string | null;
  agentRole?: string | null;
  metadata?: Record<string, unknown> | null;
}) {
  try {
    const [row] = await db
      .insert(messages)
      .values({
        conversationId: input.conversationId,
        userId: input.userId,
        role: input.role,
        content: input.content,
        modelId: input.modelId ?? null,
        agentRole: input.agentRole ?? null,
        metadata: input.metadata ?? null,
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('appendMessage', error);
  }
}

// Documents
export async function listDocuments(userId: number) {
  try {
    return await db
      .select({
        id: documents.id,
        userId: documents.userId,
        projectId: documents.projectId,
        title: documents.title,
        fileName: documents.fileName,
        mimeType: documents.mimeType,
        sizeBytes: documents.sizeBytes,
        summary: documents.summary,
        createdAt: documents.createdAt,
        charCount: sql<number>`length(${documents.extractedText})`,
      })
      .from(documents)
      .where(eq(documents.userId, userId))
      .orderBy(desc(documents.createdAt));
  } catch (error) {
    wrapDbError('listDocuments', error);
  }
}

export async function getDocumentById(userId: number, docId: number) {
  try {
    const [row] = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, docId), eq(documents.userId, userId)));
    return row ?? null;
  } catch (error) {
    wrapDbError('getDocumentById', error);
  }
}

export async function createDocument(input: {
  userId: number;
  projectId?: number | null;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  extractedText: string;
  summary: string;
}) {
  try {
    const [row] = await db
      .insert(documents)
      .values({
        userId: input.userId,
        projectId: input.projectId ?? null,
        title: input.title,
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        extractedText: input.extractedText,
        summary: input.summary,
      })
      .returning({
        id: documents.id,
        userId: documents.userId,
        projectId: documents.projectId,
        title: documents.title,
        fileName: documents.fileName,
        mimeType: documents.mimeType,
        sizeBytes: documents.sizeBytes,
        summary: documents.summary,
        createdAt: documents.createdAt,
      });
    return row;
  } catch (error) {
    wrapDbError('createDocument', error);
  }
}

export async function deleteDocument(userId: number, docId: number) {
  try {
    const [deleted] = await db
      .delete(documents)
      .where(and(eq(documents.id, docId), eq(documents.userId, userId)))
      .returning({ id: documents.id });
    return Boolean(deleted);
  } catch (error) {
    wrapDbError('deleteDocument', error);
  }
}

// Rooms
export async function listRoomsForUser(userId: number) {
  try {
    return await db
      .select({
        id: rooms.id,
        name: rooms.name,
        description: rooms.description,
        inviteCode: rooms.inviteCode,
        modelId: rooms.modelId,
        ownerId: rooms.ownerId,
        role: roomMembers.role,
        createdAt: rooms.createdAt,
        updatedAt: rooms.updatedAt,
      })
      .from(roomMembers)
      .innerJoin(rooms, eq(roomMembers.roomId, rooms.id))
      .where(eq(roomMembers.userId, userId))
      .orderBy(desc(rooms.updatedAt));
  } catch (error) {
    wrapDbError('listRoomsForUser', error);
  }
}

export async function createRoom(
  ownerId: number,
  input: { name: string; description: string; modelId: string },
) {
  try {
    const inviteCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const [room] = await db
      .insert(rooms)
      .values({
        ownerId,
        name: input.name,
        description: input.description,
        modelId: input.modelId,
        inviteCode,
      })
      .returning();

    await db.insert(roomMembers).values({
      roomId: room.id,
      userId: ownerId,
      role: 'owner',
    });

    return { ...room, role: 'owner' };
  } catch (error) {
    wrapDbError('createRoom', error);
  }
}

export async function joinRoomByCode(userId: number, inviteCode: string) {
  try {
    const normalized = inviteCode.trim().toUpperCase();
    const [room] = await db.select().from(rooms).where(eq(rooms.inviteCode, normalized));
    if (!room) return null;

    await db
      .insert(roomMembers)
      .values({
        roomId: room.id,
        userId,
        role: 'editor',
      })
      .onConflictDoNothing();

    const [membership] = await db
      .select()
      .from(roomMembers)
      .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.userId, userId)));

    return { ...room, role: membership?.role ?? 'editor' };
  } catch (error) {
    wrapDbError('joinRoomByCode', error);
  }
}

export async function getRoomMembership(userId: number, roomId: number) {
  try {
    const [membership] = await db
      .select()
      .from(roomMembers)
      .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.userId, userId)));
    return membership ?? null;
  } catch (error) {
    wrapDbError('getRoomMembership', error);
  }
}

export async function getRoomDetails(userId: number, roomId: number) {
  try {
    const membership = await getRoomMembership(userId, roomId);
    if (!membership) return null;

    const [room] = await db.select().from(rooms).where(eq(rooms.id, roomId));
    if (!room) return null;

    const members = await db
      .select({
        userId: roomMembers.userId,
        role: roomMembers.role,
        joinedAt: roomMembers.joinedAt,
        displayName: users.displayName,
        email: users.email,
        photoUrl: users.photoUrl,
      })
      .from(roomMembers)
      .innerJoin(users, eq(roomMembers.userId, users.id))
      .where(eq(roomMembers.roomId, roomId));

    const msgs = await db
      .select()
      .from(roomMessages)
      .where(eq(roomMessages.roomId, roomId))
      .orderBy(roomMessages.createdAt, roomMessages.id)
      .limit(150);

    return { room, membership, members, messages: msgs };
  } catch (error) {
    wrapDbError('getRoomDetails', error);
  }
}

export async function addRoomMessage(input: {
  roomId: number;
  userId?: number | null;
  senderName: string;
  senderType: 'user' | 'assistant';
  modelId?: string | null;
  content: string;
}) {
  try {
    const [row] = await db
      .insert(roomMessages)
      .values({
        roomId: input.roomId,
        userId: input.userId ?? null,
        senderName: input.senderName,
        senderType: input.senderType,
        modelId: input.modelId ?? null,
        content: input.content,
      })
      .returning();

    await db.update(rooms).set({ updatedAt: new Date() }).where(eq(rooms.id, input.roomId));
    return row;
  } catch (error) {
    wrapDbError('addRoomMessage', error);
  }
}

export async function updateRoomMemberRole(
  ownerId: number,
  roomId: number,
  targetUserId: number,
  newRole: 'editor' | 'viewer',
) {
  try {
    const [room] = await db
      .select()
      .from(rooms)
      .where(and(eq(rooms.id, roomId), eq(rooms.ownerId, ownerId)));
    if (!room) return null;
    if (targetUserId === ownerId) return null;

    const [updated] = await db
      .update(roomMembers)
      .set({ role: newRole })
      .where(and(eq(roomMembers.roomId, roomId), eq(roomMembers.userId, targetUserId)))
      .returning();
    return updated ?? null;
  } catch (error) {
    wrapDbError('updateRoomMemberRole', error);
  }
}

// Usage
export async function recordUsage(input: {
  userId: number;
  feature: 'chat' | 'compare' | 'council' | 'document' | 'room';
  provider: 'gemini' | 'openrouter';
  modelId: string;
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: string;
  latencyMs: number;
}) {
  try {
    await db.insert(usageRecords).values(input);
  } catch (error) {
    console.error('Failed to record usage metric:', error);
  }
}

export async function getUsageSummary(userId: number) {
  try {
    const recent = await db
      .select()
      .from(usageRecords)
      .where(eq(usageRecords.userId, userId))
      .orderBy(desc(usageRecords.createdAt))
      .limit(100);

    let totalRequests = 0;
    let totalPromptTokens = 0;
    let totalCompletionTokens = 0;
    let totalCost = 0;
    const byFeature: Record<string, number> = {};
    const byModel: Record<string, { requests: number; tokens: number; cost: number }> = {};

    for (const r of recent) {
      totalRequests += 1;
      totalPromptTokens += r.promptTokens;
      totalCompletionTokens += r.completionTokens;
      const costNum = parseFloat(r.estimatedCostUsd) || 0;
      totalCost += costNum;
      byFeature[r.feature] = (byFeature[r.feature] ?? 0) + 1;
      if (!byModel[r.modelId]) {
        byModel[r.modelId] = { requests: 0, tokens: 0, cost: 0 };
      }
      byModel[r.modelId].requests += 1;
      byModel[r.modelId].tokens += r.promptTokens + r.completionTokens;
      byModel[r.modelId].cost += costNum;
    }

    return {
      totalRequests,
      totalPromptTokens,
      totalCompletionTokens,
      totalCostUsd: totalCost.toFixed(5),
      byFeature: Object.entries(byFeature).map(([feature, count]) => ({ feature, count })),
      byModel: Object.entries(byModel).map(([modelId, stats]) => ({
        modelId,
        requests: stats.requests,
        tokens: stats.tokens,
        costUsd: Number(stats.cost.toFixed(5)),
      })),
      recent: recent.slice(0, 20),
    };
  } catch (error) {
    wrapDbError('getUsageSummary', error);
  }
}
