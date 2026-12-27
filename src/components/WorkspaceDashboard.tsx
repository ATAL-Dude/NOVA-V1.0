import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import type { User } from 'firebase/auth';
import {
  Activity,
  BarChart3,
  Check,
  FileCode2,
  FolderGit2,
  Inbox,
  LayoutDashboard,
  MessageCircle,
  Newspaper,
  Palette,
  Plus,
  Send,
  Settings,
  Shield,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { ACCENT_PRESETS, applyAccentPreset } from '../lib/accentTheme';
import { sendGmailMessage } from '../lib/gmail';
import { uploadOverviewImage } from '../lib/overviewStore';
import {
  deleteProject,
  deleteRelease,
  deleteTeamMember,
  fetchAnalyticsSnapshot,
  fetchFeedbackInbox,
  fetchProjects,
  fetchReleases,
  fetchServerAuditLog,
  fetchTeamMembers,
  saveProject,
  saveRelease,
  saveSiteSettings,
  saveTeamMember,
  subscribeUnreadWorkspaceCounts,
  updateFeedbackStatus,
  type AnalyticsSnapshot,
} from '../lib/platformStore';
import {
  GENERATED_SHOWCASE_IMAGES,
  SEED_PROJECTS,
  SEED_RELEASES,
  SEED_TEAM_MEMBERS,
  type AuditLogEntry,
  type FeedbackItem,
  type FeedbackStatus,
  type ProjectCategory,
  type ProjectCodeFile,
  type ProjectItem,
  type ProjectStatus,
  type ReleaseCategory,
  type ReleaseEntry,
  type SiteSettings,
  type TeamMemberProfile,
} from '../types/platform';
import type { OwnerPassSession } from './AuthGmailModal';
import { AnalyticsPanel } from './AnalyticsPanel';
import { OwnerAccessCard } from './OwnerAccessCard';
import { TeamChatPanel } from './TeamChatPanel';
import { UsersStatusPanel } from './UsersStatusPanel';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Input,
  SafeImage,
  StatusLabel,
  Textarea,
} from './ui';
import type { RouteId } from '../types/navigation';
import type { UserAccessLevel } from '../types/overview';

export type WorkspaceTab =
  | 'overview'
  | 'users'
  | 'team'
  | 'projects'
  | 'releases'
  | 'inbox'
  | 'chat'
  | 'analytics'
  | 'audit'
  | 'settings';

export interface WorkspaceDashboardProps {
  user: User | null;
  accessToken: string | null;
  accessLevel: UserAccessLevel;
  ownerPassSession: OwnerPassSession | null;
  ownerPassToken: string | null;
  onOwnerPassTokenUpdated: (token: string, session: OwnerPassSession) => void;
  onSessionExpired?: () => void;
  siteSettings: SiteSettings;
  onSiteSettingsSaved: (next: SiteSettings) => void;
  initialTab?: WorkspaceTab;
  onTabChange?: (tab: WorkspaceTab) => void;
  onNavigate: (route: RouteId) => void;
  onOpenAccount: () => void;
  onNotify: (tone: 'info' | 'success' | 'error', message: string) => void;
}

const FEEDBACK_STATUSES: FeedbackStatus[] = ['New', 'Reviewing', 'Planned', 'Fixed', 'Rejected'];
const PROJECT_CATEGORIES: ProjectCategory[] = ['Hardware', 'Software', 'Robotics', 'Research'];
const PROJECT_STATUSES: ProjectStatus[] = ['Live', 'Prototype', 'In Progress', 'Draft'];
const RELEASE_CATEGORIES: ReleaseCategory[] = ['Release', 'Hardware', 'Firmware', 'Fix', 'Announcement'];
const CODE_LANGUAGES = ['typescript', 'python', 'cpp', 'rust', 'javascript', 'bash'];
const PRESET_COVERS = [
  { label: 'Actuator', url: GENERATED_SHOWCASE_IMAGES.actuator },
  { label: 'PCB Board', url: GENERATED_SHOWCASE_IMAGES.pcb },
  { label: 'LiDAR', url: GENERATED_SHOWCASE_IMAGES.lidar },
  { label: 'Workbench', url: GENERATED_SHOWCASE_IMAGES.workbench },
];

function extFromLang(lang: string): string {
  switch (lang) {
    case 'python':
      return 'py';
    case 'cpp':
      return 'hpp';
    case 'rust':
      return 'rs';
    case 'javascript':
      return 'js';
    case 'bash':
      return 'sh';
    default:
      return 'ts';
  }
}

export function WorkspaceDashboard({
  user,
  accessToken,
  accessLevel,
  ownerPassSession,
  ownerPassToken,
  onOwnerPassTokenUpdated,
  onSessionExpired,
  siteSettings,
  onSiteSettingsSaved,
  initialTab = 'overview',
  onTabChange,
  onNavigate,
  onOpenAccount,
  onNotify,
}: WorkspaceDashboardProps) {
  const isOwner = accessLevel === 'owner' || ownerPassSession?.role === 'owner';
  const effectiveRole: 'owner' | 'member' = isOwner ? 'owner' : 'member';
  const isStaff =
    accessLevel === 'owner' ||
    accessLevel === 'member' ||
    ownerPassSession?.role === 'owner' ||
    ownerPassSession?.role === 'member';

  const [tab, setTab] = useState<WorkspaceTab>(initialTab);
  const [dmTarget, setDmTarget] = useState<{
    uid: string;
    displayName: string;
    role: 'owner' | 'member' | 'visitor';
  } | null>(null);
  const [serverHealthy, setServerHealthy] = useState(true);
  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [members, setMembers] = useState<TeamMemberProfile[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [releases, setReleases] = useState<ReleaseEntry[]>([]);
  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [serverAudit, setServerAudit] = useState<AuditLogEntry[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  // Live unread chat counts
  const [unreadChat, setUnreadChat] = useState(0);
  const [unreadByRoom, setUnreadByRoom] = useState<Record<string, number>>({});

  // Team editor state
  const [editingMember, setEditingMember] = useState<TeamMemberProfile | null>(null);
  const [skillsInput, setSkillsInput] = useState('');
  const [deleteMemberTarget, setDeleteMemberTarget] = useState<TeamMemberProfile | null>(null);
  const [savingMember, setSavingMember] = useState(false);

  // Project editor state
  const [editingProject, setEditingProject] = useState<ProjectItem | null>(null);
  const [activeCodeFileIdx, setActiveCodeFileIdx] = useState(0);
  const [techInput, setTechInput] = useState('');
  const [deleteProjectTarget, setDeleteProjectTarget] = useState<ProjectItem | null>(null);
  const [savingProject, setSavingProject] = useState(false);

  // Release editor state
  const [editingRelease, setEditingRelease] = useState<ReleaseEntry | null>(null);
  const [deleteReleaseTarget, setDeleteReleaseTarget] = useState<ReleaseEntry | null>(null);
  const [savingRelease, setSavingRelease] = useState(false);

  // Feedback / Gmail reply state
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [gmailConfirm, setGmailConfirm] = useState<{ item: FeedbackItem; body: string } | null>(null);
  const [sendingGmail, setSendingGmail] = useState(false);

  // Site settings state
  const [settingsDraft, setSettingsDraft] = useState<SiteSettings>(siteSettings);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setSettingsDraft(siteSettings);
  }, [siteSettings]);

  const switchTab = (next: WorkspaceTab) => {
    setTab(next);
    onTabChange?.(next);
  };

  const loadAll = useCallback(async () => {
    setLoadingData(true);
    try {
      const [healthRes, memData, projData, relData, snapData, auditData] = await Promise.all([
        fetch('/api/health').then((r) => r.ok).catch(() => false),
        fetchTeamMembers(true, ownerPassToken),
        fetchProjects(true, ownerPassToken),
        fetchReleases(true, ownerPassToken),
        fetchAnalyticsSnapshot(),
        fetchServerAuditLog(ownerPassToken),
      ]);
      setServerHealthy(healthRes);
      setMembers(memData.length > 0 ? memData : SEED_TEAM_MEMBERS);
      setProjects(projData.length > 0 ? projData : SEED_PROJECTS);
      setReleases(relData.length > 0 ? relData : SEED_RELEASES);
      setSnapshot(snapData);
      setServerAudit(auditData);
      if (user) {
        const fbData = await fetchFeedbackInbox().catch(() => []);
        setFeedback(fbData);
      }
    } finally {
      setLoadingData(false);
    }
  }, [ownerPassToken, user]);

  useEffect(() => {
    if (isStaff) {
      void loadAll();
    }
  }, [isStaff, loadAll]);

  useEffect(() => {
    if (!user || !isStaff) {
      setUnreadChat(0);
      setUnreadByRoom({});
      return;
    }
    const unsub = subscribeUnreadWorkspaceCounts(user.uid, (counts) => {
      setUnreadChat(counts.unreadChat);
      setUnreadByRoom(counts.unreadByRoom);
    });
    return () => unsub();
  }, [isStaff, user]);

  if (!isStaff) {
    return (
      <div className="max-w-2xl mx-auto px-5 py-24">
        <EmptyState
          icon={<LayoutDashboard className="w-8 h-8" />}
          title="Team workspace access required"
          description="Sign in with an authorized Owner or Member Gmail and password to open the dashboard."
          actionLabel="Sign in"
          onAction={onOpenAccount}
        />
      </div>
    );
  }

  const ownerCount = members.filter((m) => m.role === 'owner').length;

  const requireStaffForWrite = (): boolean => {
    if (!ownerPassToken && !user) {
      onNotify('info', 'Please sign in with an Owner or Member account to save changes.');
      onOpenAccount();
      return false;
    }
    if (!isStaff) {
      onNotify('error', 'Owner or Team Member access is required to save changes.');
      return false;
    }
    return true;
  };

  const requireGoogleForWrite = (): boolean => {
    if (!user) {
      onNotify('info', 'Feedback inbox actions require a Firebase staff session.');
      onOpenAccount();
      return false;
    }
    return true;
  };

  // --- Team handlers ---
  const openNewMember = () => {
    setEditingMember({
      id: '',
      name: '',
      username: '',
      title: 'Engineer',
      bio: '',
      skills: [],
      githubUrl: 'https://github.com',
      gitUrl: '',
      websiteUrl: '',
      contactEmail: '',
      avatarUrl: '',
      role: 'member',
      linkedEmail: '',
      visible: true,
      order: members.length,
    });
    setSkillsInput('TypeScript, Hardware');
  };

  const openEditMember = (member: TeamMemberProfile) => {
    setEditingMember({ ...member });
    setSkillsInput(member.skills.join(', '));
  };

  const handleSaveMember = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingMember || !requireStaffForWrite()) return;
    setSavingMember(true);
    try {
      const next: TeamMemberProfile = {
        ...editingMember,
        skills: skillsInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      // Prevent members from escalating or demoting owner records
      if (!isOwner && editingMember.role === 'owner') {
        next.role = 'owner';
      }
      if (editingMember.role === 'owner' && next.role !== 'owner' && ownerCount <= 1) {
        onNotify('error', 'At least one Owner account must remain active.');
        setSavingMember(false);
        return;
      }
      await saveTeamMember(user, next, !editingMember.id, ownerPassToken);
      setEditingMember(null);
      await loadAll();
      onNotify('success', 'Team profile saved and synced to the public Team page.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Could not save team member. Verify your permissions.'
      );
    } finally {
      setSavingMember(false);
    }
  };

  const handleConfirmDeleteMember = async () => {
    if (!deleteMemberTarget || !requireStaffForWrite()) return;
    if (deleteMemberTarget.role === 'owner') {
      onNotify('error', 'Owner profiles cannot be deleted.');
      setDeleteMemberTarget(null);
      return;
    }
    try {
      await deleteTeamMember(user, deleteMemberTarget, ownerPassToken);
      setDeleteMemberTarget(null);
      await loadAll();
      onNotify('info', 'Team member removed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete team member.');
    }
  };

  // --- Project handlers ---
  const openNewProject = () => {
    setEditingProject({
      id: '',
      name: '',
      summary: '',
      description: '',
      category: 'Hardware',
      status: 'Prototype',
      technologies: ['TypeScript'],
      coverImage: '',
      githubUrl: '',
      demoUrl: '',
      docsUrl: '',
      codeSnippet: '',
      codeLanguage: 'typescript',
      codeFiles: [{ name: 'main.ts', language: 'typescript', code: '' }],
      published: true,
    });
    setActiveCodeFileIdx(0);
    setTechInput('TypeScript, Python');
  };

  const openEditProject = (project: ProjectItem) => {
    const existingFiles: ProjectCodeFile[] =
      project.codeFiles && project.codeFiles.length > 0
        ? project.codeFiles.map((f) => ({ ...f }))
        : [
            {
              name: `main.${extFromLang(project.codeLanguage || 'typescript')}`,
              language: project.codeLanguage || 'typescript',
              code: project.codeSnippet || '',
            },
          ];
    setEditingProject({ ...project, codeFiles: existingFiles });
    setActiveCodeFileIdx(0);
    setTechInput(project.technologies.join(', '));
  };

  const updateProjectCodeFile = (idx: number, patch: Partial<ProjectCodeFile>) => {
    setEditingProject((prev) => {
      if (!prev) return null;
      const files = [...(prev.codeFiles ?? [])];
      if (!files[idx]) return prev;
      files[idx] = { ...files[idx], ...patch };
      return {
        ...prev,
        codeFiles: files,
        codeSnippet: files[0]?.code ?? prev.codeSnippet,
        codeLanguage: files[0]?.language ?? prev.codeLanguage,
      };
    });
  };

  const addProjectCodeFile = () => {
    setEditingProject((prev) => {
      if (!prev) return null;
      const current = prev.codeFiles ?? [];
      if (current.length >= 8) return prev;
      const nextFiles: ProjectCodeFile[] = [
        ...current,
        { name: `module_${current.length + 1}.ts`, language: 'typescript', code: '' },
      ];
      setActiveCodeFileIdx(nextFiles.length - 1);
      return { ...prev, codeFiles: nextFiles };
    });
  };

  const removeProjectCodeFile = (idx: number) => {
    setEditingProject((prev) => {
      if (!prev) return null;
      const current = prev.codeFiles ?? [];
      if (current.length <= 1) return prev;
      const nextFiles = current.filter((_, i) => i !== idx);
      setActiveCodeFileIdx((cur) => Math.max(0, Math.min(cur, nextFiles.length - 1)));
      return {
        ...prev,
        codeFiles: nextFiles,
        codeSnippet: nextFiles[0]?.code ?? '',
        codeLanguage: nextFiles[0]?.language ?? 'typescript',
      };
    });
  };

  const handleSaveProject = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingProject || !requireStaffForWrite()) return;
    setSavingProject(true);
    try {
      const files = (editingProject.codeFiles ?? []).filter(
        (f) => f.name.trim() || f.code.trim()
      );
      const next: ProjectItem = {
        ...editingProject,
        coverImage: editingProject.coverImage.trim(),
        codeFiles: files,
        codeSnippet: files[0]?.code ?? editingProject.codeSnippet,
        codeLanguage: files[0]?.language ?? editingProject.codeLanguage,
        technologies: techInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      };
      await saveProject(user, next, !editingProject.id, ownerPassToken);
      setEditingProject(null);
      await loadAll();
      onNotify('success', 'Project saved successfully.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Could not save project. Check URLs and permissions.'
      );
    } finally {
      setSavingProject(false);
    }
  };

  const handleConfirmDeleteProject = async () => {
    if (!deleteProjectTarget || !requireStaffForWrite()) return;
    try {
      await deleteProject(user, deleteProjectTarget, ownerPassToken);
      setDeleteProjectTarget(null);
      await loadAll();
      onNotify('info', 'Project deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete project.');
    }
  };

  // --- Release / Changelog handlers ---
  const openNewRelease = () => {
    const firstProj = projects[0];
    setEditingRelease({
      id: '',
      version: 'v1.0.0',
      title: '',
      summary: '',
      category: 'Release',
      projectId: firstProj?.id ?? '',
      projectName: firstProj?.name ?? '',
      published: true,
      authorName: ownerPassSession?.username || user?.displayName || 'NOVA Team',
    });
  };

  const openEditRelease = (release: ReleaseEntry) => {
    setEditingRelease({ ...release });
  };

  const handleSaveRelease = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingRelease || !requireStaffForWrite()) return;
    setSavingRelease(true);
    try {
      await saveRelease(user, editingRelease, !editingRelease.id, ownerPassToken);
      setEditingRelease(null);
      await loadAll();
      onNotify('success', 'Release note saved to Updates.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save release note.');
    } finally {
      setSavingRelease(false);
    }
  };

  const handleConfirmDeleteRelease = async () => {
    if (!deleteReleaseTarget || !requireStaffForWrite()) return;
    try {
      await deleteRelease(user, deleteReleaseTarget, ownerPassToken);
      setDeleteReleaseTarget(null);
      await loadAll();
      onNotify('info', 'Release note deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete release note.');
    }
  };

  const handleUploadImage = async (
    file: File | undefined,
    onUrl: (url: string) => void
  ) => {
    if (!file || !requireStaffForWrite()) return;
    try {
      const url = await uploadOverviewImage(user, file);
      onUrl(url);
      onNotify('success', 'Image uploaded and attached.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Image upload failed.');
    }
  };

  // --- Feedback & Gmail handlers ---
  const handleFeedbackStatus = async (item: FeedbackItem, nextStatus: FeedbackStatus) => {
    if (!requireGoogleForWrite() || !user) return;
    try {
      await updateFeedbackStatus(user, item.id, nextStatus, replyDrafts[item.id] ?? item.reply);
      setFeedback((prev) =>
        prev.map((f) => (f.id === item.id ? { ...f, status: nextStatus } : f))
      );
      onNotify('success', `Marked as ${nextStatus}.`);
    } catch {
      onNotify('error', 'Could not update feedback status.');
    }
  };

  const handleConfirmGmailReply = async () => {
    if (!gmailConfirm || !accessToken || !user) return;
    setSendingGmail(true);
    try {
      await sendGmailMessage(accessToken, {
        to: gmailConfirm.item.senderEmail,
        subject: `Re: ${gmailConfirm.item.subject}`,
        body: gmailConfirm.body,
      });
      await updateFeedbackStatus(user, gmailConfirm.item.id, 'Fixed', gmailConfirm.body);
      setFeedback((prev) =>
        prev.map((f) =>
          f.id === gmailConfirm.item.id ? { ...f, status: 'Fixed', reply: gmailConfirm.body } : f
        )
      );
      setGmailConfirm(null);
      onNotify('success', `Reply sent via Gmail to ${gmailConfirm.item.senderEmail}.`);
    } catch (err) {
      setGmailConfirm(null);
      onNotify('error', err instanceof Error ? err.message : 'Could not send Gmail reply.');
    } finally {
      setSendingGmail(false);
    }
  };

  const handleSaveSettings = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!requireStaffForWrite()) return;
    setSavingSettings(true);
    try {
      await saveSiteSettings(user, settingsDraft, isOwner, ownerPassToken);
      onSiteSettingsSaved(settingsDraft);
      await loadAll();
      onNotify('success', 'Site settings updated globally.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save site settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const combinedAuditEntries = [...serverAudit, ...(snapshot?.recentAudit ?? [])].sort(
    (a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0)
  );

  const openInboxCount = feedback.filter(
    (f) => f.status === 'New' || f.status === 'Reviewing'
  ).length;

  const navItems: {
    id: WorkspaceTab;
    label: string;
    Icon: typeof LayoutDashboard;
    badge?: number;
  }[] = [
    { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
    { id: 'users', label: 'All Users & Status', Icon: Shield },
    { id: 'team', label: 'Team Profiles', Icon: Users },
    { id: 'projects', label: 'Projects', Icon: FolderGit2 },
    { id: 'releases', label: 'Releases & Log', Icon: Newspaper },
    { id: 'inbox', label: 'Feedback Inbox', Icon: Inbox, badge: openInboxCount },
    { id: 'chat', label: 'Team Chat', Icon: MessageCircle, badge: unreadChat },
    { id: 'analytics', label: 'Analytics', Icon: BarChart3 },
    { id: 'audit', label: 'Audit Log', Icon: Activity },
    { id: 'settings', label: 'Owner & Settings', Icon: Settings },
  ];

  return (
    <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-10 sm:py-14">
      <div className="mb-6 flex flex-col gap-5 pb-4 border-b border-[var(--border-subtle)]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[var(--accent)] mb-1 capitalize">
              {effectiveRole} Workspace · {ownerPassSession?.username || user?.displayName || 'NOVA Staff'}
            </p>
            <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--text-primary)]">
              NOVA Dashboard
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => onNavigate('home')}>
              Edit Overview Canvas
            </Button>
            <Button variant="ghost" size="sm" onClick={onOpenAccount}>
              My Profile
            </Button>
          </div>
        </div>

        {/* Top Horizontal Section Navigation Header */}
        <nav
          aria-label="Dashboard sections"
          className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-1.5 overflow-x-auto"
        >
          {navItems.map(({ id, label, Icon, badge }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => switchTab(id)}
                className={`relative px-3.5 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="workspace-header-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)]"
                  />
                )}
                <Icon className="relative z-10 w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="relative z-10">{label}</span>
                {typeof badge === 'number' && badge > 0 && (
                  <span className="relative z-10 font-mono text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded bg-[var(--accent)] text-[var(--accent-ink)]">
                    {badge > 99 ? '99+' : badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Main Full-Width Workspace Panel */}
      <motion.div
        key={tab}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="w-full min-w-0"
      >
          {tab === 'overview' && (
            <div className="flex flex-col gap-8">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[
                  { label: 'Members', value: members.length },
                  { label: 'Projects', value: projects.length },
                  { label: 'Open Inbox', value: feedback.filter((f) => f.status === 'New' || f.status === 'Reviewing').length },
                  { label: 'Logins', value: snapshot?.totalLogins ?? 0 },
                ].map((kpi) => (
                  <div key={kpi.label} className="p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]">
                    <p className="text-xs text-[var(--text-muted)]">{kpi.label}</p>
                    <p className="mt-2 font-display text-3xl font-bold text-[var(--text-primary)] tabular-nums">
                      {kpi.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() => switchTab('users')}
                  className="p-5 text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
                >
                  <Shield className="w-5 h-5 text-[var(--accent)] mb-3" />
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">Users & Promotions</h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-1">
                    See who is online right now and promote accounts to Member or Owner.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('team')}
                  className="p-5 text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
                >
                  <Users className="w-5 h-5 text-[var(--accent)] mb-3" />
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">Manage Team Profiles</h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-1">
                    Add engineers, edit descriptions, GitHub links, and Gmail IDs synced publicly.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('chat')}
                  className="p-5 text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
                >
                  <MessageCircle className="w-5 h-5 text-[var(--accent)] mb-3" />
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">WhatsApp-Style Chat</h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-1">
                    Channels, 1-on-1 DMs, reactions, pinned notes, and live typing status.
                  </p>
                </button>
              </div>
            </div>
          )}

          {tab === 'users' && (
            <UsersStatusPanel
              user={user}
              isOwner={isOwner}
              ownerPassToken={ownerPassToken}
              currentUserEmail={ownerPassSession?.email || user?.email || null}
              onStartDirectChat={(target) => {
                setDmTarget(target);
                switchTab('chat');
              }}
              onOpenAccount={onOpenAccount}
              onNotify={onNotify}
            />
          )}

          {tab === 'team' && (
            <div className="flex flex-col gap-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">Team Directory</h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Changes sync directly to the public Team page. Owners cannot be deleted.
                  </p>
                </div>
                <Button size="sm" iconLeft={<Plus className="w-4 h-4" />} onClick={openNewMember}>
                  Add Member
                </Button>
              </div>

              {editingMember && (
                <form
                  onSubmit={(e) => void handleSaveMember(e)}
                  className="p-6 rounded-xl border border-[var(--accent-border)] bg-[var(--surface)] flex flex-col gap-4"
                >
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    {editingMember.id ? `Edit ${editingMember.name || 'Member'}` : 'Add Team Member'}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Full name"
                      value={editingMember.name}
                      onChange={(e) => setEditingMember({ ...editingMember, name: e.target.value })}
                      required
                    />
                    <Input
                      label="Username"
                      value={editingMember.username}
                      onChange={(e) => setEditingMember({ ...editingMember, username: e.target.value })}
                      placeholder="handle"
                    />
                    <Input
                      label="Role / Title"
                      value={editingMember.title}
                      onChange={(e) => setEditingMember({ ...editingMember, title: e.target.value })}
                      placeholder="Firmware Engineer"
                    />
                    <Input
                      label="Gmail ID"
                      type="email"
                      value={editingMember.contactEmail}
                      onChange={(e) =>
                        setEditingMember({
                          ...editingMember,
                          contactEmail: e.target.value,
                          linkedEmail: e.target.value,
                        })
                      }
                      placeholder="engineer@gmail.com"
                    />
                    <Input
                      label="GitHub URL"
                      type="url"
                      value={editingMember.githubUrl}
                      onChange={(e) => setEditingMember({ ...editingMember, githubUrl: e.target.value })}
                      placeholder="https://github.com/username"
                    />
                    <Input
                      label="Git / Forge URL (GitLab, Gitea…)"
                      type="url"
                      value={editingMember.gitUrl ?? ''}
                      onChange={(e) => setEditingMember({ ...editingMember, gitUrl: e.target.value })}
                      placeholder="https://gitlab.com/username"
                    />
                    <Input
                      label="Website / Portfolio URL"
                      type="url"
                      value={editingMember.websiteUrl ?? ''}
                      onChange={(e) => setEditingMember({ ...editingMember, websiteUrl: e.target.value })}
                      placeholder="https://yourdomain.dev"
                    />
                    <Input
                      label="Skills (comma separated)"
                      value={skillsInput}
                      onChange={(e) => setSkillsInput(e.target.value)}
                      placeholder="Python, PCB Design, Robotics"
                    />
                  </div>
                  <Textarea
                    label="Description / Bio"
                    rows={3}
                    maxLength={1200}
                    value={editingMember.bio}
                    onChange={(e) => setEditingMember({ ...editingMember, bio: e.target.value })}
                    placeholder="What they build at NOVA, research areas, and background…"
                  />
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="text-xs font-medium text-[var(--text-secondary)] inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingMember.visible}
                        onChange={(e) => setEditingMember({ ...editingMember, visible: e.target.checked })}
                      />
                      <span>Visible on public Team page</span>
                    </label>
                    {isOwner && (
                      <select
                        value={editingMember.role}
                        onChange={(e) =>
                          setEditingMember({
                            ...editingMember,
                            role: e.target.value === 'owner' ? 'owner' : 'member',
                          })
                        }
                        aria-label="Permission role"
                        className="h-9 px-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                      >
                        <option value="member">Member</option>
                        <option value="owner">Owner</option>
                      </select>
                    )}
                    <label className="h-9 px-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Avatar</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) =>
                          void handleUploadImage(e.target.files?.[0], (url) =>
                            setEditingMember((prev) => (prev ? { ...prev, avatarUrl: url } : null))
                          )
                        }
                      />
                    </label>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-2">
                    <Button variant="ghost" size="sm" onClick={() => setEditingMember(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" loading={savingMember}>
                      Save Member
                    </Button>
                  </div>
                </form>
              )}

              <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden">
                {members.map((member) => (
                  <div key={member.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-semibold text-[var(--text-primary)]">{member.name}</span>
                        <span className="text-xs text-[var(--accent)] capitalize">· {member.role}</span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                        {member.title} {member.contactEmail ? `· ${member.contactEmail}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button variant="secondary" size="sm" onClick={() => openEditMember(member)}>
                        Edit
                      </Button>
                      {member.role !== 'owner' && !member.isSeed && (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => setDeleteMemberTarget(member)}
                          aria-label={`Remove ${member.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'projects' && (
            <div className="flex flex-col gap-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">Projects Manager</h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Create, update, publish, or draft showcase builds and copyable code snippets.
                  </p>
                </div>
                <Button size="sm" iconLeft={<Plus className="w-4 h-4" />} onClick={openNewProject}>
                  New Project
                </Button>
              </div>

              {editingProject && (
                <form
                  onSubmit={(e) => void handleSaveProject(e)}
                  className="p-6 rounded-xl border border-[var(--accent-border)] bg-[var(--surface)] flex flex-col gap-4"
                >
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    {editingProject.id ? `Edit ${editingProject.name}` : 'Create Project'}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      label="Project name"
                      value={editingProject.name}
                      onChange={(e) => setEditingProject({ ...editingProject, name: e.target.value })}
                      required
                    />
                    <Input
                      label="Technologies (comma separated)"
                      value={techInput}
                      onChange={(e) => setTechInput(e.target.value)}
                    />
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                        Category
                      </label>
                      <select
                        value={editingProject.category}
                        onChange={(e) =>
                          setEditingProject({ ...editingProject, category: e.target.value as ProjectCategory })
                        }
                        className="w-full h-10 px-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                      >
                        {PROJECT_CATEGORIES.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                        Status
                      </label>
                      <select
                        value={editingProject.status}
                        onChange={(e) =>
                          setEditingProject({ ...editingProject, status: e.target.value as ProjectStatus })
                        }
                        className="w-full h-10 px-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                      >
                        {PROJECT_STATUSES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                    <Input
                      label="GitHub URL"
                      type="url"
                      value={editingProject.githubUrl}
                      onChange={(e) => setEditingProject({ ...editingProject, githubUrl: e.target.value })}
                    />
                    <Input
                      label="Live Demo URL"
                      type="url"
                      value={editingProject.demoUrl}
                      onChange={(e) => setEditingProject({ ...editingProject, demoUrl: e.target.value })}
                    />
                  </div>
                  <Input
                    label="Short summary"
                    value={editingProject.summary}
                    onChange={(e) => setEditingProject({ ...editingProject, summary: e.target.value })}
                    required
                  />
                  <Textarea
                    label="Full description"
                    rows={4}
                    value={editingProject.description}
                    onChange={(e) => setEditingProject({ ...editingProject, description: e.target.value })}
                  />
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--text-secondary)]">
                        Cover Image <span className="text-[var(--text-muted)] font-normal">(Optional)</span>
                      </span>
                      {editingProject.coverImage && (
                        <button
                          type="button"
                          onClick={() => setEditingProject({ ...editingProject, coverImage: '' })}
                          className="text-xs font-medium text-[var(--danger)] hover:underline cursor-pointer"
                        >
                          Remove image
                        </button>
                      )}
                    </div>
                    {editingProject.coverImage && (
                      <div className="w-full max-w-xs aspect-[16/10] rounded-lg overflow-hidden border border-[var(--border-subtle)] bg-[var(--canvas)]">
                        <SafeImage
                          src={editingProject.coverImage}
                          alt={editingProject.name || 'Project cover preview'}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingProject({ ...editingProject, coverImage: '' })}
                        className={`px-2.5 py-1 text-xs rounded-md border cursor-pointer ${
                          !editingProject.coverImage
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        No image
                      </button>
                      {PRESET_COVERS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setEditingProject({ ...editingProject, coverImage: preset.url })}
                          className={`px-2.5 py-1 text-xs rounded-md border cursor-pointer ${
                            editingProject.coverImage === preset.url
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                      <label className="px-2.5 py-1 text-xs rounded-md border border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--text-primary)] cursor-pointer inline-flex items-center gap-1 hover:border-[var(--border-strong)]">
                        <Upload className="w-3 h-3" />
                        <span>Upload</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) =>
                            void handleUploadImage(e.target.files?.[0], (url) =>
                              setEditingProject((prev) => (prev ? { ...prev, coverImage: url } : null))
                            )
                          }
                        />
                      </label>
                    </div>
                  </div>
                  {(() => {
                    const files = editingProject.codeFiles ?? [];
                    const safeIdx = Math.max(0, Math.min(activeCodeFileIdx, Math.max(0, files.length - 1)));
                    const activeFile = files[safeIdx];
                    return (
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--canvas)] overflow-hidden">
                        <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--surface-elevated)] flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 overflow-x-auto">
                            <FileCode2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0 mr-1" />
                            {files.map((file, idx) => (
                              <button
                                key={`${file.name}-${idx}`}
                                type="button"
                                onClick={() => setActiveCodeFileIdx(idx)}
                                className={`px-2.5 py-1 rounded-md font-mono text-[11px] whitespace-nowrap cursor-pointer transition-colors ${
                                  idx === safeIdx
                                    ? 'bg-[var(--surface)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                {file.name || `file_${idx + 1}.ts`}
                              </button>
                            ))}
                            {files.length < 8 && (
                              <button
                                type="button"
                                onClick={addProjectCodeFile}
                                className="px-2 py-1 rounded-md text-[11px] font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Add File</span>
                              </button>
                            )}
                          </div>
                          <span className="text-[11px] text-[var(--text-muted)]">
                            {files.length} / 8 files
                          </span>
                        </div>

                        {activeFile && (
                          <div className="p-3 flex flex-col gap-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={activeFile.name}
                                maxLength={80}
                                onChange={(e) => updateProjectCodeFile(safeIdx, { name: e.target.value })}
                                placeholder="filename.ts"
                                aria-label="Source filename"
                                className="flex-1 min-w-[160px] h-8 px-2.5 rounded-md bg-[var(--surface)] border border-[var(--border-subtle)] font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                              />
                              <select
                                value={activeFile.language}
                                onChange={(e) => updateProjectCodeFile(safeIdx, { language: e.target.value })}
                                aria-label="File language"
                                className="h-8 px-2.5 rounded-md bg-[var(--surface)] border border-[var(--border-subtle)] font-mono text-xs text-[var(--text-primary)]"
                              >
                                {CODE_LANGUAGES.map((lang) => (
                                  <option key={lang} value={lang}>
                                    {lang}
                                  </option>
                                ))}
                              </select>
                              {files.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeProjectCodeFile(safeIdx)}
                                  aria-label="Remove file"
                                  className="h-8 px-2 rounded-md border border-[var(--border-subtle)] text-xs text-[var(--text-muted)] hover:text-[var(--danger)] hover:border-[var(--danger-border)] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Remove</span>
                                </button>
                              )}
                            </div>
                            <textarea
                              rows={6}
                              spellCheck={false}
                              value={activeFile.code}
                              onChange={(e) => updateProjectCodeFile(safeIdx, { code: e.target.value })}
                              placeholder="// Source code for this file…"
                              className="w-full p-3 rounded-lg bg-[var(--surface)] border border-[var(--border-subtle)] font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  <label className="text-xs font-medium text-[var(--text-secondary)] inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingProject.published}
                      onChange={(e) => setEditingProject({ ...editingProject, published: e.target.checked })}
                    />
                    <span>Published on public Projects page</span>
                  </label>
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setEditingProject(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" loading={savingProject}>
                      Save Project
                    </Button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {projects.map((proj) => (
                  <div
                    key={proj.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden flex flex-col"
                  >
                    {proj.coverImage && (
                      <div className="aspect-[16/9] bg-[var(--surface-elevated)] border-b border-[var(--border-subtle)] overflow-hidden">
                        <SafeImage src={proj.coverImage} alt={proj.name} className="w-full h-full object-cover" />
                      </div>
                    )}
                    <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                          <span>{proj.category}</span>
                          <span>{proj.published ? 'Published' : 'Draft'}</span>
                        </div>
                        <h3 className="mt-1 font-semibold text-sm text-[var(--text-primary)]">{proj.name}</h3>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button variant="secondary" size="sm" onClick={() => openEditProject(proj)}>
                          Edit
                        </Button>
                        {!proj.isSeed && (
                          <Button variant="danger" size="sm" onClick={() => setDeleteProjectTarget(proj)}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'releases' && (
            <div className="flex flex-col gap-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                    Releases &amp; Engineering Changelog
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Publish milestone notes, firmware builds, and hardware revisions to the public Updates page.
                  </p>
                </div>
                <Button size="sm" iconLeft={<Plus className="w-4 h-4" />} onClick={openNewRelease}>
                  New Release
                </Button>
              </div>

              {editingRelease && (
                <form
                  onSubmit={(e) => void handleSaveRelease(e)}
                  className="p-6 rounded-xl border border-[var(--accent-border)] bg-[var(--surface)] flex flex-col gap-4"
                >
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    {editingRelease.id ? `Edit ${editingRelease.version}` : 'Publish Release Note'}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <Input
                      label="Version tag"
                      value={editingRelease.version}
                      onChange={(e) => setEditingRelease({ ...editingRelease, version: e.target.value })}
                      placeholder="v2.5.0"
                      required
                    />
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                        Category
                      </label>
                      <select
                        value={editingRelease.category}
                        onChange={(e) =>
                          setEditingRelease({
                            ...editingRelease,
                            category: e.target.value as ReleaseCategory,
                          })
                        }
                        className="w-full h-10 px-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                      >
                        {RELEASE_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                        Linked Project
                      </label>
                      <select
                        value={editingRelease.projectId}
                        onChange={(e) => {
                          const pid = e.target.value;
                          const matched = projects.find((p) => p.id === pid);
                          setEditingRelease({
                            ...editingRelease,
                            projectId: pid,
                            projectName: matched?.name ?? '',
                          });
                        }}
                        className="w-full h-10 px-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                      >
                        <option value="">General Lab Update</option>
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <Input
                    label="Release headline"
                    value={editingRelease.title}
                    onChange={(e) => setEditingRelease({ ...editingRelease, title: e.target.value })}
                    placeholder="Harmonic actuator CAN-FD latency improvements"
                    required
                  />
                  <Textarea
                    label="Release notes / changelog"
                    rows={4}
                    value={editingRelease.summary}
                    onChange={(e) => setEditingRelease({ ...editingRelease, summary: e.target.value })}
                    placeholder="Summarize hardware revisions, firmware fixes, or performance wins…"
                    required
                  />
                  <label className="text-xs font-medium text-[var(--text-secondary)] inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingRelease.published}
                      onChange={(e) =>
                        setEditingRelease({ ...editingRelease, published: e.target.checked })
                      }
                    />
                    <span>Published on public Updates page</span>
                  </label>
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setEditingRelease(null)}>
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" loading={savingRelease}>
                      Save Release
                    </Button>
                  </div>
                </form>
              )}

              <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden">
                {releases.map((rel) => (
                  <div
                    key={rel.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-[var(--accent)]">
                          {rel.version}
                        </span>
                        <span className="text-[var(--text-muted)]">· {rel.category}</span>
                        {rel.projectName && (
                          <span className="text-[var(--text-muted)]">· {rel.projectName}</span>
                        )}
                        <span className="text-[var(--text-muted)]">
                          · {rel.published ? 'Published' : 'Draft'}
                        </span>
                      </div>
                      <h3 className="mt-1 font-semibold text-sm text-[var(--text-primary)] truncate">
                        {rel.title}
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] line-clamp-1 mt-0.5">
                        {rel.summary}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button variant="secondary" size="sm" onClick={() => openEditRelease(rel)}>
                        Edit
                      </Button>
                      {!rel.isSeed && (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => setDeleteReleaseTarget(rel)}
                          aria-label={`Delete ${rel.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'inbox' && (
            <div className="flex flex-col gap-5">
              <div>
                <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">Feedback Inbox</h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Triage private visitor messages and reply directly via Gmail with confirmation.
                </p>
              </div>
              {feedback.length === 0 ? (
                <EmptyState
                  icon={<Inbox className="w-8 h-8" />}
                  title="Inbox is clear"
                  description="Private notes, bug reports, and suggestions submitted from project pages will arrive here."
                />
              ) : (
                <div className="flex flex-col gap-4">
                  {feedback.map((item) => (
                    <div
                      key={item.id}
                      className="p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] flex flex-col gap-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                            <span className="capitalize font-medium text-[var(--accent)]">{item.type}</span>
                            {item.projectName && <span>· {item.projectName}</span>}
                            <span>· {item.senderName} ({item.senderEmail || 'no email'})</span>
                          </div>
                          <h3 className="mt-1 text-sm font-semibold text-[var(--text-primary)]">{item.subject}</h3>
                        </div>
                        <select
                          value={item.status}
                          onChange={(e) => void handleFeedbackStatus(item, e.target.value as FeedbackStatus)}
                          aria-label="Update feedback status"
                          className="h-8 px-2.5 rounded-md bg-[var(--canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                        >
                          {FEEDBACK_STATUSES.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </div>
                      <p className="text-sm leading-relaxed text-[var(--text-secondary)] whitespace-pre-line">
                        {item.message}
                      </p>
                      <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={replyDrafts[item.id] ?? item.reply ?? ''}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          placeholder="Write a reply to send via Gmail…"
                          className="flex-1 h-9 px-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                        />
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!item.senderEmail || !accessToken || !(replyDrafts[item.id] ?? '').trim()}
                          iconLeft={<Send className="w-3.5 h-3.5" />}
                          onClick={() =>
                            setGmailConfirm({ item, body: (replyDrafts[item.id] ?? '').trim() })
                          }
                        >
                          Reply via Gmail
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'chat' && (
            <TeamChatPanel
              user={user}
              accessLevel={effectiveRole}
              initialDmUser={dmTarget}
              unreadByRoom={unreadByRoom}
              onClearInitialDm={() => setDmTarget(null)}
              onOpenAccount={onOpenAccount}
              onNotify={onNotify}
            />
          )}

          {tab === 'analytics' && (
            <AnalyticsPanel
              user={user}
              hasGmailToken={Boolean(accessToken)}
              serverHealthy={serverHealthy}
            />
          )}

          {tab === 'audit' && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">Audit Log</h2>
                <StatusLabel tone="info" label={`${combinedAuditEntries.length} entries`} />
              </div>
              {combinedAuditEntries.length === 0 ? (
                <p className="p-6 text-sm text-[var(--text-muted)]">
                  No actions logged yet. Edits to projects, team members, settings, and feedback appear here.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] text-sm">
                  {combinedAuditEntries.map((entry) => (
                    <div key={entry.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="font-medium text-[var(--text-primary)]">{entry.actorName}</span>{' '}
                        <span className="text-[var(--text-secondary)]">{entry.action}</span>{' '}
                        <span className="font-mono text-xs text-[var(--text-muted)]">{entry.target}</span>
                      </div>
                      <span className="text-xs text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                        {entry.createdAtMs ? new Date(entry.createdAtMs).toLocaleString() : 'Just now'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'settings' && (
            <div className="flex flex-col gap-6">
              <form
                onSubmit={(e) => void handleSaveSettings(e)}
                className="max-w-xl p-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] flex flex-col gap-4"
              >
                <div>
                  <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">Site Settings</h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Updates global header wordmark, footer tagline, and social links.
                  </p>
                </div>
                <Input
                  label="Site name"
                  value={settingsDraft.siteName}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, siteName: e.target.value })}
                  required
                />
                <Textarea
                  label="Tagline"
                  rows={2}
                  value={settingsDraft.tagline}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, tagline: e.target.value })}
                />
                <Input
                  label="GitHub URL"
                  type="url"
                  value={settingsDraft.githubUrl}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, githubUrl: e.target.value })}
                />
                <Input
                  label="Contact email"
                  type="email"
                  value={settingsDraft.contactEmail}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, contactEmail: e.target.value })}
                />

                {isOwner ? (
                  <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-col gap-2.5">
                    <div className="flex items-center gap-2">
                      <Palette className="w-4 h-4 text-[var(--accent)]" />
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        Global Accent Color Palette (Owners)
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-muted)]">
                      Preview instantly across light and dark mode, then save to apply for all visitors.
                    </p>
                    <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                      {ACCENT_PRESETS.map((preset) => {
                        const selected = (settingsDraft.accentPreset ?? 'teal') === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              setSettingsDraft((prev) => ({ ...prev, accentPreset: preset.id }));
                              const activeTheme = document.documentElement.classList.contains('dark')
                                ? 'dark'
                                : 'light';
                              applyAccentPreset(preset.id, activeTheme);
                            }}
                            className={`px-2 py-2 rounded-lg border text-xs font-medium flex flex-col items-center gap-1.5 transition-colors cursor-pointer ${
                              selected
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                                : 'border-[var(--border-subtle)] bg-[var(--canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            <span
                              className="w-5 h-5 rounded-full flex items-center justify-center text-[#0A0D0F]"
                              style={{ backgroundColor: preset.swatch }}
                            >
                              {selected && <Check className="w-3 h-3 stroke-[3]" />}
                            </span>
                            <span className="whitespace-nowrap truncate max-w-full">{preset.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-muted)] pt-2 border-t border-[var(--border-subtle)]">
                    Global accent color presets are configured by NOVA Owners.
                  </p>
                )}

                <div className="pt-2 flex justify-end">
                  <Button type="submit" loading={savingSettings || loadingData}>
                    Save Settings
                  </Button>
                </div>
              </form>

              {isOwner && (
                <OwnerAccessCard
                  ownerPassToken={ownerPassToken}
                  onOwnerPassTokenUpdated={onOwnerPassTokenUpdated}
                  onSessionExpired={onSessionExpired}
                  onOpenAccount={onOpenAccount}
                  onNotify={onNotify}
                />
              )}
            </div>
          )}
        </motion.div>

      <ConfirmDialog
        open={Boolean(deleteMemberTarget)}
        title="Remove team member?"
        description={`Remove "${deleteMemberTarget?.name}" from the NOVA directory?`}
        confirmLabel="Remove"
        variant="danger"
        onConfirm={() => void handleConfirmDeleteMember()}
        onCancel={() => setDeleteMemberTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteProjectTarget)}
        title="Delete project?"
        description={`Permanently delete "${deleteProjectTarget?.name}"?`}
        confirmLabel="Delete Project"
        variant="danger"
        onConfirm={() => void handleConfirmDeleteProject()}
        onCancel={() => setDeleteProjectTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteReleaseTarget)}
        title="Delete release note?"
        description={`Permanently remove "${deleteReleaseTarget?.version} — ${deleteReleaseTarget?.title}"?`}
        confirmLabel="Delete Release"
        variant="danger"
        onConfirm={() => void handleConfirmDeleteRelease()}
        onCancel={() => setDeleteReleaseTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(gmailConfirm)}
        title="Send feedback reply via Gmail?"
        description={`Send your reply to ${gmailConfirm?.item.senderEmail ?? ''} from ${user?.email ?? ''}?`}
        confirmLabel="Send Reply"
        loading={sendingGmail}
        onConfirm={() => void handleConfirmGmailReply()}
        onCancel={() => setGmailConfirm(null)}
      />
    </div>
  );
}
