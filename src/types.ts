import type { ModelConfig } from './lib/models';

export type WorkspaceSection =
  | 'chat'
  | 'compare'
  | 'council'
  | 'projects'
  | 'documents'
  | 'rooms'
  | 'settings';

export interface AppConfig {
  models: ModelConfig[];
  councilAgents: Array<{
    role: 'architect' | 'developer' | 'designer' | 'reviewer';
    title: string;
    focus: string;
    defaultModelId: string;
  }>;
  providers: {
    geminiAvailable: boolean;
    openRouterAvailable: boolean;
  };
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  role: string;
  themePreference: 'dark' | 'light';
  defaultModelId: string;
}

export interface ProjectRecord {
  id: number;
  name: string;
  description: string;
  systemInstructions: string;
  accentColor: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationSummary {
  id: number;
  projectId: number | null;
  title: string;
  mode: string;
  modelId: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageRecord {
  id: number;
  conversationId: number;
  role: 'user' | 'assistant';
  content: string;
  modelId: string | null;
  agentRole: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface CompareResultItem {
  modelId: string;
  label: string;
  provider: 'gemini' | 'openrouter';
  ok: boolean;
  text?: string;
  error?: string;
  promptTokens?: number;
  completionTokens?: number;
  estimatedCostUsd?: string;
  latencyMs?: number;
}

export interface CompareAnalysis {
  agreements: string[];
  differences: string[];
  recommendation: string;
}

export interface CouncilMemberResult {
  role: 'architect' | 'developer' | 'designer' | 'reviewer';
  title: string;
  focus: string;
  modelId: string;
  modelLabel: string;
  ok: boolean;
  text?: string;
  error?: string;
  latencyMs?: number;
  promptTokens?: number;
  completionTokens?: number;
  estimatedCostUsd?: string;
}

export interface CouncilSynthesis {
  executiveSummary: string;
  consensusPoints: string[];
  disagreements: string[];
  uncertainties: string[];
  finalAnswer: string;
  latencyMs?: number;
  estimatedCostUsd?: string;
  modelLabel?: string;
}

export interface DocumentSummary {
  id: number;
  projectId: number | null;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  summary: string;
  charCount?: number;
  extractedText?: string;
  createdAt: string;
}

export interface RoomSummary {
  id: number;
  name: string;
  description: string;
  inviteCode: string;
  modelId: string;
  ownerId: number;
  role: 'owner' | 'editor' | 'viewer';
  createdAt: string;
  updatedAt: string;
}

export interface RoomMemberItem {
  userId: number;
  role: 'owner' | 'editor' | 'viewer';
  joinedAt: string;
  displayName: string;
  email: string;
  photoUrl: string | null;
}

export interface RoomMessageItem {
  id: number;
  roomId: number;
  userId: number | null;
  senderName: string;
  senderType: 'user' | 'assistant';
  modelId: string | null;
  content: string;
  createdAt: string;
}

export interface UsageSummary {
  totalRequests: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  totalCostUsd: string;
  byFeature: Array<{ feature: string; count: number }>;
  byModel: Array<{ modelId: string; requests: number; tokens: number; costUsd: number }>;
  recent: Array<{
    id: number;
    feature: string;
    provider: string;
    modelId: string;
    promptTokens: number;
    completionTokens: number;
    estimatedCostUsd: string;
    latencyMs: number;
    createdAt: string;
  }>;
}

export interface ProjectPromptRecord {
  id: number;
  projectId: number;
  title: string;
  promptText: string;
  createdAt: string;
}

export interface DocumentSearchHit {
  index: number;
  snippet: string;
  matchText: string;
  lineNumber: number;
}

export type LegalDocId = 'privacy' | 'terms' | 'retention' | 'providers';
