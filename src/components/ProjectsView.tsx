import { useState } from 'react';
import {
  BookmarkPlus,
  FolderKanban,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { ConversationSummary, ProjectPromptRecord, ProjectRecord } from '../types';

interface ProjectsViewProps {
  projects: ProjectRecord[];
  conversations: ConversationSummary[];
  onRefresh: () => void;
  onOpenChat: (conversationId: number | null, projectId: number, prefillPrompt?: string) => void;
}

const ACCENT_DOTS: Record<string, string> = {
  indigo: 'bg-indigo-500',
  blue: 'bg-blue-500',
  violet: 'bg-violet-500',
  emerald: 'bg-emerald-500',
  slate: 'bg-slate-500',
};

export function ProjectsView({
  projects,
  conversations,
  onRefresh,
  onOpenChat,
}: ProjectsViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [systemInstructions, setSystemInstructions] = useState('');
  const [accentColor, setAccentColor] = useState('indigo');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [expandedProjectId, setExpandedProjectId] = useState<number | null>(null);
  const [promptsByProject, setPromptsByProject] = useState<Record<number, ProjectPromptRecord[]>>({});
  const [newPromptTitle, setNewPromptTitle] = useState('');
  const [newPromptText, setNewPromptText] = useState('');
  const [savingPrompt, setSavingPrompt] = useState(false);

  function openNew() {
    setEditingId(null);
    setName('');
    setDescription('');
    setSystemInstructions('');
    setAccentColor('indigo');
    setShowForm(true);
    setError(null);
  }

  function openEdit(p: ProjectRecord) {
    setEditingId(p.id);
    setName(p.name);
    setDescription(p.description);
    setSystemInstructions(p.systemInstructions);
    setAccentColor(p.accentColor || 'indigo');
    setShowForm(true);
    setError(null);
  }

  async function togglePrompts(projectId: number) {
    if (expandedProjectId === projectId) {
      setExpandedProjectId(null);
      return;
    }
    setExpandedProjectId(projectId);
    setError(null);
    try {
      const res = await authFetch(`/api/projects/${projectId}/prompts`);
      const data = await res.json();
      if (res.ok) {
        setPromptsByProject((prev) => ({ ...prev, [projectId]: data.prompts || [] }));
      }
    } catch {
      setError('Failed to load saved prompts.');
    }
  }

  async function handleSavePrompt(e: React.FormEvent, projectId: number) {
    e.preventDefault();
    if (!newPromptTitle.trim() || !newPromptText.trim()) return;
    setSavingPrompt(true);
    setError(null);
    try {
      const res = await authFetch(`/api/projects/${projectId}/prompts`, {
        method: 'POST',
        body: JSON.stringify({
          title: newPromptTitle.trim(),
          promptText: newPromptText.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save prompt.');
      setPromptsByProject((prev) => ({
        ...prev,
        [projectId]: [data.prompt, ...(prev[projectId] || [])],
      }));
      setNewPromptTitle('');
      setNewPromptText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save prompt.');
    } finally {
      setSavingPrompt(false);
    }
  }

  async function handleDeletePrompt(projectId: number, promptId: number) {
    try {
      const res = await authFetch(`/api/project-prompts/${promptId}`, { method: 'DELETE' });
      if (!res.ok) return;
      setPromptsByProject((prev) => ({
        ...prev,
        [projectId]: (prev[projectId] || []).filter((pr) => pr.id !== promptId),
      }));
    } catch {
      setError('Failed to delete saved prompt.');
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const url = editingId ? `/api/projects/${editingId}` : '/api/projects';
      const method = editingId ? 'PATCH' : 'POST';
      const res = await authFetch(url, {
        method,
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          systemInstructions: systemInstructions.trim(),
          accentColor,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save project.');
      setShowForm(false);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save project.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: number) {
    try {
      const res = await authFetch(`/api/projects/${id}`, { method: 'DELETE' });
      if (!res.ok) return;
      if (expandedProjectId === id) setExpandedProjectId(null);
      onRefresh();
    } catch {
      setError('Failed to delete project.');
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            AI Projects
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Organize conversations, reusable saved prompts, and custom instructions per workspace.
          </p>
        </div>

        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-sm font-medium hover:from-indigo-500 hover:to-blue-500 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Project</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-indigo-200 dark:border-indigo-500/35 bg-white dark:bg-[#101119] p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold text-base text-slate-900 dark:text-white">
              {editingId ? 'Edit Project' : 'Create Project'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 space-y-1.5">
              <span>Project name</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Mobile App Architecture"
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 space-y-1.5">
              <span>Accent color</span>
              <select
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="indigo">Indigo</option>
                <option value="blue">Blue</option>
                <option value="violet">Violet</option>
                <option value="emerald">Emerald</option>
                <option value="slate">Slate</option>
              </select>
            </label>
          </div>

          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 space-y-1.5">
            <span>Short description</span>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What goals or deliverables belong in this workspace?"
              className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </label>

          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 space-y-1.5">
            <span>Project-specific instructions</span>
            <textarea
              rows={3}
              value={systemInstructions}
              onChange={(e) => setSystemInstructions(e.target.value)}
              placeholder="Example: Always answer with TypeScript strict types, explain trade-offs briefly, and keep examples production-ready."
              className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving…' : editingId ? 'Save Changes' : 'Create Project'}
            </button>
          </div>
        </form>
      )}

      {projects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 py-16 text-center">
          <FolderKanban className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            No projects created yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Create your first project to bundle chats, reusable prompts, and custom model instructions.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5 items-start">
          {projects.map((p) => {
            const linked = conversations.filter((c) => c.projectId === p.id);
            const isExpanded = expandedProjectId === p.id;
            const savedPrompts = promptsByProject[p.id] || [];
            return (
              <article
                key={p.id}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] p-6 flex flex-col justify-between gap-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${ACCENT_DOTS[p.accentColor] ?? 'bg-indigo-500'}`}
                        aria-hidden="true"
                      />
                      <h2 className="font-display font-semibold text-base text-slate-900 dark:text-white truncate">
                        {p.name}
                      </h2>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        aria-label="Edit project"
                        className="text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(p.id)}
                        aria-label="Delete project"
                        className="text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {p.description && (
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
                      {p.description}
                    </p>
                  )}

                  {p.systemInstructions && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-3 pt-3 border-t border-slate-100 dark:border-white/5 line-clamp-3">
                      {p.systemInstructions}
                    </p>
                  )}
                </div>

                <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-white/5">
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {linked.length} saved {linked.length === 1 ? 'conversation' : 'conversations'}
                  </div>

                  {linked.slice(0, 2).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onOpenChat(c.id, p.id)}
                      className="w-full flex items-center gap-2 text-left text-xs text-indigo-600 dark:text-indigo-400 hover:underline truncate cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{c.title}</span>
                    </button>
                  ))}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenChat(null, p.id)}
                      className="flex-1 py-2 px-3 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      Start Chat
                    </button>
                    <button
                      type="button"
                      onClick={() => void togglePrompts(p.id)}
                      className="inline-flex items-center gap-1.5 py-2 px-3 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      <span>{isExpanded ? 'Hide Prompts' : 'Prompts'}</span>
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="pt-3 border-t border-slate-100 dark:border-white/5 space-y-3">
                      <form onSubmit={(e) => void handleSavePrompt(e, p.id)} className="space-y-2">
                        <input
                          type="text"
                          value={newPromptTitle}
                          onChange={(e) => setNewPromptTitle(e.target.value)}
                          placeholder="Prompt title (e.g., Code Review)"
                          className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                        />
                        <textarea
                          rows={2}
                          value={newPromptText}
                          onChange={(e) => setNewPromptText(e.target.value)}
                          placeholder="Reusable prompt template…"
                          className="w-full resize-none rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="submit"
                          disabled={savingPrompt || !newPromptTitle.trim() || !newPromptText.trim()}
                          className="w-full py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
                        >
                          {savingPrompt ? 'Saving…' : 'Save Prompt'}
                        </button>
                      </form>

                      {savedPrompts.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          No saved prompts for this project yet.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {savedPrompts.map((pr) => (
                            <div
                              key={pr.id}
                              className="rounded-lg bg-slate-50 dark:bg-[#0d0e16] p-2.5 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                                  {pr.title}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleDeletePrompt(p.id, pr.id)}
                                  aria-label="Delete saved prompt"
                                  className="text-slate-400 hover:text-rose-500 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                                {pr.promptText}
                              </p>
                              <button
                                type="button"
                                onClick={() => onOpenChat(null, p.id, pr.promptText)}
                                className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                              >
                                Use in Chat
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
