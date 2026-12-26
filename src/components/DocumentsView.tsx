import { useRef, useState } from 'react';
import { FileText, Loader2, Search, Send, Trash2, Upload, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { ModelConfig } from '../lib/models';
import type { DocumentSearchHit, DocumentSummary } from '../types';
import { MarkdownView } from './MarkdownView';

interface DocumentsViewProps {
  documents: DocumentSummary[];
  models: ModelConfig[];
  openRouterAvailable: boolean;
  onRefresh: () => void;
}

interface QaTurn {
  id: number;
  question: string;
  answer: string;
  latencyMs?: number;
}

export function DocumentsView({
  documents,
  models,
  openRouterAvailable,
  onRefresh,
}: DocumentsViewProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [selectedDocId, setSelectedDocId] = useState<number | null>(documents[0]?.id ?? null);
  const [modelId, setModelId] = useState('gemini-helium');
  const [question, setQuestion] = useState('');
  const [turnsByDoc, setTurnsByDoc] = useState<Record<number, QaTurn[]>>({});
  const [isUploading, setIsUploading] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<DocumentSearchHit[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeDoc = documents.find((d) => d.id === selectedDocId) ?? documents[0] ?? null;

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (file.size > 6 * 1024 * 1024) {
      setError('Maximum file size is 6 MB.');
      return;
    }

    setIsUploading(true);
    setError(null);
    try {
      const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      let payload: Record<string, unknown>;

      if (isPdf) {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) {
          binary += String.fromCharCode(bytes[i]);
        }
        payload = {
          fileName: file.name,
          mimeType: 'application/pdf',
          sizeBytes: file.size,
          contentBase64: btoa(binary),
        };
      } else {
        const rawText = await file.text();
        payload = {
          fileName: file.name,
          mimeType: file.type || 'text/plain',
          sizeBytes: file.size,
          rawText,
        };
      }

      const res = await authFetch('/api/documents', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Document upload failed.');
      onRefresh();
      if (data.document?.id) {
        setSelectedDocId(data.document.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload document.');
    } finally {
      setIsUploading(false);
    }
  }

  async function handleDelete(id: number) {
    try {
      const res = await authFetch(`/api/documents/${id}`, { method: 'DELETE' });
      if (!res.ok) return;
      if (selectedDocId === id) setSelectedDocId(null);
      onRefresh();
    } catch {
      setError('Failed to delete document.');
    }
  }

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDoc || !question.trim() || isAsking) return;
    const q = question.trim();
    setQuestion('');
    setIsAsking(true);
    setError(null);

    try {
      const res = await authFetch(`/api/documents/${activeDoc.id}/ask`, {
        method: 'POST',
        body: JSON.stringify({ question: q, modelId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Question failed.');

      setTurnsByDoc((prev) => ({
        ...prev,
        [activeDoc.id]: [
          ...(prev[activeDoc.id] ?? []),
          {
            id: Date.now(),
            question: q,
            answer: data.answer,
            latencyMs: data.latencyMs,
          },
        ],
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not answer document question.');
    } finally {
      setIsAsking(false);
    }
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDoc || !searchQuery.trim()) {
      setSearchHits(null);
      return;
    }
    setIsSearching(true);
    setError(null);
    try {
      const res = await authFetch(
        `/api/documents/${activeDoc.id}/search?q=${encodeURIComponent(searchQuery.trim())}`,
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Search failed.');
      setSearchHits(data.hits || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to search document.');
    } finally {
      setIsSearching(false);
    }
  }

  const activeTurns = activeDoc ? turnsByDoc[activeDoc.id] ?? [] : [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Document Intelligence
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Upload PDF or text documents and ask questions grounded strictly in their content.
          </p>
        </div>

        <div>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.txt,.md,.markdown,.csv,.json,.ts,.tsx,.js,.jsx,.py,.sql,.yaml,.yml"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-sm font-medium hover:from-indigo-500 hover:to-blue-500 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isUploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            <span>{isUploading ? 'Indexing Document…' : 'Upload PDF / Text'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {documents.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 py-20 text-center">
          <FileText className="w-9 h-9 text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            No documents uploaded yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            Upload a PDF report, Markdown spec, CSV export, or source file (max 6 MB). OmniDesk indexes it inside PostgreSQL for grounded Q&amp;A.
          </p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Document List */}
          <aside className="lg:col-span-4 space-y-2.5">
            {documents.map((doc) => {
              const active = activeDoc?.id === doc.id;
              return (
                <div
                  key={doc.id}
                  className={`rounded-xl border p-4 transition-colors ${
                    active
                      ? 'border-indigo-500 bg-white dark:bg-[#131524]'
                      : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] hover:border-slate-300 dark:hover:border-white/20'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedDocId(doc.id)}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-white truncate">
                        {doc.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums truncate">
                        {doc.fileName} · {(doc.sizeBytes / 1024).toFixed(1)} KB
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(doc.id)}
                      aria-label="Delete document"
                      className="text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {doc.summary && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-2.5 line-clamp-3 leading-relaxed">
                      {doc.summary}
                    </p>
                  )}
                </div>
              );
            })}
          </aside>

          {/* Grounded Q&A Pane */}
          <section className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] flex flex-col min-h-[460px]">
            {activeDoc && (
              <>
                <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display font-semibold text-base text-slate-900 dark:text-white truncate">
                      {activeDoc.title}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Answers are strictly grounded in this uploaded document.
                    </p>
                  </div>
                  <select
                    value={modelId}
                    onChange={(e) => setModelId(e.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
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

                <div className="px-5 py-3 border-b border-slate-100 dark:border-white/5 bg-slate-50/60 dark:bg-[#0d0e16]/60">
                  <form onSubmit={handleSearch} className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search exact text inside this document…"
                        className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#141622] pl-8 pr-8 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setSearchHits(null);
                          }}
                          aria-label="Clear search"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={isSearching}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isSearching ? 'Searching…' : 'Find'}
                    </button>
                  </form>

                  {searchHits !== null && (
                    <div className="mt-2.5 space-y-2 max-h-40 overflow-y-auto">
                      {searchHits.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          No matches found for &ldquo;{searchQuery}&rdquo;.
                        </p>
                      ) : (
                        searchHits.map((hit) => (
                          <button
                            key={hit.index}
                            type="button"
                            onClick={() => setQuestion(`Explain the context around: "${hit.matchText}" (line ${hit.lineNumber})`)}
                            className="w-full text-left rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] px-3 py-2 text-xs hover:border-indigo-500/50 cursor-pointer"
                          >
                            <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 mr-2">
                              Line {hit.lineNumber}
                            </span>
                            <span className="text-slate-600 dark:text-slate-300">{hit.snippet}</span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-5">
                  {activeTurns.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400 space-y-3">
                      <p>Ask anything about this document:</p>
                      <div className="flex flex-wrap justify-center gap-2">
                        {[
                          'Summarize the main takeaways in 5 bullet points.',
                          'What risks, dates, or action items are mentioned?',
                          'Extract any numbers, metrics, or tables from this file.',
                        ].map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setQuestion(s)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-300 hover:border-indigo-500/60 cursor-pointer"
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    activeTurns.map((t) => (
                      <div key={t.id} className="space-y-2.5">
                        <div className="flex justify-end">
                          <div className="max-w-[85%] rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 text-white px-4 py-2.5 text-sm">
                            {t.question}
                          </div>
                        </div>
                        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0d0e16] p-4">
                          <MarkdownView content={t.answer} />
                          {typeof t.latencyMs === 'number' && (
                            <p className="text-[11px] text-slate-400 mt-3 tabular-nums">
                              Grounded response · {(t.latencyMs / 1000).toFixed(2)}s
                            </p>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={handleAsk}
                  className="p-4 border-t border-slate-200 dark:border-white/10 flex gap-3 items-center"
                >
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ask a question grounded in this document…"
                    className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="submit"
                    disabled={!question.trim() || isAsking}
                    className="h-10 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isAsking ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>Ask</span>
                  </button>
                </form>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
