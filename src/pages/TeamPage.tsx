import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { User } from 'firebase/auth';
import { ArrowUpRight, Code2, Edit3, GitBranch, Globe, Mail, RefreshCw, X } from 'lucide-react';
import {
  fetchGitHubUserProfile,
  fetchTeamMembers,
  saveTeamMember,
} from '../lib/platformStore';
import { isValidHttpUrl, type UserAccessLevel } from '../types/overview';
import { SEED_TEAM_MEMBERS, type TeamMemberProfile } from '../types/platform';
import { TiltCard } from '../components/TiltCard';
import { Button, Input, SafeImage, Skeleton, Textarea } from '../components/ui';
import type { RouteId } from '../types/navigation';
import type { OwnerPassSession } from '../components/AuthGmailModal';

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'NV';
}

export interface TeamPageProps {
  onNavigate: (route: RouteId) => void;
  user: User | null;
  accessLevel: UserAccessLevel;
  authToken?: string | null;
  ownerPassSession?: OwnerPassSession | null;
  onOpenAccount: () => void;
  onNotify: (tone: 'info' | 'success' | 'error', message: string) => void;
}

export function TeamPage({
  onNavigate,
  user,
  accessLevel,
  authToken = null,
  ownerPassSession = null,
  onOpenAccount,
  onNotify,
}: TeamPageProps) {
  const [members, setMembers] = useState<TeamMemberProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<TeamMemberProfile | null>(null);
  const [editing, setEditing] = useState<TeamMemberProfile | null>(null);
  const [skillsInput, setSkillsInput] = useState('');
  const [syncingGithub, setSyncingGithub] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchTeamMembers(false);
      setMembers(data.length > 0 ? data : SEED_TEAM_MEMBERS);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  useEffect(() => {
    if (!selected && !editing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelected(null);
        setEditing(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing, selected]);

  const canEditMember = (member: TeamMemberProfile): boolean => {
    if (authToken && ownerPassSession) {
      if (ownerPassSession.role === 'owner') return true;
      if (ownerPassSession.role === 'member') {
        const passEmail = ownerPassSession.email.trim().toLowerCase();
        return (
          member.role === 'member' &&
          Boolean(passEmail) &&
          member.linkedEmail.trim().toLowerCase() === passEmail
        );
      }
    }
    if (!user || !user.emailVerified) return false;
    if (accessLevel === 'owner') return true;
    if (accessLevel === 'member') {
      const userEmail = (user.email ?? '').trim().toLowerCase();
      return (
        member.role === 'member' &&
        Boolean(userEmail) &&
        member.linkedEmail.trim().toLowerCase() === userEmail
      );
    }
    return false;
  };

  const openEditor = (member: TeamMemberProfile) => {
    setSelected(null);
    setEditing({ ...member });
    setSkillsInput(member.skills.join(', '));
  };

  const handleSyncGithub = async () => {
    if (!editing) return;
    const handleOrUrl = editing.githubUrl || editing.username;
    if (!handleOrUrl.trim()) {
      onNotify('info', 'Enter a GitHub profile URL or username first.');
      return;
    }
    setSyncingGithub(true);
    try {
      const synced = await fetchGitHubUserProfile(handleOrUrl);
      if (!synced) {
        onNotify('error', 'Could not reach that GitHub profile. Verify the username or URL.');
        return;
      }
      setEditing((prev) =>
        prev
          ? {
              ...prev,
              username: synced.username || prev.username,
              name: synced.name || prev.name,
              bio: synced.bio || prev.bio,
              avatarUrl: synced.avatarUrl || prev.avatarUrl,
              githubUrl: synced.githubUrl || prev.githubUrl,
            }
          : null
      );
      if (synced.skills.length > 0) {
        setSkillsInput((prevSkills) => {
          const existing = prevSkills
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          const merged = Array.from(new Set([...existing, ...synced.skills])).slice(0, 12);
          return merged.join(', ');
        });
      }
      onNotify('success', `Synced public details from github.com/${synced.username}.`);
    } finally {
      setSyncingGithub(false);
    }
  };

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing || (!user && !authToken)) return;
    setSaving(true);
    try {
      const next: TeamMemberProfile = {
        ...editing,
        skills: skillsInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      await saveTeamMember(user, next, Boolean(editing.isSeed), authToken);
      setEditing(null);
      await loadMembers();
      onNotify('success', 'Team profile updated and synced.');
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not save profile changes. Check permissions or sign in again.';
      onNotify('error', msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-14 sm:py-20">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-8 border-b border-[var(--border-subtle)]">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-[var(--text-muted)] mb-2">
            NOVA Engineers · {members.length} Profiles
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--text-primary)]">
            Our Team
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-[var(--text-secondary)]">
            Meet the engineers behind NOVA. Profiles stay synced directly with the team workspace —
            signed-in members can edit their own card or sync directly from GitHub anytime.
          </p>
        </div>
        {!user && !ownerPassSession && (
          <Button variant="secondary" size="sm" onClick={onOpenAccount}>
            Sign in to edit your card
          </Button>
        )}
      </div>

      <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {loading
          ? [0, 1, 2].map((i) => (
              <div
                key={i}
                className="p-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] flex flex-col gap-4"
              >
                <Skeleton className="w-16 h-16 rounded-xl" />
                <Skeleton className="h-5 w-1/2" />
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-14 w-full" />
              </div>
            ))
          : members.map((member, index) => {
              const editable = canEditMember(member);
              return (
                <motion.div
                  key={member.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.24,
                    delay: Math.min(index * 0.05, 0.2),
                    ease: [0.16, 1, 0.3, 1],
                  }}
                >
                  <TiltCard className="h-full">
                    <div className="w-full h-full p-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--border-strong)] transition-colors flex flex-col gap-5 group">
                      <button
                        type="button"
                        onClick={() => setSelected(member)}
                        className="text-left flex-1 flex flex-col gap-5 cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-4">
                          {member.avatarUrl ? (
                            <SafeImage
                              src={member.avatarUrl}
                              alt={member.name}
                              className="w-14 h-14 rounded-xl object-cover border border-[var(--border-subtle)]"
                            />
                          ) : (
                            <div className="w-14 h-14 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] flex items-center justify-center font-display font-bold text-lg">
                              {getInitials(member.name)}
                            </div>
                          )}
                          <span className="text-xs font-medium text-[var(--text-muted)] capitalize">
                            {member.role}
                          </span>
                        </div>

                        <div className="flex-1">
                          <h2 className="font-display text-lg font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                            {member.name}
                          </h2>
                          {member.username && (
                            <p className="font-mono text-xs text-[var(--text-muted)] mt-0.5">
                              @{member.username}
                            </p>
                          )}
                          {member.title && (
                            <p className="text-xs font-medium text-[var(--text-secondary)] mt-2">
                              {member.title}
                            </p>
                          )}
                          <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)] line-clamp-3">
                            {member.bio || 'NOVA engineering team member.'}
                          </p>
                        </div>
                      </button>

                      <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
                        <p className="text-xs text-[var(--text-muted)] truncate">
                          {member.skills.join(' · ') || 'Engineering'}
                        </p>
                        <div className="flex items-center gap-2 shrink-0">
                          {editable && (
                            <button
                              type="button"
                              onClick={() => openEditor(member)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelected(member)}
                            aria-label={`Open ${member.name} profile`}
                            className="p-1 text-[var(--text-muted)] group-hover:text-[var(--accent)] cursor-pointer transition-colors"
                          >
                            <ArrowUpRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </TiltCard>
                </motion.div>
              );
            })}
      </div>

      <div className="mt-12">
        <Button variant="secondary" size="sm" onClick={() => onNavigate('projects')}>
          Explore Team Projects
        </Button>
      </div>

      {/* Expandable Member Modal */}
      <AnimatePresence>
        {selected && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={selected.name}
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
              onClick={() => setSelected(null)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-full max-w-lg rounded-xl bg-[var(--surface)] border border-[var(--border-subtle)] shadow-2xl p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  {selected.avatarUrl ? (
                    <SafeImage
                      src={selected.avatarUrl}
                      alt={selected.name}
                      className="w-16 h-16 rounded-xl object-cover border border-[var(--border-subtle)] shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] flex items-center justify-center font-display font-bold text-xl shrink-0">
                      {getInitials(selected.name)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h2 className="font-display text-xl font-bold text-[var(--text-primary)] truncate">
                      {selected.name}
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      {selected.title || selected.role}
                      {selected.username ? ` · @${selected.username}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Close profile"
                  className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="mt-5 text-sm leading-relaxed text-[var(--text-secondary)] whitespace-pre-line">
                {selected.bio || 'Engineering team member at NOVA.'}
              </p>

              {selected.skills.length > 0 && (
                <p className="mt-4 pt-4 border-t border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                  <strong className="text-[var(--text-primary)]">Focus:</strong>{' '}
                  {selected.skills.join(' · ')}
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  {selected.githubUrl && isValidHttpUrl(selected.githubUrl) && (
                    <a
                      href={selected.githubUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="h-9 px-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
                    >
                      <GitBranch className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>GitHub</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    </a>
                  )}
                  {selected.gitUrl && isValidHttpUrl(selected.gitUrl) && (
                    <a
                      href={selected.gitUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="h-9 px-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
                    >
                      <Code2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Git</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    </a>
                  )}
                  {selected.websiteUrl && isValidHttpUrl(selected.websiteUrl) && (
                    <a
                      href={selected.websiteUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="h-9 px-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
                    >
                      <Globe className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Website</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    </a>
                  )}
                  {selected.contactEmail && (
                    <a
                      href={`mailto:${selected.contactEmail}`}
                      className="h-9 px-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
                    >
                      <Mail className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                      <span>{selected.contactEmail}</span>
                    </a>
                  )}
                </div>

                {canEditMember(selected) && (
                  <Button
                    variant="secondary"
                    size="sm"
                    iconLeft={<Edit3 className="w-3.5 h-3.5" />}
                    onClick={() => openEditor(selected)}
                  >
                    Edit Profile
                  </Button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Inline Self-Edit & GitHub Sync Drawer */}
      <AnimatePresence>
        {editing && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-end p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`Edit ${editing.name}`}
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
              onClick={() => setEditing(null)}
            />
            <motion.form
              onSubmit={(e) => void handleSaveProfile(e)}
              initial={{ opacity: 0, x: 32 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-full max-w-md h-full sm:h-auto sm:max-h-[92vh] overflow-y-auto sm:rounded-xl bg-[var(--surface)] border-l sm:border border-[var(--border-subtle)] shadow-2xl p-6 flex flex-col gap-4"
            >
              <div className="flex items-start justify-between gap-4 pb-3 border-b border-[var(--border-subtle)]">
                <div>
                  <p className="text-xs font-medium text-[var(--accent)]">Inline Team Editor</p>
                  <h2 className="font-display text-lg font-bold text-[var(--text-primary)] mt-0.5">
                    Edit Profile
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  aria-label="Close editor"
                  className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] flex flex-col gap-2.5">
                <Input
                  label="GitHub URL or Username"
                  value={editing.githubUrl}
                  onChange={(e) => setEditing({ ...editing, githubUrl: e.target.value })}
                  placeholder="https://github.com/username"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={syncingGithub}
                  iconLeft={<RefreshCw className="w-3.5 h-3.5" />}
                  onClick={() => void handleSyncGithub()}
                >
                  Sync Bio, Avatar & Skills from GitHub
                </Button>
              </div>

              <Input
                label="Full name"
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                required
              />
              <Input
                label="Username"
                value={editing.username}
                onChange={(e) => setEditing({ ...editing, username: e.target.value })}
              />
              <Input
                label="Role / Title"
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              />
              <Input
                label="Git / Forge URL (GitLab, Codeberg, Gitea…)"
                type="url"
                value={editing.gitUrl ?? ''}
                onChange={(e) => setEditing({ ...editing, gitUrl: e.target.value })}
                placeholder="https://gitlab.com/username"
              />
              <Input
                label="Website / Portfolio URL"
                type="url"
                value={editing.websiteUrl ?? ''}
                onChange={(e) => setEditing({ ...editing, websiteUrl: e.target.value })}
                placeholder="https://yourdomain.dev"
              />
              <Input
                label="Public contact Gmail"
                type="email"
                value={editing.contactEmail}
                onChange={(e) => setEditing({ ...editing, contactEmail: e.target.value })}
              />
              <Input
                label="Skills (comma separated)"
                value={skillsInput}
                onChange={(e) => setSkillsInput(e.target.value)}
                placeholder="TypeScript, Robotics, PCB Design"
              />
              <Textarea
                label="Description / Bio"
                rows={4}
                maxLength={1200}
                value={editing.bio}
                onChange={(e) => setEditing({ ...editing, bio: e.target.value })}
                placeholder="Describe what you work on, research focus, and notable builds…"
              />

              <div className="pt-2 flex items-center justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" loading={saving}>
                  Save Changes
                </Button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
