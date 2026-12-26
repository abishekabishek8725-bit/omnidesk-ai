import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { ModelConfig } from '../lib/models';
import type {
  ChatMessageRecord,
  ConversationSummary,
  ProjectRecord,
} from '../types';
import { MarkdownView } from './MarkdownView';

interface ChatViewProps {
  models: ModelConfig[];
  openRouterAvailable: boolean;
  defaultModelId: string;
  projects: ProjectRecord[];
  activeProjectId: number | null;
  onSelectProject: (id: number | null) => void;
  conversations: ConversationSummary[];
  onRefreshConversations: () => void;
  initialConversationId: number | null;
  onConversationChange: (id: number | null) => void;
  prefillPrompt?: string | null;
  onPrefillConsumed?: () => void;
}

export function ChatView({
  models,
  openRouterAvailable,
  defaultModelId,
  projects,
  activeProjectId,
  onSelectProject,
  conversations,
  onRefreshConversations,
  initialConversationId,
  onConversationChange,
  prefillPrompt,
  onPrefillConsumed,
}: ChatViewProps) {
  const [selectedModelId, setSelectedModelId] = useState(defaultModelId || 'gemini-helium');
  const [conversationId, setConversationId] = useState<number | null>(initialConversationId);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [isLoadingConv, setIsLoadingConv] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const chatConversations = conversations.filter((c) => c.mode === 'chat');

  useEffect(() => {
    if (defaultModelId && !conversationId) {
      setSelectedModelId(defaultModelId);
    }
  }, [defaultModelId, conversationId]);

  useEffect(() => {
    if (initialConversationId && initialConversationId !== conversationId) {
      void loadConversation(initialConversationId);
    }
  }, [initialConversationId]);

  useEffect(() => {
    if (prefillPrompt && prefillPrompt.trim()) {
      setInput(prefillPrompt);
      onPrefillConsumed?.();
    }
  }, [prefillPrompt, onPrefillConsumed]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isStreaming]);

  async function loadConversation(id: number) {
    setIsLoadingConv(true);
    setError(null);
    try {
      const res = await authFetch(`/api/conversations/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load conversation.');
      setConversationId(id);
      onConversationChange(id);
      setMessages(data.messages || []);
      if (data.conversation?.modelId) setSelectedModelId(data.conversation.modelId);
      if (data.conversation?.projectId !== undefined) {
        onSelectProject(data.conversation.projectId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load chat.');
    } finally {
      setIsLoadingConv(false);
    }
  }

  function startNewChat() {
    setConversationId(null);
    onConversationChange(null);
    setMessages([]);
    setError(null);
    setInput('');
  }

  async function handleDeleteConversation(id: number) {
    try {
      const res = await authFetch(`/api/conversations/${id}`, { method: 'DELETE' });
      if (!res.ok) return;
      if (conversationId === id) {
        startNewChat();
      }
      onRefreshConversations();
    } catch {
      setError('Failed to delete conversation.');
    }
  }

  async function sendPrompt(promptText: string) {
    const trimmed = promptText.trim();
    if (!trimmed || isStreaming) return;

    setError(null);
    setInput('');
    setIsStreaming(true);

    const tempUserId = -Date.now();
    const tempAssistantId = tempUserId - 1;
    setMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        conversationId: conversationId ?? 0,
        role: 'user',
        content: trimmed,
        modelId: selectedModelId,
        agentRole: null,
        metadata: null,
        createdAt: new Date().toISOString(),
      },
      {
        id: tempAssistantId,
        conversationId: conversationId ?? 0,
        role: 'assistant',
        content: '',
        modelId: selectedModelId,
        agentRole: null,
        metadata: null,
        createdAt: new Date().toISOString(),
      },
    ]);

    try {
      const response = await authFetch('/api/chat/stream', {
        method: 'POST',
        body: JSON.stringify({
          conversationId,
          projectId: activeProjectId,
          modelId: selectedModelId,
          prompt: trimmed,
        }),
      });

      if (!response.ok || !response.body) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || 'Failed to start AI stream.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() ?? '';

        for (const block of blocks) {
          const lines = block.split('\n');
          const eventLine = lines.find((l) => l.startsWith('event: '));
          const dataLine = lines.find((l) => l.startsWith('data: '));
          if (!eventLine || !dataLine) continue;

          const eventName = eventLine.slice(7).trim();
          const payload = JSON.parse(dataLine.slice(6));

          if (eventName === 'meta') {
            setConversationId(payload.conversationId);
            onConversationChange(payload.conversationId);
          } else if (eventName === 'delta') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId ? { ...m, content: m.content + payload.text } : m,
              ),
            );
          } else if (eventName === 'done') {
            setMessages((prev) =>
              prev.map((m) => (m.id === tempAssistantId ? payload.message : m)),
            );
            onRefreshConversations();
          } else if (eventName === 'error') {
            throw new Error(payload.error || 'Stream error occurred.');
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete response.');
      setMessages((prev) => prev.filter((m) => m.id !== tempAssistantId));
    } finally {
      setIsStreaming(false);
    }
  }

  function handleRegenerate() {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUser) {
      void sendPrompt(lastUser.content);
    }
  }

  async function handleCopyMessage(msg: ChatMessageRecord) {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore clipboard failure
    }
  }

  async function handleSaveEditedPrompt(msg: ChatMessageRecord) {
    const updated = editingText.trim();
    if (!updated || isStreaming) return;
    setEditingMessageId(null);
    setError(null);

    if (conversationId && msg.id > 0) {
      try {
        const res = await authFetch(
          `/api/conversations/${conversationId}/messages/${msg.id}/from`,
          { method: 'DELETE' },
        );
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Could not edit prompt.');
        }
        setMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === msg.id);
          return idx === -1 ? prev : prev.slice(0, idx);
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to update prompt.');
        return;
      }
    } else {
      setMessages((prev) => {
        const idx = prev.findIndex((m) => m.id === msg.id);
        return idx === -1 ? prev : prev.slice(0, idx);
      });
    }

    await sendPrompt(updated);
  }

  const getModelLabel = (id: string | null) =>
    models.find((m) => m.id === id)?.label ?? id ?? 'Gemini Helium';

  return (
    <div className="h-[calc(100vh-4rem)] flex overflow-hidden">
      {/* Chat History Rail */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0e16]">
        <div className="p-3.5 border-b border-slate-200 dark:border-white/10">
          <button
            type="button"
            onClick={startNewChat}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-sm font-medium hover:from-indigo-500 hover:to-blue-500 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Chat</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {chatConversations.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 px-3 py-4">
              Your saved chats appear here once you send a prompt.
            </p>
          ) : (
            chatConversations.map((conv) => (
              <div
                key={conv.id}
                className={`group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                  conversationId === conv.id
                    ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void loadConversation(conv.id)}
                  className="flex-1 text-left truncate cursor-pointer"
                >
                  {conv.title}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteConversation(conv.id)}
                  aria-label="Delete conversation"
                  className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-500 transition-opacity cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Active Chat Column */}
      <div className="flex-1 flex flex-col min-w-0 bg-slate-50 dark:bg-[#09090f]">
        {/* Chat Controls Bar */}
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 bg-white/80 dark:bg-[#0d0e16]/80">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <span>Model</span>
              <select
                value={selectedModelId}
                onChange={(e) => setSelectedModelId(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#141622] px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {models.map((m) => {
                  const disabled = m.provider === 'openrouter' && !openRouterAvailable;
                  return (
                    <option key={m.id} value={m.id} disabled={disabled}>
                      {m.label}
                      {disabled ? ' (Server key unset)' : ''}
                    </option>
                  );
                })}
              </select>
            </label>

            <label className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <span>Project</span>
              <select
                value={activeProjectId ?? ''}
                onChange={(e) => onSelectProject(e.target.value ? Number(e.target.value) : null)}
                className="rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#141622] px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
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

          <button
            type="button"
            onClick={startNewChat}
            className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Chat</span>
          </button>
        </div>

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
          <div className="max-w-3xl mx-auto space-y-6">
            {isLoadingConv ? (
              <div className="flex items-center justify-center py-20 text-sm text-slate-500 gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading conversation…</span>
              </div>
            ) : messages.length === 0 ? (
              <div className="py-16 text-center">
                <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                  What are we working on today?
                </h2>
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Choose any configured model above and send a prompt. Responses stream live and save automatically to your account.
                </p>
                <div className="mt-8 grid sm:grid-cols-2 gap-3 text-left max-w-xl mx-auto">
                  {[
                    'Design a PostgreSQL schema for a multi-tenant SaaS billing engine.',
                    'Write a clean TypeScript rate-limiter middleware using sliding windows.',
                    'Compare monolith vs modular services for a 6-person startup team.',
                    'Create a concise 30-day study plan for distributed systems fundamentals.',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendPrompt(prompt)}
                      className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] p-3.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300 hover:border-indigo-500/50 transition-colors text-left cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => (
                <div
                  key={msg.id}
                  className={msg.role === 'user' ? 'flex justify-end' : 'flex justify-start'}
                >
                  {msg.role === 'user' ? (
                    <div className="max-w-[85%] flex flex-col items-end gap-1.5 group">
                      {editingMessageId === msg.id ? (
                        <div className="w-full min-w-[260px] sm:min-w-[380px] rounded-2xl border border-indigo-400 bg-white dark:bg-[#141622] p-3 space-y-2">
                          <textarea
                            rows={3}
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            className="w-full resize-none rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0d0e16] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingMessageId(null)}
                              className="px-3 py-1 rounded-md text-xs text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/15 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSaveEditedPrompt(msg)}
                              disabled={!editingText.trim()}
                              className="px-3 py-1 rounded-md text-xs font-medium bg-gradient-to-r from-indigo-600 to-blue-600 text-white disabled:opacity-50 cursor-pointer"
                            >
                              Save &amp; Resend
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="rounded-2xl bg-gradient-to-r from-indigo-600 to-blue-600 text-white px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap">
                            {msg.content}
                          </div>
                          {!isStreaming && msg.id > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMessageId(msg.id);
                                setEditingText(msg.content);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 opacity-75 group-hover:opacity-100 transition-opacity cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit prompt</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="w-full">
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {getModelLabel(msg.modelId)}
                        </span>
                        {typeof msg.metadata?.latencyMs === 'number' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {(msg.metadata.latencyMs / 1000).toFixed(2)}s
                            </span>
                          </>
                        )}
                        {typeof msg.metadata?.completionTokens === 'number' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {msg.metadata.completionTokens} tok
                            </span>
                          </>
                        )}
                      </div>

                      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] px-5 py-4">
                        {msg.content ? (
                          <MarkdownView content={msg.content} />
                        ) : (
                          <div className="flex items-center gap-2 text-sm text-slate-400">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Thinking…</span>
                          </div>
                        )}
                      </div>

                      {msg.content && !isStreaming && (
                        <div className="mt-2 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                          <button
                            type="button"
                            onClick={() => void handleCopyMessage(msg)}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                          </button>
                          {idx === messages.length - 1 && (
                            <button
                              type="button"
                              onClick={handleRegenerate}
                              className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Regenerate</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}

            {error && (
              <div className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        </div>

        {/* Prompt Composer */}
        <div className="border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0e16] px-4 sm:px-6 py-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendPrompt(input);
            }}
            className="max-w-3xl mx-auto flex items-end gap-3"
          >
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendPrompt(input);
                }
              }}
              rows={2}
              placeholder="Ask anything, paste code, or brainstorm ideas… (Enter to send)"
              className="flex-1 resize-none rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={!input.trim() || isStreaming}
              className="h-11 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-sm font-medium inline-flex items-center gap-2 hover:from-indigo-500 hover:to-blue-500 transition-all disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isStreaming ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
