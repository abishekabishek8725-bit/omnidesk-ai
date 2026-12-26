import { useState } from 'react';
import { GitMerge, Loader2, Play } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { ModelConfig } from '../lib/models';
import type {
  ConversationSummary,
  CouncilMemberResult,
  CouncilSynthesis,
  ProjectRecord,
} from '../types';
import { MarkdownView } from './MarkdownView';

interface CouncilViewProps {
  models: ModelConfig[];
  openRouterAvailable: boolean;
  councilSpecs: Array<{
    role: 'architect' | 'developer' | 'designer' | 'reviewer';
    title: string;
    focus: string;
    defaultModelId: string;
  }>;
  projects: ProjectRecord[];
  activeProjectId: number | null;
  conversations: ConversationSummary[];
  onRefreshConversations: () => void;
}

export function CouncilView({
  models,
  openRouterAvailable,
  councilSpecs,
  projects,
  activeProjectId,
  conversations,
  onRefreshConversations,
}: CouncilViewProps) {
  const [prompt, setPrompt] = useState('');
  const [projectId, setProjectId] = useState<number | null>(activeProjectId);
  const [agentModels, setAgentModels] = useState<Record<string, string>>({
    architect: 'gemini-helium-deep',
    developer: 'gemini-4-hydrogen',
    designer: 'gemini-helium',
    reviewer: 'gemini-3.5-flash-lite',
  });
  const [isRunning, setIsRunning] = useState(false);
  const [members, setMembers] = useState<CouncilMemberResult[]>([]);
  const [synthesis, setSynthesis] = useState<CouncilSynthesis | null>(null);
  const [activeTab, setActiveTab] = useState<'synthesis' | 'architect' | 'developer' | 'designer' | 'reviewer'>('synthesis');
  const [error, setError] = useState<string | null>(null);

  const history = conversations.filter((c) => c.mode === 'council').slice(0, 8);

  async function conveneCouncil(e?: React.FormEvent) {
    e?.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isRunning) return;

    setIsRunning(true);
    setError(null);
    setMembers([]);
    setSynthesis(null);
    setActiveTab('synthesis');

    try {
      const res = await authFetch('/api/council', {
        method: 'POST',
        body: JSON.stringify({
          prompt: trimmed,
          projectId,
          agentModels,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI Council run failed.');
      setMembers(data.members || []);
      setSynthesis(data.synthesis || null);
      onRefreshConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to execute AI Council.');
    } finally {
      setIsRunning(false);
    }
  }

  async function loadSavedCouncil(id: number) {
    setError(null);
    try {
      const res = await authFetch(`/api/conversations/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load Council session.');
      const msgs = (data.messages || []) as Array<{
        role: string;
        content: string;
        agentRole: string | null;
        modelId: string | null;
        metadata: Record<string, unknown> | null;
      }>;
      const userMsg = msgs.find((m) => m.role === 'user');
      if (userMsg) setPrompt(userMsg.content);

      const memberRows: CouncilMemberResult[] = msgs
        .filter((m) => m.agentRole && m.agentRole !== 'synthesis')
        .map((m) => ({
          role: m.agentRole as CouncilMemberResult['role'],
          title: String(m.metadata?.title ?? m.agentRole),
          focus: '',
          modelId: m.modelId ?? '',
          modelLabel: String(m.metadata?.modelLabel ?? m.modelId ?? ''),
          ok: true,
          text: m.content,
          latencyMs: typeof m.metadata?.latencyMs === 'number' ? m.metadata.latencyMs : undefined,
          estimatedCostUsd:
            typeof m.metadata?.estimatedCostUsd === 'string'
              ? m.metadata.estimatedCostUsd
              : undefined,
        }));
      setMembers(memberRows);

      const synMsg = msgs.find((m) => m.agentRole === 'synthesis');
      if (synMsg) {
        setSynthesis({
          executiveSummary: String(synMsg.metadata?.executiveSummary ?? ''),
          consensusPoints: (synMsg.metadata?.consensusPoints as string[]) ?? [],
          disagreements: (synMsg.metadata?.disagreements as string[]) ?? [],
          uncertainties: (synMsg.metadata?.uncertainties as string[]) ?? [],
          finalAnswer: synMsg.content,
          latencyMs:
            typeof synMsg.metadata?.latencyMs === 'number' ? synMsg.metadata.latencyMs : undefined,
          estimatedCostUsd:
            typeof synMsg.metadata?.estimatedCostUsd === 'string'
              ? synMsg.metadata.estimatedCostUsd
              : undefined,
          modelLabel: 'Gemini Helium Deep',
        });
      }
      setActiveTab('synthesis');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open saved Council run.');
    }
  }

  const activeMember = members.find((m) => m.role === activeTab);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            AI Council
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            Four specialist models analyze your request independently in parallel, then a Synthesis Chair reconciles their insights, disagreements, and uncertainties.
          </p>
        </div>

        <label className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
          <span>Project</span>
          <select
            value={projectId ?? ''}
            onChange={(e) => setProjectId(e.target.value ? Number(e.target.value) : null)}
            className="rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#141622] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
          >
            <option value="">None</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Specialist Roster & Model Assignment */}
      <form
        onSubmit={conveneCouncil}
        className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] p-6 space-y-6"
      >
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {councilSpecs.map((spec) => (
            <div
              key={spec.role}
              className="pt-3 border-t border-slate-200 dark:border-white/10 flex flex-col justify-between gap-3"
            >
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  {spec.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {spec.focus}
                </p>
              </div>
              <select
                aria-label={`Model for ${spec.title}`}
                value={agentModels[spec.role] ?? spec.defaultModelId}
                onChange={(e) =>
                  setAgentModels((prev) => ({ ...prev, [spec.role]: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                {models.map((m) => {
                  const disabled = m.provider === 'openrouter' && !openRouterAvailable;
                  return (
                    <option key={m.id} value={m.id} disabled={disabled}>
                      {m.label}
                    </option>
                  );
                })}
              </select>
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            placeholder="Describe a complex problem—for example: 'Design a complete multi-vendor e-commerce platform with checkout, search, inventory sync, and admin analytics.'"
            className="flex-1 resize-none rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-4 py-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="submit"
            disabled={!prompt.trim() || isRunning}
            className="h-11 px-6 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-sm font-medium inline-flex items-center justify-center gap-2 hover:from-indigo-500 hover:to-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            <span>{isRunning ? 'Deliberating…' : 'Run AI Council'}</span>
          </button>
        </div>

        {history.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-white/5 flex flex-wrap items-center gap-3 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Saved sessions:</span>
            {history.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => void loadSavedCouncil(h.id)}
                className="text-indigo-600 dark:text-indigo-400 hover:underline truncate max-w-[220px] cursor-pointer"
              >
                {h.title.replace(/^Council:\s*/, '')}
              </button>
            ))}
          </div>
        )}
      </form>

      {error && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {isRunning && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] py-16 text-center space-y-3">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-500 mx-auto" />
          <p className="font-display font-semibold text-sm text-slate-900 dark:text-white">
            Executing 4 independent Council models in parallel, then synthesizing…
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            This usually takes 15–40 seconds because every specialist produces a real, separate model response.
          </p>
        </div>
      )}

      {!isRunning && !synthesis && members.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 py-16 text-center">
          <GitMerge className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            Ready to convene your AI Council
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Try a sample challenge:
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {[
              'Build a complete e-commerce website architecture and launch plan.',
              'Design a privacy-first personal finance tracker for mobile and web.',
              'Plan a migration from a monolith API to resilient background queues.',
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setPrompt(sample)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-xs text-slate-700 dark:text-slate-300 hover:border-indigo-500/60 transition-colors cursor-pointer"
              >
                {sample}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Results Inspector */}
      {!isRunning && synthesis && (
        <div className="space-y-6">
          {/* Interactive Tab Bar */}
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-white/5 w-fit">
            <button
              type="button"
              onClick={() => setActiveTab('synthesis')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'synthesis'
                  ? 'bg-white dark:bg-[#181b2c] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Final Synthesis
            </button>
            {members.map((m) => (
              <button
                key={m.role}
                type="button"
                onClick={() => setActiveTab(m.role)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === m.role
                    ? 'bg-white dark:bg-[#181b2c] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {m.title}
              </button>
            ))}
          </div>

          {activeTab === 'synthesis' ? (
            <div className="space-y-6">
              <div className="rounded-2xl border border-indigo-200 dark:border-indigo-500/30 bg-white dark:bg-[#101119] p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-white/10">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      Council Final Blueprint
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      Synthesized by {synthesis.modelLabel ?? 'Gemini Helium Deep'}
                      {synthesis.latencyMs ? ` · ${(synthesis.latencyMs / 1000).toFixed(2)}s` : ''}
                      {synthesis.estimatedCostUsd ? ` · $${synthesis.estimatedCostUsd}` : ''}
                    </p>
                  </div>
                </div>

                {synthesis.executiveSummary && (
                  <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                    {synthesis.executiveSummary}
                  </p>
                )}

                <div className="grid md:grid-cols-3 gap-5 pt-2">
                  <div className="pt-3 border-t border-slate-200 dark:border-white/10">
                    <h3 className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-2">
                      Consensus Points
                    </h3>
                    <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                      {synthesis.consensusPoints.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-3 border-t border-slate-200 dark:border-white/10">
                    <h3 className="text-xs font-semibold text-amber-700 dark:text-amber-400 mb-2">
                      Disagreements Surfaced
                    </h3>
                    <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                      {synthesis.disagreements.length > 0 ? (
                        synthesis.disagreements.map((item, i) => <li key={i}>{item}</li>)
                      ) : (
                        <li>No major conflicts flagged.</li>
                      )}
                    </ul>
                  </div>

                  <div className="pt-3 border-t border-slate-200 dark:border-white/10">
                    <h3 className="text-xs font-semibold text-rose-700 dark:text-rose-400 mb-2">
                      Open Uncertainties
                    </h3>
                    <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                      {synthesis.uncertainties.length > 0 ? (
                        synthesis.uncertainties.map((item, i) => <li key={i}>{item}</li>)
                      ) : (
                        <li>No critical unknowns identified.</li>
                      )}
                    </ul>
                  </div>
                </div>

                <div className="pt-5 border-t border-slate-200 dark:border-white/10">
                  <MarkdownView content={synthesis.finalAnswer} />
                </div>
              </div>
            </div>
          ) : activeMember ? (
            <article className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] p-6">
              <div className="pb-4 mb-5 border-b border-slate-200 dark:border-white/10">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {activeMember.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {activeMember.modelLabel}
                  {activeMember.latencyMs ? ` · ${(activeMember.latencyMs / 1000).toFixed(2)}s` : ''}
                  {activeMember.estimatedCostUsd ? ` · $${activeMember.estimatedCostUsd}` : ''}
                </p>
              </div>
              {activeMember.ok && activeMember.text ? (
                <MarkdownView content={activeMember.text} />
              ) : (
                <p className="text-sm text-rose-600 dark:text-rose-400">{activeMember.error}</p>
              )}
            </article>
          ) : null}
        </div>
      )}
    </div>
  );
}
