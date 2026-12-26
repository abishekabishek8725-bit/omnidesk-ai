
import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Loader2,
  Plus,
  Send,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { authFetch, getAuthToken } from '../lib/firebase';
import { buildWebSocketUrl } from '../lib/platform';
import type { ModelConfig } from '../lib/models';
import type {
  RoomMemberItem,
  RoomMessageItem,
  RoomSummary,
  UserProfile,
} from '../types';
import { MarkdownView } from './MarkdownView';

interface RoomsViewProps {
  rooms: RoomSummary[];
  models: ModelConfig[];
  openRouterAvailable: boolean;
  currentUser: UserProfile;
  onRefreshRooms: () => void;
}

export function RoomsView({
  rooms,
  models,
  openRouterAvailable,
  currentUser,
  onRefreshRooms,
}: RoomsViewProps) {
  const [activeRoomId, setActiveRoomId] = useState<number | null>(rooms[0]?.id ?? null);
  const [roomDetails, setRoomDetails] = useState<{
    room: RoomSummary;
    members: RoomMemberItem[];
    messages: RoomMessageItem[];
  } | null>(null);
  const [presence, setPresence] = useState<Array<{ userId: number; displayName: string }>>([]);
  const [roomName, setRoomName] = useState('');
  const [inviteInput, setInviteInput] = useState('');
  const [messageInput, setMessageInput] = useState('');
  const [selectedModelId, setSelectedModelId] = useState('gemini-helium');
  const [askAi, setAskAi] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [isLoadingRoom, setIsLoadingRoom] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!activeRoomId && rooms.length > 0) {
      setActiveRoomId(rooms[0].id);
    }
  }, [rooms, activeRoomId]);

  useEffect(() => {
    if (!activeRoomId) {
      setRoomDetails(null);
      return;
    }

    let cancelled = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    async function loadDetails() {
      setIsLoadingRoom(true);
      setError(null);

      try {
        const res = await authFetch(`/api/rooms/${activeRoomId}`);
        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.error || 'Could not load room.');
        }

        if (!cancelled) {
          setRoomDetails({
            room: { ...data.room, role: data.membership?.role ?? 'editor' },
            members: data.members || [],
            messages: data.messages || [],
          });
          setPresence(data.presence || []);
          setSelectedModelId(data.room?.modelId || 'gemini-helium');
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load room.');
        }
      } finally {
        if (!cancelled) setIsLoadingRoom(false);
      }
    }

    async function connectSocket() {
      try {
        const token = await getAuthToken();

        if (cancelled) return;

        // Uses the configured backend URL for web, Android and iOS.
        const ws = new WebSocket(buildWebSocketUrl('/ws'));
        socket = ws;

        ws.addEventListener('open', () => {
          setWsConnected(true);
          ws.send(
            JSON.stringify({
              type: 'room:join',
              token,
              roomId: activeRoomId,
            }),
          );
        });

        ws.addEventListener('message', (ev) => {
          try {
            const payload = JSON.parse(String(ev.data)) as {
              type?: string;
              message?: RoomMessageItem;
              users?: Array<{ userId: number; displayName: string }>;
              userId?: number;
              role?: 'editor' | 'viewer';
            };

            if (payload.type === 'room:message' && payload.message) {
              const incoming = payload.message;

              setRoomDetails((prev) => {
                if (!prev || prev.room.id !== incoming.roomId) return prev;
                if (prev.messages.some((m) => m.id === incoming.id)) return prev;
                return { ...prev, messages: [...prev.messages, incoming] };
              });
            } else if (payload.type === 'room:presence' && payload.users) {
              setPresence(payload.users);
            } else if (
              payload.type === 'room:member_updated' &&
              payload.userId &&
              payload.role
            ) {
              setRoomDetails((prev) => {
                if (!prev) return prev;

                return {
                  ...prev,
                  members: prev.members.map((mem) =>
                    mem.userId === payload.userId
                      ? { ...mem, role: payload.role! }
                      : mem,
                  ),
                };
              });
            }
          } catch {
            // Ignore malformed socket messages.
          }
        });

        ws.addEventListener('close', () => {
          setWsConnected(false);

          if (!cancelled) {
            reconnectTimer = setTimeout(() => void connectSocket(), 3000);
          }
        });

        ws.addEventListener('error', () => {
          setWsConnected(false);
        });
      } catch (err) {
        setWsConnected(false);

        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to connect to the room live service.',
          );
        }
      }
    }

    void loadDetails();
    void connectSocket();

    return () => {
      cancelled = true;

      if (reconnectTimer) clearTimeout(reconnectTimer);

      socket?.close();
    };
  }, [activeRoomId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [roomDetails?.messages.length]);

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!roomName.trim()) return;

    setError(null);

    try {
      const res = await authFetch('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({
          name: roomName.trim(),
          modelId: selectedModelId,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Could not create room.');
      }

      setRoomName('');
      onRefreshRooms();
      setActiveRoomId(data.room.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Room creation failed.');
    }
  }

  async function handleJoinRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteInput.trim()) return;

    setError(null);

    try {
      const res = await authFetch('/api/rooms/join', {
        method: 'POST',
        body: JSON.stringify({ inviteCode: inviteInput.trim() }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Invalid invite code.');
      }

      setInviteInput('');
      onRefreshRooms();
      setActiveRoomId(data.room.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join room.');
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();

    if (!activeRoomId || !messageInput.trim() || isSending) return;

    const content = messageInput.trim();
    setMessageInput('');
    setIsSending(true);
    setError(null);

    try {
      const res = await authFetch(`/api/rooms/${activeRoomId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content, askAi, modelId: selectedModelId }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to send message.');
      }

      // Avoid duplicate messages if WebSocket arrives slightly later.
      setRoomDetails((prev) => {
        if (!prev) return prev;

        const next = [...prev.messages];

        if (data.message && !next.some((m) => m.id === data.message.id)) {
          next.push(data.message);
        }

        if (data.aiMessage && !next.some((m) => m.id === data.aiMessage.id)) {
          next.push(data.aiMessage);
        }

        return { ...prev, messages: next };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send room message.');
    } finally {
      setIsSending(false);
    }
  }

  async function handleRoleChange(memberUserId: number, role: 'editor' | 'viewer') {
    if (!activeRoomId) return;

    try {
      const res = await authFetch(
        `/api/rooms/${activeRoomId}/members/${memberUserId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ role }),
        },
      );

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Could not update member role.');
      }

      setRoomDetails((prev) =>
        prev
          ? {
              ...prev,
              members: prev.members.map((m) =>
                m.userId === memberUserId ? { ...m, role } : m,
              ),
            }
          : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Permission update failed.');
    }
  }

  async function copyInviteCode() {
    if (!roomDetails?.room.inviteCode) return;

    try {
      await navigator.clipboard.writeText(roomDetails.room.inviteCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // Ignore clipboard failure.
    }
  }

  const isOwner = roomDetails?.room.ownerId === currentUser.id;
  const isViewer = roomDetails?.room.role === 'viewer';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Multiplayer AI Rooms
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Create shared rooms, invite teammates with a code, manage roles, and collaborate live with AI over WebSockets.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Sidebar: Create / Join / List */}
        <aside className="lg:col-span-4 space-y-4">
          <form
            onSubmit={handleCreateRoom}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] p-4 space-y-2.5"
          >
            <h2 className="font-display text-xs font-semibold text-slate-700 dark:text-slate-200">
              Create shared room
            </h2>

            <div className="flex gap-2">
              <input
                type="text"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Room name"
                className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />

              <button
                type="submit"
                disabled={!roomName.trim()}
                className="px-3 py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-xs font-medium inline-flex items-center gap-1 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create</span>
              </button>
            </div>
          </form>

          <form
            onSubmit={handleJoinRoom}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] p-4 space-y-2.5"
          >
            <h2 className="font-display text-xs font-semibold text-slate-700 dark:text-slate-200">
              Join by invite code
            </h2>

            <div className="flex gap-2">
              <input
                type="text"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                placeholder="e.g. A1B2C3D4"
                className="flex-1 min-w-0 font-mono uppercase rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />

              <button
                type="submit"
                disabled={!inviteInput.trim()}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/15 text-slate-800 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Join</span>
              </button>
            </div>
          </form>

          <div className="space-y-2">
            {rooms.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setActiveRoomId(r.id)}
                className={`w-full text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                  activeRoomId === r.id
                    ? 'border-indigo-500 bg-white dark:bg-[#131524]'
                    : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] hover:border-slate-300 dark:hover:border-white/20'
                }`}
              >
                <div className="font-display font-semibold text-sm text-slate-900 dark:text-white truncate">
                  {r.name}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                  Code {r.inviteCode} · {r.role}
                </div>
              </button>
            ))}
          </div>
        </aside>

        {/* Live Room Viewport */}
        <section className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] flex flex-col min-h-[520px]">
          {!activeRoomId || !roomDetails ? (
            <div className="flex-1 flex flex-col items-center justify-center py-20 text-center px-6">
              {isLoadingRoom ? (
                <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
              ) : (
                <>
                  <Users className="w-8 h-8 text-slate-400 mb-3" />
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    Select or create a room
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Share the room invite code so teammates can brainstorm with you and AI simultaneously.
                  </p>
                </>
              )}
            </div>
          ) : (
            <>
              <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display font-semibold text-base text-slate-900 dark:text-white truncate">
                    {roomDetails.room.name}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {wsConnected ? 'Live sync connected' : 'Reconnecting live sync…'} ·{' '}
                    <span className="tabular-nums">{presence.length || 1} online</span> ·{' '}
                    <span className="tabular-nums">{roomDetails.members.length} members</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void copyInviteCode()}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-mono text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedCode ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{roomDetails.room.inviteCode}</span>
                </button>
              </div>

              {/* Member Permissions Strip */}
              <div className="px-5 py-2.5 border-b border-slate-100 dark:border-white/5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
                <span className="font-medium text-slate-700 dark:text-slate-200">Members:</span>

                {roomDetails.members.map((mem) => (
                  <div key={mem.userId} className="inline-flex items-center gap-1.5">
                    <span>{mem.displayName}</span>

                    {isOwner && mem.userId !== roomDetails.room.ownerId ? (
                      <select
                        value={mem.role}
                        onChange={(e) =>
                          void handleRoleChange(mem.userId, e.target.value as 'editor' | 'viewer')
                        }
                        className="rounded border border-slate-200 dark:border-white/15 bg-transparent px-1 py-0.5 text-[11px]"
                      >
                        <option value="editor">editor</option>
                        <option value="viewer">viewer</option>
                      </select>
                    ) : (
                      <span className="text-slate-400">({mem.role})</span>
                    )}
                  </div>
                ))}
              </div>

              {/* Room Messages */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {roomDetails.messages.length === 0 ? (
                  <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-14">
                    No messages yet. Post a note for teammates or toggle AI response to collaborate together.
                  </p>
                ) : (
                  roomDetails.messages.map((m) => (
                    <div key={m.id} className="space-y-1">
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {m.senderName}
                        </span>
                        {m.senderType === 'assistant' && <span>AI</span>}
                      </div>

                      <div
                        className={`rounded-xl px-4 py-3 text-sm ${
                          m.senderType === 'assistant'
                            ? 'border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/40 dark:bg-indigo-950/20'
                            : 'border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0d0e16]'
                        }`}
                      >
                        <MarkdownView content={m.content} />
                      </div>
                    </div>
                  ))
                )}
                <div ref={bottomRef} />
              </div>

              {/* Composer */}
              <form
                onSubmit={handleSendMessage}
                className="p-4 border-t border-slate-200 dark:border-white/10 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setAskAi((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
                      askAi
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200'
                        : 'border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{askAi ? 'AI Reply On' : 'Team Only'}</span>
                  </button>

                  {askAi && (
                    <select
                      value={selectedModelId}
                      onChange={(e) => setSelectedModelId(e.target.value)}
                      className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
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
                  )}
                </div>

                <div className="flex gap-3">
                  <input
                    type="text"
                    disabled={isViewer}
                    value={messageInput}
                    onChange={(e) => setMessageInput(e.target.value)}
                    placeholder={
                      isViewer
                        ? 'You have view-only access in this room.'
                        : askAi
                          ? 'Share a message and ask the room AI to respond…'
                          : 'Send a message to room teammates…'
                    }
                    className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-50"
                  />

                  <button
                    type="submit"
                    disabled={isViewer || !messageInput.trim() || isSending}
                    className="h-10 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isSending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>Send</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
