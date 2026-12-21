import { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  CheckCheck,
  CornerUpLeft,
  Hash,
  MessageCircle,
  Pin,
  PinOff,
  Search,
  Send,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteChatMessage,
  getDmChannelId,
  isPresenceOnline,
  markMessagesRead,
  sendChatMessage,
  subscribeChatRoom,
  subscribeTeamPresence,
  toggleChatPin,
  toggleChatReaction,
  upsertPresence,
} from '../lib/platformStore';
import {
  CHAT_CHANNELS,
  QUICK_EMOJIS,
  REACTION_EMOJIS,
  type ChatMessage,
  type UserPresence,
} from '../types/platform';
import { Button, EmptyState, ErrorBanner, Skeleton } from './ui';

export interface TeamChatPanelProps {
  user: User | null;
  accessLevel: 'owner' | 'member';
  initialDmUser?: { uid: string; displayName: string; role: 'owner' | 'member' | 'visitor' } | null;
  unreadByRoom?: Record<string, number>;
  onClearInitialDm?: () => void;
  onOpenAccount: () => void;
  onNotify: (tone: 'info' | 'success' | 'error', message: string) => void;
}

function formatMessageTime(ms?: number): string {
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatLastSeen(ms?: number): string {
  if (!ms) return 'Offline';
  const diffMin = Math.round((Date.now() - ms) / 60_000);
  if (diffMin < 1) return 'Just active';
  if (diffMin < 60) return `Last seen ${diffMin}m ago`;
  return `Last seen ${new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export function TeamChatPanel({
  user,
  accessLevel,
  initialDmUser,
  unreadByRoom,
  onClearInitialDm,
  onOpenAccount,
  onNotify,
}: TeamChatPanelProps) {
  const [selectedRoom, setSelectedRoom] = useState<string>('general');
  const [activeDmPartner, setActiveDmPartner] = useState<{
    uid: string;
    displayName: string;
    role: string;
  } | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [presenceList, setPresenceList] = useState<UserPresence[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [reactionTargetId, setReactionTargetId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showPinnedOnly, setShowPinnedOnly] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<number | null>(null);
  const lastTypingSentRef = useRef<number>(0);

  // Jump directly into 1-on-1 DM when triggered from Users directory
  useEffect(() => {
    if (user && initialDmUser && initialDmUser.uid !== user.uid) {
      const dmRoom = getDmChannelId(user.uid, initialDmUser.uid);
      setActiveDmPartner({
        uid: initialDmUser.uid,
        displayName: initialDmUser.displayName,
        role: initialDmUser.role,
      });
      setSelectedRoom(dmRoom);
      setReplyTo(null);
      setShowPinnedOnly(false);
      onClearInitialDm?.();
    }
  }, [initialDmUser, onClearInitialDm, user]);

  // Subscribe to real-time team presence
  useEffect(() => {
    if (!user) {
      setPresenceList([]);
      return;
    }
    const unsub = subscribeTeamPresence((items) => {
      setPresenceList(items);
    });
    return () => unsub();
  }, [user]);

  // Subscribe to active channel or 1-on-1 DM room
  useEffect(() => {
    if (!user) {
      setLoading(false);
      setMessages([]);
      return;
    }
    setLoading(true);
    setError(null);
    const unsubscribe = subscribeChatRoom(
      selectedRoom,
      user.uid,
      (items) => {
        setMessages(items);
        setLoading(false);
      },
      () => {
        setError('Could not connect to live chat. Make sure you are signed in as a verified team member.');
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [selectedRoom, user]);

  // Mark incoming messages read cleanly
  useEffect(() => {
    if (!user || messages.length === 0) return;
    void markMessagesRead(messages, user.uid);
  }, [messages, user]);

  useEffect(() => {
    if (!searchQuery && !showPinnedOnly) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, selectedRoom, searchQuery, showPinnedOnly]);

  // Clear typing status when changing rooms or unmounting
  useEffect(() => {
    return () => {
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      if (user) {
        void upsertPresence(user, accessLevel, 'online', '');
      }
    };
  }, [selectedRoom, user, accessLevel]);

  const teammates = useMemo(() => {
    if (!user) return [];
    return presenceList
      .filter((p) => p.uid !== user.uid && (p.role === 'owner' || p.role === 'member'))
      .sort((a, b) => {
        const aOnline = isPresenceOnline(a);
        const bOnline = isPresenceOnline(b);
        if (aOnline !== bOnline) return aOnline ? -1 : 1;
        return a.displayName.localeCompare(b.displayName);
      });
  }, [presenceList, user]);

  const typingTeammates = useMemo(() => {
    if (!user) return [];
    const now = Date.now();
    return presenceList.filter(
      (p) =>
        p.uid !== user.uid &&
        p.typingIn === selectedRoom &&
        p.typingAtMs &&
        now - p.typingAtMs < 6000
    );
  }, [presenceList, selectedRoom, user]);

  const pinnedMessages = useMemo(() => messages.filter((m) => m.pinned), [messages]);

  const visibleMessages = useMemo(() => {
    let base = showPinnedOnly ? pinnedMessages : messages;
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      base = base.filter(
        (m) =>
          m.text.toLowerCase().includes(q) ||
          m.senderName.toLowerCase().includes(q)
      );
    }
    return base;
  }, [messages, pinnedMessages, searchQuery, showPinnedOnly]);

  const activeChannelMeta = CHAT_CHANNELS.find((c) => c.id === selectedRoom);
  const isDm = selectedRoom.startsWith('dm_');
  const dmPresence = activeDmPartner
    ? presenceList.find((p) => p.uid === activeDmPartner.uid)
    : undefined;
  const dmOnline = isPresenceOnline(dmPresence);

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (!user) return;
    const now = Date.now();
    if (val.trim() && now - lastTypingSentRef.current >= 1200) {
      lastTypingSentRef.current = now;
      void upsertPresence(user, accessLevel, 'online', selectedRoom);
    }
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      lastTypingSentRef.current = 0;
      void upsertPresence(user, accessLevel, 'online', '');
    }, 3200);
  };

  const handleSend = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) return;
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    try {
      const participants =
        isDm && activeDmPartner ? [user.uid, activeDmPartner.uid] : [];
      await sendChatMessage({
        user,
        accessLevel,
        channel: selectedRoom,
        participants,
        text,
        replyToId: replyTo?.id,
        replyToSnippet: replyTo ? `${replyTo.senderName}: ${replyTo.text.slice(0, 90)}` : '',
      });
      setDraft('');
      setReplyTo(null);
      setEmojiOpen(false);
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      lastTypingSentRef.current = 0;
      void upsertPresence(user, accessLevel, 'online', '');
    } catch {
      onNotify('error', 'Message could not be sent. Verify your Google Sign-In session.');
    } finally {
      setSending(false);
    }
  };

  const handleToggleReaction = async (msg: ChatMessage, emoji: string) => {
    if (!user) return;
    setReactionTargetId(null);
    try {
      await toggleChatReaction(msg, emoji, user.uid);
    } catch {
      onNotify('error', 'Could not update emoji reaction.');
    }
  };

  const handleTogglePin = async (msg: ChatMessage) => {
    try {
      await toggleChatPin(msg);
      onNotify('info', msg.pinned ? 'Unpinned message.' : 'Pinned note to top of conversation.');
    } catch {
      onNotify('error', 'Could not update pin state.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteChatMessage(id);
    } catch {
      onNotify('error', 'Could not delete that message.');
    }
  };

  if (!user) {
    return (
      <EmptyState
        icon={<MessageCircle className="w-8 h-8" />}
        title="Sign in for live team chat"
        description="WhatsApp-style real-time channels and 1-on-1 direct messages restricted strictly to verified NOVA Owners and Team Members (text and emoji only)."
        actionLabel="Sign in"
        onAction={onOpenAccount}
      />
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden min-h-[580px]">
      {/* Channels & 1-on-1 DMs Sidebar */}
      <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3 flex flex-col gap-4 max-h-[680px] overflow-y-auto">
        <div>
          <p className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Team Channels
          </p>
          <div className="flex flex-row lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            {CHAT_CHANNELS.map((ch) => {
              const active = selectedRoom === ch.id;
              const unread = !active ? (unreadByRoom?.[ch.id] ?? 0) : 0;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setSelectedRoom(ch.id);
                    setActiveDmPartner(null);
                    setReplyTo(null);
                    setShowPinnedOnly(false);
                  }}
                  className={`px-3 py-2 rounded-lg text-left text-xs font-medium inline-flex items-center justify-between gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Hash className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" aria-hidden="true" />
                    <span>{ch.label}</span>
                  </span>
                  {unread > 0 && (
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--accent)]">
                      {unread > 99 ? '99+' : unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Direct Messages ({teammates.length})
          </p>
          {teammates.length === 0 ? (
            <p className="px-2.5 text-[11px] text-[var(--text-muted)] leading-relaxed">
              Verified teammates appear here automatically once signed in.
            </p>
          ) : (
            <div className="flex flex-row lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
              {teammates.map((mate) => {
                const dmId = getDmChannelId(user.uid, mate.uid);
                const active = selectedRoom === dmId;
                const online = isPresenceOnline(mate);
                const unread = !active ? (unreadByRoom?.[dmId] ?? 0) : 0;
                return (
                  <button
                    key={mate.uid}
                    type="button"
                    onClick={() => {
                      setSelectedRoom(dmId);
                      setActiveDmPartner({
                        uid: mate.uid,
                        displayName: mate.displayName,
                        role: mate.role,
                      });
                      setReplyTo(null);
                      setShowPinnedOnly(false);
                    }}
                    className={`px-3 py-2 rounded-lg text-left text-xs font-medium inline-flex items-center justify-between gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          online ? 'bg-[var(--success)]' : 'bg-[var(--border-strong)]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{mate.displayName}</span>
                    </span>
                    <span className="inline-flex items-center gap-2 shrink-0">
                      {unread > 0 && (
                        <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--accent)]">
                          {unread > 99 ? '99+' : unread}
                        </span>
                      )}
                      <span className="text-[10px] capitalize text-[var(--text-muted)]">
                        {mate.role}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Conversation Column */}
      <div className="lg:col-span-9 flex flex-col min-h-[500px] max-h-[680px]">
        {/* Header with Online / Typing Status, Search & Pinned Notes */}
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {isDm ? (
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      dmOnline ? 'bg-[var(--success)]' : 'bg-[var(--border-strong)]'
                    }`}
                    aria-hidden="true"
                  />
                ) : (
                  <Hash className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
                )}
                <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                  {isDm ? activeDmPartner?.displayName || 'Direct Message' : activeChannelMeta?.label}
                </h3>
              </div>
              <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                {typingTeammates.length > 0 ? (
                  <span className="text-[var(--accent)] font-medium">
                    {typingTeammates.map((t) => t.displayName).join(', ')}{' '}
                    {typingTeammates.length === 1 ? 'is' : 'are'} typing…
                  </span>
                ) : isDm ? (
                  dmOnline ? 'Online · Text & emoji only' : `${formatLastSeen(dmPresence?.lastActiveAtMs)} · Text & emoji only`
                ) : (
                  activeChannelMeta?.topic
                )}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowPinnedOnly((prev) => !prev)}
                className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  showPinnedOnly
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
                title="View pinned notes"
              >
                <Pin className="w-3.5 h-3.5" />
                <span className="tabular-nums">{pinnedMessages.length}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSearchOpen((prev) => !prev);
                  if (searchOpen) setSearchQuery('');
                }}
                aria-label="Search messages"
                className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${
                  searchOpen
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Search className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {searchOpen && (
            <div className="flex items-center gap-2">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search messages or senders in this chat…"
                className="flex-1 h-9 px-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] px-2 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          )}

          {!showPinnedOnly && pinnedMessages.length > 0 && (
            <button
              type="button"
              onClick={() => setShowPinnedOnly(true)}
              className="px-3 py-2 rounded-lg bg-[var(--surface-elevated)] border border-[var(--border-subtle)] flex items-center justify-between gap-3 text-left hover:border-[var(--border-strong)] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] truncate">
                <Pin className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span className="truncate">
                  <strong className="text-[var(--text-primary)]">Pinned:</strong>{' '}
                  {pinnedMessages[pinnedMessages.length - 1].text}
                </span>
              </span>
              <span className="text-[11px] text-[var(--accent)] shrink-0">
                View {pinnedMessages.length}
              </span>
            </button>
          )}
        </div>

        {/* Message List */}
        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-3.5">
          {error && <ErrorBanner title="Chat notice" message={error} />}

          {loading ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-12 w-2/3" />
              <Skeleton className="h-12 w-1/2 self-end" />
              <Skeleton className="h-12 w-3/5" />
            </div>
          ) : visibleMessages.length === 0 ? (
            <div className="my-auto py-12 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {searchQuery
                  ? 'No messages match your search'
                  : showPinnedOnly
                  ? 'No pinned notes in this conversation'
                  : isDm
                  ? `Start a 1-on-1 chat with ${activeDmPartner?.displayName ?? 'teammate'}`
                  : `No messages in #${activeChannelMeta?.label} yet`}
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                {searchQuery || showPinnedOnly
                  ? 'Clear the filter above to see all messages.'
                  : 'Send a plain-text note or emoji below.'}
              </p>
            </div>
          ) : (
            visibleMessages.map((msg) => {
              const mine = msg.senderUid === user.uid;
              const canDelete = mine || accessLevel === 'owner';
              const readByOthers = (msg.readBy ?? []).some((uid) => uid !== msg.senderUid);
              const reactionEntries = Object.entries(msg.reactions ?? {}).filter(
                ([, users]) => users.length > 0
              );

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col max-w-[84%] sm:max-w-[72%] group ${
                    mine ? 'self-end items-end' : 'self-start items-start'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1 px-1 text-[11px] text-[var(--text-muted)]">
                    <span className="font-medium text-[var(--text-secondary)]">
                      {mine ? 'You' : msg.senderName}
                    </span>
                    <span className="capitalize">· {msg.senderRole}</span>
                    {msg.pinned && (
                      <span className="inline-flex items-center gap-0.5 text-[var(--accent)]">
                        · <Pin className="w-2.5 h-2.5" /> Pinned
                      </span>
                    )}
                    {msg.createdAtMs ? (
                      <span className="tabular-nums">· {formatMessageTime(msg.createdAtMs)}</span>
                    ) : null}
                  </div>

                  <div
                    className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-line border ${
                      mine
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] rounded-br-sm'
                        : 'bg-[var(--surface-elevated)] text-[var(--text-primary)] border-[var(--border-subtle)] rounded-bl-sm'
                    }`}
                  >
                    {msg.replyToSnippet && (
                      <div
                        className={`mb-1.5 pb-1.5 text-[11px] border-b truncate max-w-[260px] ${
                          mine
                            ? 'border-white/25 text-white/85'
                            : 'border-[var(--border-strong)] text-[var(--text-muted)]'
                        }`}
                      >
                        {msg.replyToSnippet}
                      </div>
                    )}
                    <div className="flex items-end gap-2">
                      <span>{msg.text}</span>
                      {mine && (
                        <span
                          className="inline-flex items-center shrink-0 translate-y-0.5 opacity-90"
                          title={readByOthers ? 'Read' : 'Sent'}
                          aria-label={readByOthers ? 'Read' : 'Sent'}
                        >
                          {readByOthers ? (
                            <CheckCheck className="w-3.5 h-3.5" />
                          ) : (
                            <Check className="w-3.5 h-3.5 opacity-75" />
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Emoji Reactions Bar */}
                  {reactionEntries.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 mt-1 px-1">
                      {reactionEntries.map(([emoji, users]) => {
                        const reacted = users.includes(user.uid);
                        return (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => void handleToggleReaction(msg, emoji)}
                            className={`px-2 py-0.5 rounded-full text-xs border inline-flex items-center gap-1 transition-colors cursor-pointer ${
                              reacted
                                ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                                : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            <span>{emoji}</span>
                            <span className="text-[11px] tabular-nums">{users.length}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Quick Hover / Focus Actions */}
                  <div className="flex flex-wrap items-center gap-2.5 mt-1 px-1 opacity-85 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() =>
                        setReactionTargetId((prev) => (prev === msg.id ? null : msg.id))
                      }
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer"
                    >
                      <Smile className="w-3 h-3" />
                      <span>React</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplyTo(msg)}
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer"
                    >
                      <CornerUpLeft className="w-3 h-3" />
                      <span>Reply</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleTogglePin(msg)}
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer"
                    >
                      {msg.pinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                      <span>{msg.pinned ? 'Unpin' : 'Pin'}</span>
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(msg.id)}
                        className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>

                  {reactionTargetId === msg.id && (
                    <div className="mt-1.5 px-2 py-1 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] shadow-lg flex items-center gap-1">
                      {REACTION_EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => void handleToggleReaction(msg, emoji)}
                          className="w-7 h-7 rounded-md hover:bg-[var(--surface-elevated)] text-sm flex items-center justify-center cursor-pointer transition-transform active:scale-90"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        {/* Composer */}
        <div className="border-t border-[var(--border-subtle)] p-3 sm:p-4 bg-[var(--surface)] relative">
          {replyTo && (
            <div className="mb-2.5 px-3 py-2 rounded-lg bg-[var(--surface-elevated)] border border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs">
              <span className="truncate text-[var(--text-secondary)]">
                Replying to <strong className="text-[var(--text-primary)]">{replyTo.senderName}</strong>:{' '}
                {replyTo.text}
              </span>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                aria-label="Cancel reply"
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {emojiOpen && (
            <div className="mb-2.5 p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] grid grid-cols-8 sm:grid-cols-12 gap-1">
              {QUICK_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleDraftChange(`${draft}${emoji}`)}
                  className="h-8 rounded-lg hover:bg-[var(--surface)] text-base flex items-center justify-center cursor-pointer transition-transform active:scale-90"
                  aria-label={`Insert ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={(e) => void handleSend(e)} className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEmojiOpen((prev) => !prev)}
              aria-label="Toggle emoji picker"
              className={`h-10 w-10 rounded-lg border inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                emojiOpen
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Smile className="w-4 h-4" />
            </button>
            <input
              type="text"
              value={draft}
              maxLength={2000}
              onChange={(e) => handleDraftChange(e.target.value)}
              onBlur={() => {
                if (user) void upsertPresence(user, accessLevel, 'online', '');
              }}
              placeholder={
                isDm
                  ? `Message ${activeDmPartner?.displayName ?? 'teammate'} (text or emoji)…`
                  : `Message #${activeChannelMeta?.label} (text or emoji)…`
              }
              className="flex-1 h-10 px-3.5 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
            />
            <Button
              type="submit"
              size="md"
              loading={sending}
              disabled={!draft.trim()}
              iconLeft={<Send className="w-4 h-4" />}
            >
              Send
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
