import { useState } from 'react';
import { Columns3, Loader2, Play } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { ModelConfig } from '../lib/models';
import type {
  CompareAnalysis,
  CompareResultItem,
  ConversationSummary,
  ProjectRecord,
} from '../types';
import { MarkdownView } from './MarkdownView';

interface CompareViewProps {
  models: ModelConfig[];
  openRouterAvailable: boolean;
  projects: ProjectRecord[];
  activeProjectId: number | null;
  conversations: ConversationSummary[];
  onRefreshConversations: () => void;
}

export function CompareView({
  models,
  openRouterAvailable,
  projects,
  activeProjectId,
  conversations,
  onRefreshConversations,
}: CompareViewProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([
    'gemini-helium',
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
  ]);
  const [prompt, setPrompt] = useState('');
  const [projectId, setProjectId] = useState<number | null>(activeProjectId);
  const [isRunning, setIsRunning] = useState(false);
  const [results, setResults] = useState<CompareResultItem[]>([]);
  const [analysis, setAnalysis] = useState<CompareAnalysis | null>(null);
  const [activePromptLabel, setActivePromptLabel] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const history = conversations.filter((c) => c.mode === 'compare').slice(0, 8);

  function toggleModel(id: string) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 2 ? prev.filter((x) => x !== id) : prev;
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  }

  async function runComparison(e?: React.FormEvent) {
    e?.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isRunning) return;

    setIsRunning(true);
    setError(null);
    setActivePromptLabel(trimmed);
    setResults([]);
    setAnalysis(null);

    try {
      const res = await authFetch('/api/compare', {
        method: 'POST',
        body: JSON.stringify({
          prompt: trimmed,
          modelIds: selectedIds,
          projectId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Comparison failed.');
      setResults(data.results || []);
      setAnalysis(data.analysis || null);
      onRefreshConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to compare models.');
    } finally {
      setIsRunning(false);
    }
  }

  async function loadSaved(id: number) {
    setError(null);
    try {
      const res = await authFetch(`/api/conversations/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load saved comparison.');
      const userMsg = data.messages?.find((m: { role: string }) => m.role === 'user');
      const assistantMsg = data.messages?.find((m: { role: string }) => m.role === 'assistant');
      if (userMsg) {
        setActivePromptLabel(userMsg.content);
        setPrompt(userMsg.content);
      }
      if (assistantMsg?.content) {
        const parsed = JSON.parse(assistantMsg.content);
        setResults(parsed.results || []);
        setAnalysis(parsed.analysis || null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open saved comparison.');
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Multi-Model Comparison
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Select 2 to 3 models, send one prompt, and compare accuracy, depth, and speed side by side.
          </p>
        </div>
        <label className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
          <span>Project Context</span>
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

      {/* Model Toggle Strip + Prompt Form */}
      <form
        onSubmit={runComparison}
        className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] p-5 space-y-5"
      >
        <div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2.5">
            Select 2–3 models ({selectedIds.length} active)
          </div>
          <div className="flex flex-wrap gap-2">
            {models.map((m) => {
              const selected = selectedIds.includes(m.id);
              const unavailable = m.provider === 'openrouter' && !openRouterAvailable;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={unavailable}
                  onClick={() => toggleModel(m.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    selected
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200'
                      : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={2}
            placeholder="Enter a prompt to test across all selected models simultaneously…"
            className="flex-1 resize-none rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="submit"
            disabled={!prompt.trim() || selectedIds.length < 2 || isRunning}
            className="h-11 px-5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-sm font-medium inline-flex items-center justify-center gap-2 hover:from-indigo-500 hover:to-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            <span>{isRunning ? 'Running…' : 'Compare Models'}</span>
          </button>
        </div>

        {history.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-white/5 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Recent:</span>
            {history.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => void loadSaved(item.id)}
                className="text-indigo-600 dark:text-indigo-400 hover:underline truncate max-w-[200px] cursor-pointer"
              >
                {item.title.replace(/^Compare:\s*/, '')}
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

      {/* Parallel Output Columns */}
      {isRunning && (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {selectedIds.map((id) => {
            const m = models.find((x) => x.id === id);
            return (
              <div
                key={id}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] p-5 h-64 flex flex-col justify-center items-center gap-2 text-sm text-slate-500"
              >
                <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
                <span>Waiting for {m?.label ?? id}…</span>
              </div>
            );
          })}
        </div>
      )}

      {!isRunning && results.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 py-16 text-center">
          <Columns3 className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            No comparison run yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Try asking all three models to design a caching strategy or explain a difficult concept.
          </p>
        </div>
      )}

      {!isRunning && results.length > 0 && (
        <div className="space-y-6">
          {analysis && (
            <section className="rounded-2xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/50 dark:bg-indigo-950/20 p-6">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Evaluation Summary for &ldquo;{activePromptLabel.slice(0, 90)}
                {activePromptLabel.length > 90 ? '…' : ''}&rdquo;
              </h2>
              <p className="text-sm text-slate-700 dark:text-slate-300 mt-2">
                {analysis.recommendation}
              </p>
              <div className="grid md:grid-cols-2 gap-6 mt-5 pt-4 border-t border-indigo-200/70 dark:border-indigo-500/20">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                    Points of agreement
                  </h3>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {analysis.agreements.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                    Key differences
                  </h3>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                    {analysis.differences.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
          )}

          <div
            className={`grid gap-5 ${
              results.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'
            }`}
          >
            {results.map((r) => (
              <article
                key={r.modelId}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] flex flex-col min-w-0"
              >
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10">
                  <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-white truncate">
                    {r.label}
                  </h3>
                  {r.ok && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {((r.latencyMs ?? 0) / 1000).toFixed(2)}s · {r.completionTokens ?? 0} tok · ${r.estimatedCostUsd ?? '0.0000'}
                    </p>
                  )}
                </div>
                <div className="p-5 flex-1 overflow-x-auto">
                  {r.ok && r.text ? (
                    <MarkdownView content={r.text} />
                  ) : (
                    <p className="text-sm text-rose-600 dark:text-rose-400">{r.error}</p>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
