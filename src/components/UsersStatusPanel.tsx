import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Crown,
  MessageCircle,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserCheck,
  UserMinus,
} from 'lucide-react';
import {
  fetchAllUsersDirectory,
  isPresenceOnline,
  subscribeTeamPresence,
  updateUserRole,
} from '../lib/platformStore';
import { safeFetchJson } from '../lib/apiClient';
import type { TeamUserRecord, UserPresence } from '../types/platform';
import { Button, ConfirmDialog, EmptyState, Skeleton } from './ui';

export interface UsersStatusPanelProps {
  user: User | null;
  isOwner: boolean;
  ownerPassToken: string | null;
  currentUserEmail?: string | null;
  onStartDirectChat: (target: {
    uid: string;
    displayName: string;
    role: 'owner' | 'member' | 'visitor';
  }) => void;
  onOpenAccount: () => void;
  onNotify: (tone: 'info' | 'success' | 'error', message: string) => void;
}

type RoleFilter = 'all' | 'owner' | 'member' | 'visitor';

function formatRelativeTime(ms: number): string {
  if (!ms) return 'No recent activity';
  const diffSec = Math.round((Date.now() - ms) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ms).toLocaleDateString();
}

export function UsersStatusPanel({
  user,
  isOwner,
  ownerPassToken,
  currentUserEmail = null,
  onStartDirectChat,
  onOpenAccount,
  onNotify,
}: UsersStatusPanelProps) {
  const [users, setUsers] = useState<TeamUserRecord[]>([]);
  const [presenceMap, setPresenceMap] = useState<Map<string, UserPresence>>(new Map());
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [pendingRoleChange, setPendingRoleChange] = useState<{
    record: TeamUserRecord;
    nextRole: 'owner' | 'member' | 'visitor';
  } | null>(null);
  const [updatingRole, setUpdatingRole] = useState(false);
  const [pendingDeleteUser, setPendingDeleteUser] = useState<TeamUserRecord | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);
  const [maxUsers, setMaxUsers] = useState<number>(10);
  const [serverUserCount, setServerUserCount] = useState<number | null>(null);

  const loadDirectory = useCallback(async () => {
    if (!user && !(isOwner && ownerPassToken)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const firestoreUsers = user ? await fetchAllUsersDirectory().catch(() => []) : [];
      let serverUsers: TeamUserRecord[] = [];
      if (isOwner && ownerPassToken) {
        const result = await safeFetchJson<{
          maxUsers?: number;
          userCount?: number;
          users?: Array<{
            uid: string;
            email: string;
            username: string;
            role: 'owner' | 'member' | 'user';
            isPrimaryOwner?: boolean;
            createdAt?: string;
          }>;
        }>('/api/auth/users', {}, ownerPassToken);
        if (result.ok && result.data) {
          if (typeof result.data.maxUsers === 'number') setMaxUsers(result.data.maxUsers);
          if (typeof result.data.userCount === 'number') {
            setServerUserCount(result.data.userCount);
          }
          serverUsers = (result.data.users ?? []).map((u) => ({
            uid: u.uid,
            email: u.email,
            displayName: u.username || u.email,
            role: u.role === 'owner' ? 'owner' : u.role === 'member' ? 'member' : 'visitor',
            isPrimaryOwner: Boolean(u.isPrimaryOwner),
            online: false,
            loginCount: 1,
            lastMethod: 'passcode',
            lastActiveAtMs: u.createdAt ? Date.parse(u.createdAt) || Date.now() : Date.now(),
          }));
        }
      }

      const byEmail = new Map<string, TeamUserRecord>();
      for (const su of serverUsers) {
        byEmail.set(su.email.toLowerCase() || su.uid, su);
      }
      for (const fu of firestoreUsers) {
        const key = (fu.email || fu.uid).toLowerCase();
        const existing = byEmail.get(key);
        byEmail.set(key, {
          ...fu,
          isPrimaryOwner: Boolean(existing?.isPrimaryOwner || fu.isPrimaryOwner),
        });
      }
      setUsers(Array.from(byEmail.values()));
    } finally {
      setLoading(false);
    }
  }, [isOwner, ownerPassToken, user]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeTeamPresence((items) => {
      const next = new Map<string, UserPresence>();
      for (const item of items) next.set(item.uid, item);
      setPresenceMap(next);
    });
    return () => unsub();
  }, [user]);

  const mergedUsers = useMemo(() => {
    const now = Date.now();
    return users
      .map((u) => {
        const live = presenceMap.get(u.uid);
        const online = live ? isPresenceOnline(live, now) : u.online;
        const lastActiveAtMs = Math.max(u.lastActiveAtMs, live?.lastActiveAtMs ?? 0);
        return { ...u, online, lastActiveAtMs };
      })
      .sort((a, b) => {
        if (a.online !== b.online) return a.online ? -1 : 1;
        const order = { owner: 0, member: 1, visitor: 2 } as const;
        if (order[a.role] !== order[b.role]) return order[a.role] - order[b.role];
        return b.lastActiveAtMs - a.lastActiveAtMs;
      });
  }, [presenceMap, users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedUsers.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.includes(q)
      );
    });
  }, [mergedUsers, roleFilter, search]);

  const summary = useMemo(() => {
    return {
      total: mergedUsers.length,
      online: mergedUsers.filter((u) => u.online).length,
      owners: mergedUsers.filter((u) => u.role === 'owner').length,
      members: mergedUsers.filter((u) => u.role === 'member').length,
    };
  }, [mergedUsers]);

  const handleConfirmRoleChange = async () => {
    if (!pendingRoleChange || (!user && !ownerPassToken)) return;
    const { record, nextRole } = pendingRoleChange;
    setUpdatingRole(true);
    try {
      if (user) {
        await updateUserRole({
          actor: user,
          targetUid: record.uid,
          displayName: record.displayName,
          email: record.email,
          newRole: nextRole,
        });
      }

      if (ownerPassToken && record.email) {
        const result = await safeFetchJson(
          '/api/auth/users/role',
          {
            method: 'PUT',
            body: JSON.stringify({
              email: record.email,
              role: nextRole === 'visitor' ? 'user' : nextRole,
            }),
          },
          ownerPassToken
        );
        if (!result.ok) {
          throw new Error(result.error || 'Could not update user role on server.');
        }
      }

      setPendingRoleChange(null);
      await loadDirectory();
      onNotify('success', `${record.displayName} is now ${nextRole}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not update user role.');
    } finally {
      setUpdatingRole(false);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!pendingDeleteUser || !ownerPassToken || !pendingDeleteUser.email) return;
    setDeletingUser(true);
    try {
      const result = await safeFetchJson<{ userCount?: number }>(
        `/api/auth/users/${encodeURIComponent(pendingDeleteUser.email)}`,
        { method: 'DELETE' },
        ownerPassToken
      );
      if (!result.ok) {
        throw new Error(result.error || 'Could not remove user account.');
      }
      const removedName = pendingDeleteUser.displayName;
      setPendingDeleteUser(null);
      await loadDirectory();
      onNotify('success', `Removed ${removedName}. A login slot is now available.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not remove user account.');
    } finally {
      setDeletingUser(false);
    }
  };

  if (!user && !(isOwner && ownerPassToken)) {
    return (
      <EmptyState
        icon={<Shield className="w-8 h-8" />}
        title="Sign in to view All Users & Status"
        description="Sign in with an Owner or Member account to monitor registered accounts and manage permissions."
        actionLabel="Sign in"
        onAction={onOpenAccount}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            All Users & Live Status
          </h2>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            {isOwner
              ? 'Monitor live online status across verified accounts and promote teammates to Member or Owner.'
              : 'View verified NOVA accounts, real-time online status, and jump straight into 1-on-1 chat.'}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          iconLeft={<RefreshCw className="w-3.5 h-3.5" />}
          loading={loading}
          onClick={() => void loadDirectory()}
        >
          Refresh
        </Button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          {
            label: 'User Slots',
            value: `${serverUserCount ?? summary.total} / ${maxUsers}`,
          },
          { label: 'Online Now', value: summary.online },
          { label: 'Owners', value: summary.owners },
          { label: 'Team Members', value: summary.members },
        ].map((item) => (
          <div
            key={item.label}
            className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]"
          >
            <p className="text-xs text-[var(--text-muted)]">{item.label}</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Search + Role Filter */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by name, Gmail, or role…"
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-[var(--surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--surface-elevated)] w-fit">
          {(['all', 'owner', 'member', 'visitor'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setRoleFilter(key)}
              className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                roleFilter === key
                  ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {key}
            </button>
          ))}
        </div>
      </div>

      {/* User Directory List */}
      {loading && mergedUsers.length === 0 ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : filteredUsers.length === 0 ? (
        <EmptyState
          icon={<UserCheck className="w-7 h-7" />}
          title="No matching users"
          description="Try clearing your search or switching the role filter."
        />
      ) : (
        <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden">
          {filteredUsers.map((record) => {
            const normalizedSelfEmail = (currentUserEmail || user?.email || '').trim().toLowerCase();
            const isSelf = Boolean(
              (user?.uid && record.uid === user.uid) ||
                (normalizedSelfEmail && record.email.trim().toLowerCase() === normalizedSelfEmail)
            );
            const canDirectMessage = !isSelf && (record.role === 'owner' || record.role === 'member');
            return (
              <div
                key={record.uid}
                className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        record.online ? 'bg-[var(--success)]' : 'bg-[var(--text-muted)]/40'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="font-semibold text-[var(--text-primary)] truncate">
                      {record.displayName}
                    </span>
                    {isSelf && <span className="text-xs text-[var(--text-muted)]">(You)</span>}
                    <span className="text-xs font-medium capitalize text-[var(--accent)]">
                      · {record.isPrimaryOwner ? 'Primary Owner' : record.role}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)] truncate">
                    <span>{record.online ? 'Online' : 'Offline'}</span>
                    <span> · Active {formatRelativeTime(record.lastActiveAtMs)}</span>
                    {record.email && <span> · {record.email}</span>}
                    {record.loginCount > 0 && (
                      <span className="tabular-nums"> · {record.loginCount} sign-ins</span>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {canDirectMessage && (
                    <Button
                      variant="secondary"
                      size="sm"
                      iconLeft={<MessageCircle className="w-3.5 h-3.5" />}
                      onClick={() =>
                        onStartDirectChat({
                          uid: record.uid,
                          displayName: record.displayName,
                          role: record.role,
                        })
                      }
                    >
                      Message
                    </Button>
                  )}

                  {isOwner && !record.isPrimaryOwner && (
                    <>
                      {record.role !== 'member' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          iconLeft={<UserCheck className="w-3.5 h-3.5" />}
                          onClick={() => setPendingRoleChange({ record, nextRole: 'member' })}
                        >
                          Make Member
                        </Button>
                      )}
                      {record.role !== 'owner' && (
                        <Button
                          variant="primary"
                          size="sm"
                          iconLeft={<Crown className="w-3.5 h-3.5" />}
                          onClick={() => setPendingRoleChange({ record, nextRole: 'owner' })}
                        >
                          Make Owner
                        </Button>
                      )}
                      {record.role !== 'visitor' && !isSelf && (
                        <Button
                          variant="ghost"
                          size="sm"
                          iconLeft={<UserMinus className="w-3.5 h-3.5" />}
                          onClick={() => setPendingRoleChange({ record, nextRole: 'visitor' })}
                        >
                          Set Visitor
                        </Button>
                      )}
                      {!isSelf && ownerPassToken && record.email && (
                        <Button
                          variant="danger"
                          size="sm"
                          iconLeft={<Trash2 className="w-3.5 h-3.5" />}
                          onClick={() => setPendingDeleteUser(record)}
                        >
                          Remove
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingRoleChange)}
        title={`Change role to ${pendingRoleChange?.nextRole ?? ''}?`}
        description={
          pendingRoleChange?.nextRole === 'owner'
            ? `Promote "${pendingRoleChange.record.displayName}" (${pendingRoleChange.record.email || 'user'}) to NOVA Owner? Owners can edit all content, manage roles, and customize workspace access.`
            : pendingRoleChange?.nextRole === 'member'
            ? `Grant "${pendingRoleChange.record.displayName}" NOVA Team Member access (edit Overview, Projects, Team chat, and Feedback)?`
            : `Set "${pendingRoleChange?.record.displayName ?? 'user'}" back to public Visitor access?`
        }
        confirmLabel={`Confirm ${pendingRoleChange?.nextRole ?? ''}`}
        variant={pendingRoleChange?.nextRole === 'visitor' ? 'danger' : 'primary'}
        loading={updatingRole}
        onConfirm={() => void handleConfirmRoleChange()}
        onCancel={() => setPendingRoleChange(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteUser)}
        title="Remove user account?"
        description={`Remove "${pendingDeleteUser?.displayName ?? 'user'}" (${pendingDeleteUser?.email ?? ''}) from the login database? They will be signed out immediately and 1 of the ${maxUsers} user slots will open up.`}
        confirmLabel="Remove Account"
        variant="danger"
        loading={deletingUser}
        onConfirm={() => void handleConfirmDeleteUser()}
        onCancel={() => setPendingDeleteUser(null)}
      />
    </div>
  );
}
