export type ModelProvider = 'gemini' | 'openrouter';

export type ThinkingDepth = 'minimal' | 'low' | 'medium' | 'high';

export interface ModelConfig {
  id: string;
  label: string;
  provider: ModelProvider;
  apiModel: string;
  thinkingLevel?: ThinkingDepth;
  tagline: string;
  strengths: string[];
  costPer1kInputUsd: number;
  costPer1kOutputUsd: number;
  tier: 'Standard' | 'Gateway';
}

export const MODEL_CATALOG: ModelConfig[] = [
  {
    id: 'gemini-helium',
    label: 'Gemini Helium',
    provider: 'gemini',
    apiModel: 'gemini-helium',
    thinkingLevel: 'medium',
    tagline: 'Balanced flagship reasoning for writing, synthesis, and everyday research.',
    strengths: ['Balanced speed', 'Structured output', 'Multi-turn context'],
    costPer1kInputUsd: 0.0004,
    costPer1kOutputUsd: 0.0012,
    tier: 'Standard',
  },
  {
    id: 'gemini-helium-deep',
    label: 'Gemini Helium Deep',
    provider: 'gemini',
    apiModel: 'gemini-helium',
    thinkingLevel: 'high',
    tagline: 'Extended reasoning depth for architecture, debugging, and critical analysis.',
    strengths: ['Deep reasoning', 'Trade-off checks', 'Edge-case rigor'],
    costPer1kInputUsd: 0.0006,
    costPer1kOutputUsd: 0.0018,
    tier: 'Standard',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    provider: 'gemini',
    apiModel: 'gemini-4-hydrogen',
    thinkingLevel: 'medium',
    tagline: 'Precision coding and technical execution with crisp step-by-step logic.',
    strengths: ['Code generation', 'API design', 'Technical audits'],
    costPer1kInputUsd: 0.0005,
    costPer1kOutputUsd: 0.0015,
    tier: 'Standard',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    provider: 'gemini',
    apiModel: 'gemini-3.5-flash-lite',
    thinkingLevel: 'minimal',
    tagline: 'Low-latency drafts, quick Q&A, concise summaries, and rapid iterations.',
    strengths: ['Fastest latency', 'Cost-efficient', 'Rapid drafts'],
    costPer1kInputUsd: 0.0001,
    costPer1kOutputUsd: 0.0004,
    tier: 'Standard',
  },
  {
    id: 'openrouter/openai/gpt-4o-mini',
    label: 'GPT-4o mini (OpenRouter)',
    provider: 'openrouter',
    apiModel: 'openai/gpt-4o-mini',
    tagline: 'External OpenRouter model when OPENROUTER_API_KEY is configured on the server.',
    strengths: ['OpenRouter gateway', 'Compact responses'],
    costPer1kInputUsd: 0.00015,
    costPer1kOutputUsd: 0.0006,
    tier: 'Gateway',
  },
  {
    id: 'openrouter/anthropic/claude-3.5-sonnet',
    label: 'Claude 3.5 Sonnet (OpenRouter)',
    provider: 'openrouter',
    apiModel: 'anthropic/claude-3.5-sonnet',
    tagline: 'External OpenRouter model when OPENROUTER_API_KEY is configured on the server.',
    strengths: ['OpenRouter gateway', 'Editorial nuance'],
    costPer1kInputUsd: 0.003,
    costPer1kOutputUsd: 0.015,
    tier: 'Gateway',
  },
  {
    id: 'openrouter/deepseek/deepseek-r1',
    label: 'DeepSeek R1 (OpenRouter)',
    provider: 'openrouter',
    apiModel: 'deepseek/deepseek-r1',
    tagline: 'External OpenRouter model when OPENROUTER_API_KEY is configured on the server.',
    strengths: ['OpenRouter gateway', 'Chain-of-thought math'],
    costPer1kInputUsd: 0.00055,
    costPer1kOutputUsd: 0.00219,
    tier: 'Gateway',
  },
];

export function getModelById(id: string | undefined | null): ModelConfig {
  return MODEL_CATALOG.find((m) => m.id === id) ?? MODEL_CATALOG[0];
}

export interface CouncilAgentSpec {
  role: 'architect' | 'developer' | 'designer' | 'reviewer';
  title: string;
  focus: string;
  defaultModelId: string;
  systemPrompt: string;
}

export const COUNCIL_AGENTS: CouncilAgentSpec[] = [
  {
    role: 'architect',
    title: 'Systems Architect',
    focus: 'Scope, data model, boundaries, scalability, and technical risks',
    defaultModelId: 'gemini-helium-deep',
    systemPrompt:
      'You are the Systems Architect on an expert AI Council. Respond independently and thoroughly. Focus on overall architecture, system boundaries, data structures, integration flows, trade-offs, and key risks. Use crisp markdown sections. Be concrete and decisive. Explicitly call out assumptions and uncertainties.',
  },
  {
    role: 'developer',
    title: 'Lead Developer',
    focus: 'Concrete implementation plan, code patterns, APIs, and reliability',
    defaultModelId: 'gemini-4-hydrogen',
    systemPrompt:
      'You are the Lead Developer on an expert AI Council. Respond independently. Focus on practical implementation details, clean code snippets where useful, API contracts, error handling, edge cases, and testability. Avoid fluff; write production-oriented guidance.',
  },
  {
    role: 'designer',
    title: 'Product Designer',
    focus: 'User journeys, information architecture, accessibility, and clarity',
    defaultModelId: 'gemini-helium',
    systemPrompt:
      'You are the Product Designer on an expert AI Council. Respond independently. Focus on user flows, layout hierarchy, UX friction points, onboarding, accessibility (WCAG), and copy clarity. Keep recommendations actionable and grounded in real user outcomes.',
  },
  {
    role: 'reviewer',
    title: 'Critical Reviewer',
    focus: 'Security, blind spots, failure modes, cost control, and verification',
    defaultModelId: 'gemini-3.5-flash-lite',
    systemPrompt:
      'You are the Critical Reviewer on an expert AI Council. Respond independently. Challenge weak assumptions, identify security/privacy pitfalls, spot missing requirements, operational bottlenecks, and propose concrete validation checks and mitigations.',
  },
];

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil((text || '').length / 4));
}

export function estimateCostUsd(
  model: ModelConfig,
  promptTokens: number,
  completionTokens: number,
): string {
  const cost =
    (promptTokens / 1000) * model.costPer1kInputUsd +
    (completionTokens / 1000) * model.costPer1kOutputUsd;
  return cost.toFixed(5);
}
