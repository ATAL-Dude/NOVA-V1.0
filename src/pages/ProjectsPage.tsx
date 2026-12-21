import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { User } from 'firebase/auth';
import {
  ArrowBigUp,
  ArrowUpRight,
  Code2,
  CornerDownRight,
  ExternalLink,
  FileCode2,
  FolderGit2,
  GitBranch,
  MessageSquare,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteWorkComment,
  fetchProjectUpvotes,
  fetchProjects,
  fetchWorkComments,
  postWorkComment,
  submitFeedback,
  toggleProjectUpvote,
} from '../lib/platformStore';
import { isValidHttpUrl, type UserAccessLevel } from '../types/overview';
import {
  SEED_PROJECTS,
  type FeedbackType,
  type ProjectCategory,
  type ProjectCodeFile,
  type ProjectItem,
  type WorkComment,
} from '../types/platform';
import { CodeBlockView } from '../components/overview/CodeBlockView';
import { TiltCard } from '../components/TiltCard';
import {
  Button,
  EmptyState,
  ErrorBanner,
  Input,
  SafeImage,
  Skeleton,
  StatusLabel,
  Textarea,
} from '../components/ui';

const CATEGORIES: ('All' | ProjectCategory)[] = ['All', 'Hardware', 'Software', 'Robotics', 'Research'];

function resolveProjectFiles(project: ProjectItem): ProjectCodeFile[] {
  if (project.codeFiles && project.codeFiles.length > 0) {
    return project.codeFiles;
  }
  if (project.codeSnippet) {
    const extMap: Record<string, string> = {
      typescript: 'ts',
      javascript: 'js',
      python: 'py',
      cpp: 'cpp',
      rust: 'rs',
      bash: 'sh',
      json: 'json',
      sql: 'sql',
      html: 'html',
      css: 'css',
    };
    const ext = extMap[project.codeLanguage?.toLowerCase() ?? ''] || 'ts';
    return [
      {
        name: `main.${ext}`,
        language: project.codeLanguage || 'typescript',
        code: project.codeSnippet,
      },
    ];
  }
  return [];
}

export interface ProjectsPageProps {
  user: User | null;
  accessLevel: UserAccessLevel;
  onOpenAccount: () => void;
  onNotify: (tone: 'info' | 'success' | 'error', message: string) => void;
  initialProjectId?: string | null;
  onClearInitialProject?: () => void;
}

export function ProjectsPage({
  user,
  accessLevel,
  onOpenAccount,
  onNotify,
  initialProjectId,
  onClearInitialProject,
}: ProjectsPageProps) {
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<'All' | ProjectCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selected, setSelected] = useState<ProjectItem | null>(null);
  const [upvoteCounts, setUpvoteCounts] = useState<Record<string, number>>({});
  const [votedIds, setVotedIds] = useState<Set<string>>(new Set());
  const [togglingVoteId, setTogglingVoteId] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    try {
      const [data, voteData] = await Promise.all([
        fetchProjects(false),
        fetchProjectUpvotes(user?.uid),
      ]);
      setProjects(data.length > 0 ? data : SEED_PROJECTS);
      setUpvoteCounts(voteData.counts);
      setVotedIds(voteData.userVotedIds);
    } finally {
      setLoading(false);
    }
  }, [user?.uid]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (!initialProjectId || projects.length === 0) return;
    const match = projects.find((p) => p.id === initialProjectId);
    if (match) {
      setSelected(match);
      onClearInitialProject?.();
    }
  }, [initialProjectId, projects, onClearInitialProject]);

  const handleToggleUpvote = async (projectId: string) => {
    if (!user || !user.emailVerified) {
      onNotify('info', 'Sign in with your Gmail & password to upvote projects.');
      onOpenAccount();
      return;
    }
    if (togglingVoteId === projectId) return;

    const currentlyVoted = votedIds.has(projectId);
    setTogglingVoteId(projectId);

    // Optimistic update
    setVotedIds((prev) => {
      const next = new Set(prev);
      if (currentlyVoted) next.delete(projectId);
      else next.add(projectId);
      return next;
    });
    setUpvoteCounts((prev) => ({
      ...prev,
      [projectId]: Math.max(0, (prev[projectId] ?? 0) + (currentlyVoted ? -1 : 1)),
    }));

    try {
      await toggleProjectUpvote(user, projectId, currentlyVoted);
    } catch {
      // Rollback
      setVotedIds((prev) => {
        const next = new Set(prev);
        if (currentlyVoted) next.add(projectId);
        else next.delete(projectId);
        return next;
      });
      setUpvoteCounts((prev) => ({
        ...prev,
        [projectId]: Math.max(0, (prev[projectId] ?? 0) + (currentlyVoted ? 1 : -1)),
      }));
      onNotify('error', 'Could not record upvote. Verify your account session.');
    } finally {
      setTogglingVoteId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((project) => {
      if (category !== 'All' && project.category !== category) return false;
      if (!q) return true;
      return (
        project.name.toLowerCase().includes(q) ||
        project.summary.toLowerCase().includes(q) ||
        project.category.toLowerCase().includes(q) ||
        project.technologies.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [projects, category, searchQuery]);

  return (
    <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-14 sm:py-20">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[var(--border-subtle)]">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-[var(--text-muted)] mb-2">
            Public Engineering Library · {projects.length} Builds
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--text-primary)]">
            Projects
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-[var(--text-secondary)]">
            Inspect hardware assemblies, browse multi-file source code tabs, upvote favorites,
            reply to threads, or send private feedback straight to the team inbox.
          </p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="mt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--surface-elevated)] w-fit max-w-full overflow-x-auto border border-[var(--border-subtle)]">
          {CATEGORIES.map((item) => {
            const active = category === item;
            return (
              <button
                key={item}
                type="button"
                onClick={() => setCategory(item)}
                className={`relative px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="projects-category-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-md bg-[var(--surface)] shadow-sm border border-[var(--border-subtle)]"
                  />
                )}
                <span className="relative z-10">{item}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-80">
          <Search
            className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Arduino, Python, LiDAR…"
            aria-label="Search projects"
            className="w-full h-10 pl-10 pr-3.5 rounded-lg bg-[var(--surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>
      </div>

      {/* Grid */}
      <div className="mt-10">
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden"
              >
                <Skeleton className="aspect-[16/10] w-full rounded-none" />
                <div className="p-6 flex flex-col gap-3">
                  <Skeleton className="h-5 w-1/2" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<FolderGit2 className="w-8 h-8" />}
            title="No matching projects"
            description={
              searchQuery.trim()
                ? `Nothing matched "${searchQuery.trim()}". Try clearing the filter or searching another technology.`
                : `No published builds in ${category} yet.`
            }
            actionLabel="Reset filters"
            onAction={() => {
              setCategory('All');
              setSearchQuery('');
            }}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filtered.map((project, index) => {
              const filesCount = resolveProjectFiles(project).length;
              const votes = upvoteCounts[project.id] ?? 0;
              const voted = votedIds.has(project.id);
              return (
                <motion.div
                  key={project.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.24,
                    delay: Math.min(index * 0.04, 0.2),
                    ease: [0.16, 1, 0.3, 1],
                  }}
                >
                  <TiltCard className="h-full">
                    <div className="w-full h-full flex flex-col rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--border-strong)] transition-colors overflow-hidden group">
                      <button
                        type="button"
                        onClick={() => setSelected(project)}
                        className="text-left flex-1 flex flex-col cursor-pointer"
                      >
                        {project.coverImage && (
                          <div className="aspect-[16/10] w-full overflow-hidden bg-[var(--surface-elevated)] border-b border-[var(--border-subtle)]">
                            <SafeImage
                              src={project.coverImage}
                              alt={project.name}
                              fallbackTitle={project.name}
                              className="w-full h-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03]"
                            />
                          </div>
                        )}
                        <div className={`flex-1 flex flex-col ${project.coverImage ? 'p-6 pb-4' : 'p-6 pb-5'}`}>
                          <div className="flex items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
                            <span>
                              {project.category}
                              {filesCount > 0 ? ` · ${filesCount} ${filesCount === 1 ? 'file' : 'files'}` : ''}
                            </span>
                            <StatusLabel
                              tone={
                                project.status === 'Live'
                                  ? 'success'
                                  : project.status === 'Prototype'
                                  ? 'info'
                                  : 'warning'
                              }
                              label={project.status}
                            />
                          </div>

                          <h2 className="mt-3 font-display text-xl font-semibold tracking-tight text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                            {project.name}
                          </h2>
                          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)] flex-1">
                            {project.summary}
                          </p>
                        </div>
                      </button>

                      <div className="px-6 py-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-4">
                        <p className="text-xs text-[var(--text-muted)] truncate">
                          {project.technologies.join(' · ')}
                        </p>
                        <div className="flex items-center gap-3 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleToggleUpvote(project.id)}
                            aria-pressed={voted}
                            aria-label={`Upvote ${project.name} (${votes} upvotes)`}
                            className={`h-7 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1 tabular-nums transition-colors cursor-pointer ${
                              voted
                                ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                : 'border-[var(--border-subtle)] bg-[var(--canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            <ArrowBigUp className={`w-3.5 h-3.5 ${voted ? 'fill-current' : ''}`} aria-hidden="true" />
                            <span>{votes}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setSelected(project)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-primary)] hover:text-[var(--accent)] whitespace-nowrap cursor-pointer transition-colors"
                          >
                            <span>Inspect</span>
                            <ArrowUpRight className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </TiltCard>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      <ProjectDetailModal
        project={selected}
        onClose={() => setSelected(null)}
        user={user}
        accessLevel={accessLevel}
        votes={selected ? upvoteCounts[selected.id] ?? 0 : 0}
        voted={selected ? votedIds.has(selected.id) : false}
        onToggleUpvote={() => selected && void handleToggleUpvote(selected.id)}
        onOpenAccount={onOpenAccount}
        onNotify={onNotify}
      />
    </div>
  );
}

interface ProjectDetailModalProps {
  project: ProjectItem | null;
  onClose: () => void;
  user: User | null;
  accessLevel: UserAccessLevel;
  votes: number;
  voted: boolean;
  onToggleUpvote: () => void;
  onOpenAccount: () => void;
  onNotify: (tone: 'info' | 'success' | 'error', message: string) => void;
}

function ProjectDetailModal({
  project,
  onClose,
  user,
  accessLevel,
  votes,
  voted,
  onToggleUpvote,
  onOpenAccount,
  onNotify,
}: ProjectDetailModalProps) {
  const [tab, setTab] = useState<'overview' | 'code' | 'replies' | 'feedback'>('overview');
  const [activeFileIndex, setActiveFileIndex] = useState(0);
  const [comments, setComments] = useState<WorkComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyTarget, setReplyTarget] = useState<WorkComment | null>(null);
  const [postingComment, setPostingComment] = useState(false);

  const [fbType, setFbType] = useState<FeedbackType>('feedback');
  const [fbSubject, setFbSubject] = useState('');
  const [fbMessage, setFbMessage] = useState('');
  const [fbError, setFbError] = useState<string | null>(null);
  const [fbSending, setFbSending] = useState(false);

  const isStaff = accessLevel === 'owner' || accessLevel === 'member';
  const codeFiles = useMemo(() => (project ? resolveProjectFiles(project) : []), [project]);

  const loadComments = useCallback(async (projectId: string) => {
    setLoadingComments(true);
    try {
      const items = await fetchWorkComments(projectId);
      setComments(items);
    } finally {
      setLoadingComments(false);
    }
  }, []);

  useEffect(() => {
    if (project) {
      setTab('overview');
      setActiveFileIndex(0);
      setReplyTarget(null);
      setCommentText('');
      setFbSubject('');
      setFbMessage('');
      setFbError(null);
      void loadComments(project.id);
    }
  }, [project, loadComments]);

  useEffect(() => {
    if (!project) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [project, onClose]);

  const handlePostComment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!project || !user) return;
    if (!commentText.trim()) return;
    setPostingComment(true);
    try {
      await postWorkComment({
        user,
        accessLevel,
        projectId: project.id,
        parentId: replyTarget?.id,
        message: commentText,
      });
      setCommentText('');
      setReplyTarget(null);
      await loadComments(project.id);
      onNotify('success', 'Reply published.');
    } catch {
      onNotify('error', 'Unable to post reply. Make sure you are signed in.');
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!project) return;
    try {
      await deleteWorkComment(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      onNotify('info', 'Reply removed.');
    } catch {
      onNotify('error', 'Could not delete that reply.');
    }
  };

  const handleSendFeedback = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!project || !user) return;
    setFbError(null);
    if (!fbSubject.trim() || !fbMessage.trim()) {
      setFbError('Please provide both a subject and a message.');
      return;
    }
    setFbSending(true);
    try {
      await submitFeedback({
        user,
        type: fbType,
        projectName: project.name,
        subject: fbSubject,
        message: fbMessage,
      });
      setFbSubject('');
      setFbMessage('');
      onNotify('success', 'Private note delivered to the NOVA team inbox.');
    } catch {
      setFbError('Could not submit feedback. Ensure you are signed in.');
    } finally {
      setFbSending(false);
    }
  };

  const rootComments = comments.filter((c) => !c.parentId);
  const repliesByParent = useMemo(() => {
    const map = new Map<string, WorkComment[]>();
    for (const c of comments) {
      if (!c.parentId) continue;
      const list = map.get(c.parentId) ?? [];
      list.push(c);
      map.set(c.parentId, list);
    }
    return map;
  }, [comments]);

  const activeFile = codeFiles[activeFileIndex] ?? codeFiles[0];

  return (
    <AnimatePresence>
      {project && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label={project.name}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="absolute inset-0 bg-black/65 backdrop-blur-[2px]"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl bg-[var(--surface)] border border-[var(--border-subtle)] shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[var(--border-subtle)]">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                  <span>{project.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{project.status}</span>
                </div>
                <h2 className="mt-1 font-display text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] truncate">
                  {project.name}
                </h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onToggleUpvote}
                  aria-pressed={voted}
                  className={`h-9 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 tabular-nums transition-colors cursor-pointer ${
                    voted
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <ArrowBigUp className={`w-4 h-4 ${voted ? 'fill-current' : ''}`} aria-hidden="true" />
                  <span>{voted ? 'Upvoted' : 'Upvote'}</span>
                  <span>· {votes}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close project details"
                  className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex items-center gap-1 px-6 pt-3 pb-0 border-b border-[var(--border-subtle)] overflow-x-auto">
              {[
                { id: 'overview', label: 'Overview', Icon: FolderGit2 },
                {
                  id: 'code',
                  label: codeFiles.length > 1 ? `Source Code (${codeFiles.length})` : 'Source Code',
                  Icon: Code2,
                },
                { id: 'replies', label: `Replies (${comments.length})`, Icon: MessageSquare },
                { id: 'feedback', label: 'Private Note', Icon: Send },
              ].map(({ id, label, Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id as typeof tab)}
                    className={`relative px-3.5 py-2.5 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      active
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{label}</span>
                    {active && (
                      <motion.span
                        layoutId="project-modal-tab"
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--accent)]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-6">
              {tab === 'overview' && (
                <div className="flex flex-col gap-6">
                  {project.coverImage && (
                    <div className="aspect-[16/9] w-full rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--surface-elevated)]">
                      <SafeImage
                        src={project.coverImage}
                        alt={project.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  <p className="text-[15px] leading-[1.75] text-[var(--text-secondary)] whitespace-pre-line">
                    {project.description || project.summary}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)] pt-2 border-t border-[var(--border-subtle)]">
                    <span className="font-medium text-[var(--text-primary)]">Stack:</span>
                    <span>{project.technologies.join(' · ') || 'General engineering'}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {isValidHttpUrl(project.githubUrl) && (
                      <a
                        href={project.githubUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="h-9 px-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
                      >
                        <GitBranch className="w-3.5 h-3.5 text-[var(--accent)]" />
                        <span>GitHub Repository</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      </a>
                    )}
                    {isValidHttpUrl(project.demoUrl) && (
                      <a
                        href={project.demoUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="h-9 px-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Live Demo</span>
                      </a>
                    )}
                    {codeFiles.length > 0 && (
                      <Button variant="secondary" size="sm" iconLeft={<Code2 className="w-3.5 h-3.5" />} onClick={() => setTab('code')}>
                        View & Copy Code ({codeFiles.length})
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {tab === 'code' && (
                <div className="flex flex-col gap-4">
                  <p className="text-sm text-[var(--text-secondary)]">
                    Reference files for <strong className="text-[var(--text-primary)]">{project.name}</strong>.
                  </p>
                  {codeFiles.length > 0 && activeFile ? (
                    <>
                      {codeFiles.length > 1 && (
                        <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--surface-elevated)] border border-[var(--border-subtle)] overflow-x-auto w-fit max-w-full">
                          {codeFiles.map((file, idx) => {
                            const active = idx === activeFileIndex;
                            return (
                              <button
                                key={`${file.name}-${idx}`}
                                type="button"
                                onClick={() => setActiveFileIndex(idx)}
                                className={`px-3 py-1.5 rounded-md font-mono text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-sm border border-[var(--border-subtle)]'
                                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                <FileCode2 className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                                <span>{file.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <CodeBlockView
                        code={activeFile.code}
                        language={activeFile.language}
                        filename={activeFile.name}
                        allFiles={codeFiles}
                        bundleName={project.name}
                      />
                    </>
                  ) : (
                    <EmptyState
                      icon={<Code2 className="w-7 h-7" />}
                      title="No files attached yet"
                      description="Team members can add or edit multi-file source code tabs for this project inside the Workspace Dashboard."
                    />
                  )}
                </div>
              )}

              {tab === 'replies' && (
                <div className="flex flex-col gap-6">
                  {user ? (
                    <form onSubmit={(e) => void handlePostComment(e)} className="flex flex-col gap-3">
                      {replyTarget && (
                        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] text-xs text-[var(--text-primary)]">
                          <span className="truncate">
                            Replying to <strong>{replyTarget.authorName}</strong>: “{replyTarget.message}”
                          </span>
                          <button
                            type="button"
                            onClick={() => setReplyTarget(null)}
                            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                            aria-label="Cancel reply"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      <Textarea
                        label={replyTarget ? 'Write a threaded reply' : 'Add a public reply to this work'}
                        rows={3}
                        maxLength={2000}
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="Share feedback, ask a question about the build, or leave a note…"
                      />
                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          size="sm"
                          loading={postingComment}
                          iconLeft={<Send className="w-3.5 h-3.5" />}
                          disabled={!commentText.trim()}
                        >
                          {replyTarget ? 'Post Reply' : 'Post Comment'}
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)]">
                      <p className="text-sm text-[var(--text-secondary)]">
                        Sign in with your Gmail &amp; password to leave a reply on this project.
                      </p>
                      <Button size="sm" onClick={onOpenAccount}>
                        Sign in
                      </Button>
                    </div>
                  )}

                  {loadingComments ? (
                    <div className="flex flex-col gap-3">
                      <Skeleton className="h-16 w-full" />
                      <Skeleton className="h-16 w-full" />
                    </div>
                  ) : rootComments.length === 0 ? (
                    <EmptyState
                      icon={<MessageSquare className="w-7 h-7" />}
                      title="No replies yet"
                      description="Be the first to ask a question or share feedback on this build."
                    />
                  ) : (
                    <div className="flex flex-col gap-4">
                      {rootComments.map((comment) => {
                        const childReplies = repliesByParent.get(comment.id) ?? [];
                        const canDelete = isStaff || user?.uid === comment.authorUid;
                        return (
                          <div
                            key={comment.id}
                            className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                                <span className="font-semibold text-[var(--text-primary)]">
                                  {comment.authorName}
                                </span>
                                {comment.authorRole !== 'visitor' && (
                                  <span className="text-[var(--accent)] capitalize">
                                    · {comment.authorRole}
                                  </span>
                                )}
                                {comment.createdAtMs ? (
                                  <span className="text-[var(--text-muted)] tabular-nums">
                                    · {new Date(comment.createdAtMs).toLocaleDateString()}
                                  </span>
                                ) : null}
                              </div>
                              <div className="flex items-center gap-1">
                                {user && (
                                  <button
                                    type="button"
                                    onClick={() => setReplyTarget(comment)}
                                    className="px-2 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer"
                                  >
                                    Reply
                                  </button>
                                )}
                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteComment(comment.id)}
                                    aria-label="Delete reply"
                                    className="p-1 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)] whitespace-pre-line">
                              {comment.message}
                            </p>

                            {childReplies.length > 0 && (
                              <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] flex flex-col gap-3 pl-4 sm:pl-6">
                                {childReplies.map((reply) => {
                                  const canDeleteReply = isStaff || user?.uid === reply.authorUid;
                                  return (
                                    <div key={reply.id} className="flex items-start gap-2">
                                      <CornerDownRight className="w-3.5 h-3.5 text-[var(--text-muted)] mt-1 shrink-0" aria-hidden="true" />
                                      <div className="flex-1 min-w-0">
                                        <div className="flex items-center justify-between gap-2 text-xs">
                                          <div className="flex items-center gap-2">
                                            <span className="font-semibold text-[var(--text-primary)]">
                                              {reply.authorName}
                                            </span>
                                            {reply.authorRole !== 'visitor' && (
                                              <span className="text-[var(--accent)] capitalize">
                                                · {reply.authorRole}
                                              </span>
                                            )}
                                          </div>
                                          {canDeleteReply && (
                                            <button
                                              type="button"
                                              onClick={() => void handleDeleteComment(reply.id)}
                                              aria-label="Delete nested reply"
                                              className="p-1 text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                                            >
                                              <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                          )}
                                        </div>
                                        <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)] whitespace-pre-line">
                                          {reply.message}
                                        </p>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {tab === 'feedback' && (
                <div className="max-w-xl">
                  <p className="text-sm leading-relaxed text-[var(--text-secondary)] mb-5">
                    Send a private suggestion, bug report, or direct message about{' '}
                    <strong className="text-[var(--text-primary)]">{project.name}</strong> to the
                    NOVA team inbox. Only team members and owners can read it.
                  </p>
                  {!user ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)]">
                      <p className="text-sm text-[var(--text-secondary)]">
                        Sign in with your Gmail &amp; password so the team can reply directly to your note.
                      </p>
                      <Button size="sm" onClick={onOpenAccount}>
                        Sign in
                      </Button>
                    </div>
                  ) : (
                    <form onSubmit={(e) => void handleSendFeedback(e)} className="flex flex-col gap-4">
                      {fbError && <ErrorBanner title="Cannot submit" message={fbError} />}
                      <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--surface-elevated)] w-fit">
                        {(['feedback', 'suggestion', 'bug'] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setFbType(t)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize cursor-pointer transition-colors ${
                              fbType === t
                                ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-sm'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                      <Input
                        label="Subject"
                        value={fbSubject}
                        onChange={(e) => setFbSubject(e.target.value)}
                        placeholder="Short summary of your note or issue"
                        maxLength={160}
                        required
                      />
                      <Textarea
                        label="Private message"
                        rows={5}
                        value={fbMessage}
                        onChange={(e) => setFbMessage(e.target.value)}
                        placeholder="Include reproduction steps, feature ideas, or questions…"
                        maxLength={4000}
                        required
                      />
                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          loading={fbSending}
                          iconLeft={<Send className="w-4 h-4" />}
                        >
                          Send to Team Inbox
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
