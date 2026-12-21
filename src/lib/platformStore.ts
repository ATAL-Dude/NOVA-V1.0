import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  isBootstrappedOwnerEmail,
  isValidHttpUrl,
  isValidImageSource,
  parseGitHubUsername,
  sanitizeId,
  type UserAccessLevel,
} from '../types/overview';
import {
  CHAT_CHANNELS,
  DEFAULT_SITE_SETTINGS,
  SEED_PROJECTS,
  SEED_RELEASES,
  SEED_TEAM_MEMBERS,
  type AuditLogEntry,
  type ChatMessage,
  type FeedbackItem,
  type FeedbackStatus,
  type FeedbackType,
  type LoginEvent,
  type LoginSeriesPoint,
  type ProjectCodeFile,
  type ProjectItem,
  type ReleaseCategory,
  type ReleaseEntry,
  type SiteSettings,
  type TeamMemberProfile,
  type TeamUserRecord,
  type UserPresence,
  type WorkComment,
} from '../types/platform';
import { isValidAccentPreset } from './accentTheme';
import { db, handleFirestoreError, OperationType } from './firebase';

function toMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  if (typeof val === 'number') return val;
  return 0;
}

function makeDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return sanitizeId(`${prefix}_${Date.now().toString(36)}_${rand}`);
}

export async function logAuditEvent(user: User, action: string, target: string): Promise<void> {
  const id = makeDocId('aud');
  try {
    await setDoc(doc(db, 'audit_log', id), {
      actorUid: user.uid,
      actorName: (user.displayName || user.email || 'Team Member').slice(0, 100),
      action: action.slice(0, 160),
      target: target.slice(0, 160),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

export async function recordLoginEvent(
  user: User,
  role: UserAccessLevel,
  method: 'google' | 'passcode'
): Promise<void> {
  if (!user.emailVerified) return;
  const id = makeDocId('log');
  try {
    await setDoc(doc(db, 'login_events', id), {
      uid: user.uid,
      displayName: (user.displayName || user.email || 'User').slice(0, 100),
      role: role === 'owner' ? 'owner' : role === 'member' ? 'member' : 'visitor',
      method,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Login event write skipped:', err);
  }
}

// ---------- TEAM DIRECTORY & GITHUB SYNC ----------
export async function fetchTeamMembers(
  includeHidden = false,
  authToken?: string | null
): Promise<TeamMemberProfile[]> {
  try {
    const qs = includeHidden ? '?includeHidden=true' : '';
    const res = await fetch(`/api/team${qs}`, {
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
    });
    if (res.ok) {
      const data = (await res.json()) as { members?: TeamMemberProfile[] };
      if (Array.isArray(data.members) && data.members.length > 0) {
        return data.members.map((m) => ({ ...m, isSeed: false })).sort((a, b) => a.order - b.order);
      }
    }
  } catch {
    // Fall through to Firestore / seed fallback
  }

  try {
    const col = collection(db, 'team_members');
    const q = includeHidden
      ? query(col, limit(50))
      : query(col, where('visible', '==', true), limit(50));
    const snap = await getDocs(q);
    if (snap.empty) {
      return SEED_TEAM_MEMBERS;
    }
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name ?? ''),
          username: String(data.username ?? ''),
          title: String(data.title ?? ''),
          bio: String(data.bio ?? ''),
          skills: Array.isArray(data.skills) ? data.skills.map(String) : [],
          githubUrl: String(data.githubUrl ?? ''),
          gitUrl: String(data.gitUrl ?? ''),
          websiteUrl: String(data.websiteUrl ?? ''),
          contactEmail: String(data.contactEmail ?? ''),
          avatarUrl: String(data.avatarUrl ?? ''),
          role: data.role === 'owner' ? 'owner' : 'member',
          linkedEmail: String(data.linkedEmail ?? ''),
          visible: Boolean(data.visible),
          order: typeof data.order === 'number' ? data.order : 0,
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
          isSeed: false,
        } satisfies TeamMemberProfile;
      })
      .sort((a, b) => a.order - b.order);
  } catch {
    return SEED_TEAM_MEMBERS;
  }
}

export async function saveTeamMember(
  actor: User | null,
  member: TeamMemberProfile,
  isNew: boolean,
  authToken?: string | null
): Promise<void> {
  const safeId = sanitizeId(member.id || makeDocId('mem'));
  const path = `team_members/${safeId}`;
  const cleanGithub = isValidHttpUrl(member.githubUrl) ? member.githubUrl.trim().slice(0, 512) : '';
  const cleanGit = isValidHttpUrl(member.gitUrl ?? '') ? (member.gitUrl ?? '').trim().slice(0, 512) : '';
  const cleanWebsite = isValidHttpUrl(member.websiteUrl ?? '')
    ? (member.websiteUrl ?? '').trim().slice(0, 512)
    : '';
  const cleanAvatar = isValidImageSource(member.avatarUrl) ? member.avatarUrl.trim() : '';
  const cleanSkills = member.skills
    .map((s) => s.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 12);

  if (authToken) {
    const endpoint = isNew || !member.id ? '/api/team' : `/api/team/${encodeURIComponent(safeId)}`;
    const method = isNew || !member.id ? 'POST' : 'PUT';
    const res = await fetch(endpoint, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        ...member,
        id: safeId,
        githubUrl: cleanGithub,
        gitUrl: cleanGit,
        websiteUrl: cleanWebsite,
        avatarUrl: cleanAvatar,
        skills: cleanSkills,
      }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'Could not save team member.');
    }
    return;
  }

  if (!actor) {
    throw new Error('Please sign in to save team members.');
  }

  const payload = {
    name: (member.name.trim() || 'Team Member').slice(0, 100),
    username: member.username.trim().slice(0, 60),
    title: member.title.trim().slice(0, 100),
    bio: member.bio.trim().slice(0, 1200),
    skills: cleanSkills,
    githubUrl: cleanGithub,
    gitUrl: cleanGit,
    websiteUrl: cleanWebsite,
    contactEmail: member.contactEmail.trim().slice(0, 160),
    avatarUrl: cleanAvatar,
    role: member.role === 'owner' ? 'owner' : 'member',
    linkedEmail: member.linkedEmail.trim().toLowerCase().slice(0, 160),
    visible: member.visible,
    order: member.order,
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew || member.isSeed || !member.createdAt) {
      await setDoc(doc(db, 'team_members', safeId), {
        ...payload,
        createdAt: serverTimestamp(),
      });
      await logAuditEvent(actor, 'Saved team member', member.name || safeId);
    } else {
      await updateDoc(doc(db, 'team_members', safeId), payload);
      await logAuditEvent(actor, 'Updated team member', member.name || safeId);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteTeamMember(
  actor: User | null,
  member: TeamMemberProfile,
  authToken?: string | null
): Promise<void> {
  if (member.isSeed) return;
  const safeId = sanitizeId(member.id);

  if (authToken) {
    const res = await fetch(`/api/team/${encodeURIComponent(safeId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'Could not delete team member.');
    }
    return;
  }

  if (!actor) {
    throw new Error('Please sign in to remove team members.');
  }

  try {
    await deleteDoc(doc(db, 'team_members', safeId));
    await logAuditEvent(actor, 'Removed team member', member.name || safeId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `team_members/${safeId}`);
  }
}

export interface GitHubSyncedProfile {
  username: string;
  name: string;
  bio: string;
  avatarUrl: string;
  githubUrl: string;
  skills: string[];
}

export async function fetchGitHubUserProfile(urlOrHandle: string): Promise<GitHubSyncedProfile | null> {
  const username = parseGitHubUsername(urlOrHandle);
  if (!username) return null;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5500);
  try {
    const [userRes, reposRes] = await Promise.all([
      fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: controller.signal,
      }),
      fetch(`https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=updated&per_page=8`, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: controller.signal,
      }).catch(() => null),
    ]);

    if (!userRes.ok) return null;
    const u = (await userRes.json()) as {
      login?: string;
      name?: string | null;
      bio?: string | null;
      avatar_url?: string;
      html_url?: string;
    };

    const langSet = new Set<string>();
    if (reposRes && reposRes.ok) {
      const repos = (await reposRes.json()) as Array<{ language?: string | null }>;
      for (const r of repos) {
        if (r.language && langSet.size < 6) {
          langSet.add(r.language);
        }
      }
    }

    return {
      username: (u.login || username).slice(0, 60),
      name: (u.name || u.login || '').slice(0, 100),
      bio: (u.bio || '').slice(0, 600),
      avatarUrl: u.avatar_url && isValidImageSource(u.avatar_url) ? u.avatar_url : '',
      githubUrl: u.html_url || `https://github.com/${username}`,
      skills: Array.from(langSet),
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

// ---------- PROJECTS SHOWCASE (MULTI-FILE CODE TABS & UPVOTES) ----------
function normalizeCodeFiles(raw: unknown): ProjectCodeFile[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned = raw
    .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
    .slice(0, 8)
    .map((f, i) => ({
      name: String(f.name ?? `snippet_${i + 1}.ts`).trim().slice(0, 80) || `snippet_${i + 1}.ts`,
      language: String(f.language ?? 'typescript').trim().slice(0, 40) || 'typescript',
      code: String(f.code ?? '').slice(0, 20000),
    }));
  return cleaned.length > 0 ? cleaned : undefined;
}

export async function fetchProjects(
  includeDrafts = false,
  authToken?: string | null
): Promise<ProjectItem[]> {
  try {
    const qs = includeDrafts ? '?includeDrafts=true' : '';
    const res = await fetch(`/api/projects${qs}`, {
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
    });
    if (res.ok) {
      const data = (await res.json()) as { projects?: ProjectItem[] };
      if (Array.isArray(data.projects) && data.projects.length > 0) {
        return data.projects.map((p) => ({
          ...p,
          coverImage: String(p.coverImage ?? ''),
          codeFiles: normalizeCodeFiles(p.codeFiles),
          isSeed: false,
        }));
      }
    }
  } catch {
    // Fall through to Firestore / seed fallback
  }

  try {
    const col = collection(db, 'projects');
    const q = includeDrafts
      ? query(col, limit(60))
      : query(col, where('published', '==', true), limit(60));
    const snap = await getDocs(q);
    if (snap.empty) {
      return SEED_PROJECTS;
    }
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name ?? ''),
        summary: String(data.summary ?? ''),
        description: String(data.description ?? ''),
        category: data.category ?? 'Hardware',
        status: data.status ?? 'Prototype',
        technologies: Array.isArray(data.technologies) ? data.technologies.map(String) : [],
        coverImage: String(data.coverImage ?? ''),
        githubUrl: String(data.githubUrl ?? ''),
        demoUrl: String(data.demoUrl ?? ''),
        docsUrl: String(data.docsUrl ?? ''),
        codeSnippet: String(data.codeSnippet ?? ''),
        codeLanguage: String(data.codeLanguage ?? 'typescript'),
        codeFiles: normalizeCodeFiles(data.codeFiles),
        published: Boolean(data.published),
        authorUid: String(data.authorUid ?? ''),
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        isSeed: false,
      } satisfies ProjectItem;
    });
  } catch {
    return SEED_PROJECTS;
  }
}

export async function saveProject(
  actor: User | null,
  project: ProjectItem,
  isNew: boolean,
  authToken?: string | null
): Promise<void> {
  const safeId = sanitizeId(project.id || makeDocId('proj'));
  const path = `projects/${safeId}`;
  const cleanTech = project.technologies
    .map((t) => t.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 12);

  const cleanFiles = normalizeCodeFiles(project.codeFiles) ?? [];
  const primaryCode = cleanFiles[0]?.code ?? project.codeSnippet ?? '';
  const primaryLang = cleanFiles[0]?.language ?? project.codeLanguage ?? 'typescript';
  const cleanCover = project.coverImage.trim() && isValidImageSource(project.coverImage)
    ? project.coverImage.trim()
    : '';
  const cleanGithub = isValidHttpUrl(project.githubUrl) ? project.githubUrl.trim().slice(0, 512) : '';
  const cleanDemo = isValidHttpUrl(project.demoUrl) ? project.demoUrl.trim().slice(0, 512) : '';
  const cleanDocs = isValidHttpUrl(project.docsUrl) ? project.docsUrl.trim().slice(0, 512) : '';

  if (authToken) {
    const endpoint = isNew || !project.id ? '/api/projects' : `/api/projects/${encodeURIComponent(safeId)}`;
    const method = isNew || !project.id ? 'POST' : 'PUT';
    const res = await fetch(endpoint, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        id: safeId,
        name: (project.name.trim() || 'Untitled Project').slice(0, 120),
        summary: project.summary.trim().slice(0, 320),
        description: project.description.trim().slice(0, 12000),
        category: project.category,
        status: project.status,
        technologies: cleanTech,
        coverImage: cleanCover,
        githubUrl: cleanGithub,
        demoUrl: cleanDemo,
        docsUrl: cleanDocs,
        codeSnippet: primaryCode.slice(0, 20000),
        codeLanguage: primaryLang.slice(0, 40),
        codeFiles: cleanFiles,
        published: project.published,
      }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'Could not save project.');
    }
    return;
  }

  if (!actor) {
    throw new Error('Please sign in to save projects.');
  }

  const payload = {
    name: (project.name.trim() || 'Untitled Project').slice(0, 120),
    summary: project.summary.trim().slice(0, 320),
    description: project.description.trim().slice(0, 12000),
    category: project.category,
    status: project.status,
    technologies: cleanTech,
    coverImage: cleanCover,
    githubUrl: cleanGithub,
    demoUrl: cleanDemo,
    docsUrl: cleanDocs,
    codeSnippet: primaryCode.slice(0, 20000),
    codeLanguage: primaryLang.slice(0, 40),
    codeFiles: cleanFiles,
    published: project.published,
    authorUid: actor.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew || project.isSeed || !project.createdAt) {
      await setDoc(doc(db, 'projects', safeId), {
        ...payload,
        createdAt: serverTimestamp(),
      });
      await logAuditEvent(actor, 'Created project', payload.name);
    } else {
      await updateDoc(doc(db, 'projects', safeId), payload);
      await logAuditEvent(actor, 'Updated project', payload.name);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteProject(
  actor: User | null,
  project: ProjectItem,
  authToken?: string | null
): Promise<void> {
  if (project.isSeed) return;
  const safeId = sanitizeId(project.id);

  if (authToken) {
    const res = await fetch(`/api/projects/${encodeURIComponent(safeId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'Could not delete project.');
    }
    return;
  }

  if (!actor) {
    throw new Error('Please sign in to delete projects.');
  }

  try {
    await deleteDoc(doc(db, 'projects', safeId));
    await logAuditEvent(actor, 'Deleted project', project.name || safeId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `projects/${safeId}`);
  }
}

export async function fetchProjectUpvotes(currentUid?: string | null): Promise<{
  counts: Record<string, number>;
  userVotedIds: Set<string>;
}> {
  const counts: Record<string, number> = {};
  const userVotedIds = new Set<string>();
  try {
    const snap = await getDocs(query(collection(db, 'project_upvotes'), limit(350)));
    for (const d of snap.docs) {
      const data = d.data();
      const pid = String(data.projectId ?? '');
      const uid = String(data.userUid ?? '');
      if (!pid) continue;
      counts[pid] = (counts[pid] ?? 0) + 1;
      if (currentUid && uid === currentUid) {
        userVotedIds.add(pid);
      }
    }
  } catch {
    // Graceful empty upvote counts if unavailable
  }
  return { counts, userVotedIds };
}

export async function toggleProjectUpvote(
  user: User,
  projectId: string,
  currentlyVoted: boolean
): Promise<void> {
  const safePid = sanitizeId(projectId);
  const safeUid = sanitizeId(user.uid);
  const voteId = sanitizeId(`${safePid}_${safeUid}`);
  const refDoc = doc(db, 'project_upvotes', voteId);
  try {
    if (currentlyVoted) {
      await deleteDoc(refDoc);
    } else {
      await setDoc(refDoc, {
        projectId: safePid,
        userUid: user.uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `project_upvotes/${voteId}`);
  }
}

// ---------- RELEASES & ENGINEERING CHANGELOG ----------
export async function fetchReleases(
  includeDrafts = false,
  authToken?: string | null
): Promise<ReleaseEntry[]> {
  try {
    const qs = includeDrafts ? '?includeDrafts=true' : '';
    const res = await fetch(`/api/releases${qs}`, {
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
    });
    if (res.ok) {
      const data = (await res.json()) as { releases?: ReleaseEntry[] };
      if (Array.isArray(data.releases) && data.releases.length > 0) {
        return data.releases
          .map((r) => ({ ...r, isSeed: false }))
          .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
      }
    }
  } catch {
    // Fall through to Firestore / seed fallback
  }

  try {
    const col = collection(db, 'releases');
    const q = includeDrafts
      ? query(col, limit(80))
      : query(col, where('published', '==', true), limit(80));
    const snap = await getDocs(q);
    if (snap.empty) {
      return SEED_RELEASES;
    }
    return snap.docs
      .map((d) => {
        const data = d.data();
        const cat = data.category;
        const safeCat: ReleaseCategory =
          cat === 'Hardware' || cat === 'Firmware' || cat === 'Fix' || cat === 'Announcement'
            ? cat
            : 'Release';
        return {
          id: d.id,
          version: String(data.version ?? 'v1.0.0'),
          title: String(data.title ?? ''),
          summary: String(data.summary ?? ''),
          category: safeCat,
          projectId: String(data.projectId ?? ''),
          projectName: String(data.projectName ?? ''),
          published: Boolean(data.published),
          authorUid: String(data.authorUid ?? ''),
          authorName: String(data.authorName ?? 'NOVA Team'),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
          createdAtMs: toMillis(data.createdAt),
          isSeed: false,
        } satisfies ReleaseEntry;
      })
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
  } catch {
    return SEED_RELEASES;
  }
}

export async function saveRelease(
  actor: User | null,
  release: ReleaseEntry,
  isNew: boolean,
  authToken?: string | null
): Promise<void> {
  const safeId = sanitizeId(release.id || makeDocId('rel'));
  const path = `releases/${safeId}`;

  if (authToken) {
    const endpoint = isNew || !release.id ? '/api/releases' : `/api/releases/${encodeURIComponent(safeId)}`;
    const method = isNew || !release.id ? 'POST' : 'PUT';
    const res = await fetch(endpoint, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        ...release,
        id: safeId,
        projectId: release.projectId ? sanitizeId(release.projectId) : '',
      }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'Could not save release note.');
    }
    return;
  }

  if (!actor) {
    throw new Error('Please sign in to save release notes.');
  }

  const payload = {
    version: (release.version.trim() || 'v1.0.0').slice(0, 40),
    title: (release.title.trim() || 'Engineering Update').slice(0, 140),
    summary: (release.summary.trim() || 'Updated release notes.').slice(0, 2000),
    category: release.category,
    projectId: release.projectId ? sanitizeId(release.projectId) : '',
    projectName: release.projectName.trim().slice(0, 120),
    published: release.published,
    authorUid: actor.uid,
    authorName: (actor.displayName || actor.email?.split('@')[0] || 'NOVA Team').slice(0, 100),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew || release.isSeed || !release.createdAt) {
      await setDoc(doc(db, 'releases', safeId), {
        ...payload,
        createdAt: serverTimestamp(),
      });
      await logAuditEvent(actor, `Published release ${payload.version}`, payload.title);
    } else {
      await updateDoc(doc(db, 'releases', safeId), payload);
      await logAuditEvent(actor, `Updated release ${payload.version}`, payload.title);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteRelease(
  actor: User | null,
  release: ReleaseEntry,
  authToken?: string | null
): Promise<void> {
  if (release.isSeed) return;
  const safeId = sanitizeId(release.id);

  if (authToken) {
    const res = await fetch(`/api/releases/${encodeURIComponent(safeId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'Could not delete release note.');
    }
    return;
  }

  if (!actor) {
    throw new Error('Please sign in to delete release notes.');
  }

  try {
    await deleteDoc(doc(db, 'releases', safeId));
    await logAuditEvent(actor, 'Deleted release', release.title || safeId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `releases/${safeId}`);
  }
}

// ---------- PUBLIC WORK COMMENTS / REPLIES ----------
export async function fetchWorkComments(projectId: string): Promise<WorkComment[]> {
  try {
    const q = query(
      collection(db, 'work_comments'),
      where('projectId', '==', projectId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          projectId: String(data.projectId ?? ''),
          parentId: String(data.parentId ?? ''),
          authorUid: String(data.authorUid ?? ''),
          authorName: String(data.authorName ?? 'Visitor'),
          authorRole: data.authorRole === 'owner' ? 'owner' : data.authorRole === 'member' ? 'member' : 'visitor',
          message: String(data.message ?? ''),
          createdAt: data.createdAt,
          createdAtMs: toMillis(data.createdAt),
        } satisfies WorkComment;
      })
      .sort((a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0));
  } catch {
    return [];
  }
}

export async function postWorkComment(params: {
  user: User;
  accessLevel: UserAccessLevel;
  projectId: string;
  parentId?: string;
  message: string;
}): Promise<void> {
  const id = makeDocId('cmt');
  const role = params.accessLevel === 'owner' ? 'owner' : params.accessLevel === 'member' ? 'member' : 'visitor';
  try {
    await setDoc(doc(db, 'work_comments', id), {
      projectId: sanitizeId(params.projectId),
      parentId: params.parentId ? sanitizeId(params.parentId) : '',
      authorUid: params.user.uid,
      authorName: (params.user.displayName || params.user.email?.split('@')[0] || 'Visitor').slice(0, 100),
      authorRole: role,
      message: params.message.trim().slice(0, 2000),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `work_comments/${id}`);
  }
}

export async function deleteWorkComment(commentId: string): Promise<void> {
  const safeId = sanitizeId(commentId);
  try {
    await deleteDoc(doc(db, 'work_comments', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `work_comments/${safeId}`);
  }
}

// ---------- PRIVATE FEEDBACK INBOX ----------
export async function submitFeedback(params: {
  user: User;
  type: FeedbackType;
  projectName: string;
  subject: string;
  message: string;
}): Promise<void> {
  const id = makeDocId('fb');
  try {
    await setDoc(doc(db, 'feedback', id), {
      type: params.type,
      projectName: params.projectName.trim().slice(0, 120),
      subject: params.subject.trim().slice(0, 160),
      message: params.message.trim().slice(0, 4000),
      senderUid: params.user.uid,
      senderName: (params.user.displayName || params.user.email?.split('@')[0] || 'User').slice(0, 100),
      senderEmail: (params.user.email || '').slice(0, 160),
      status: 'New',
      reply: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `feedback/${id}`);
  }
}

export async function fetchFeedbackInbox(): Promise<FeedbackItem[]> {
  try {
    const q = query(collection(db, 'feedback'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          type: data.type === 'bug' ? 'bug' : data.type === 'suggestion' ? 'suggestion' : 'feedback',
          projectName: String(data.projectName ?? ''),
          subject: String(data.subject ?? ''),
          message: String(data.message ?? ''),
          senderUid: String(data.senderUid ?? ''),
          senderName: String(data.senderName ?? ''),
          senderEmail: String(data.senderEmail ?? ''),
          status: (data.status ?? 'New') as FeedbackStatus,
          reply: String(data.reply ?? ''),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
          createdAtMs: toMillis(data.createdAt),
        } satisfies FeedbackItem;
      })
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'feedback');
  }
}

export async function updateFeedbackStatus(
  actor: User,
  feedbackId: string,
  status: FeedbackStatus,
  reply: string
): Promise<void> {
  const safeId = sanitizeId(feedbackId);
  try {
    await updateDoc(doc(db, 'feedback', safeId), {
      status,
      reply: reply.trim().slice(0, 2000),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent(actor, `Updated feedback (${status})`, safeId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `feedback/${safeId}`);
  }
}

// ---------- REAL-TIME PRESENCE ----------
const ONLINE_WINDOW_MS = 90_000;

export function isPresenceOnline(presence: UserPresence | undefined, nowMs = Date.now()): boolean {
  if (!presence || presence.status !== 'online' || !presence.lastActiveAtMs) return false;
  return nowMs - presence.lastActiveAtMs <= ONLINE_WINDOW_MS;
}

export async function upsertPresence(
  user: User,
  accessLevel: UserAccessLevel,
  status: 'online' | 'offline',
  typingIn = ''
): Promise<void> {
  if (!user.emailVerified) return;
  const safeUid = sanitizeId(user.uid);
  const mappedRole: 'owner' | 'member' | 'visitor' =
    accessLevel === 'owner' ? 'owner' : accessLevel === 'member' ? 'member' : 'visitor';
  try {
    await setDoc(doc(db, 'presence', safeUid), {
      uid: user.uid,
      displayName: (user.displayName || user.email?.split('@')[0] || 'NOVA User').slice(0, 120),
      role: mappedRole,
      status,
      typingIn: typingIn.slice(0, 128),
      lastActiveAt: serverTimestamp(),
      typingAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking presence update
  }
}

export function subscribeTeamPresence(
  onUpdate: (items: UserPresence[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'presence'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid ?? d.id),
          displayName: String(data.displayName ?? 'User'),
          role: data.role === 'owner' ? 'owner' : data.role === 'member' ? 'member' : 'visitor',
          status: data.status === 'online' ? 'online' : 'offline',
          typingIn: String(data.typingIn ?? ''),
          lastActiveAtMs: toMillis(data.lastActiveAt),
          typingAtMs: toMillis(data.typingAt),
        } satisfies UserPresence;
      });
      onUpdate(items);
    },
    (err) => {
      onError?.(err);
    }
  );
}

// ---------- REAL-TIME TEAM CHAT (CHANNELS + 1-ON-1 DMs, TEXT + EMOJI ONLY) & UNREAD COUNTERS ----------
export function getDmChannelId(uidA: string, uidB: string): string {
  const sorted = [sanitizeId(uidA), sanitizeId(uidB)].sort();
  return `dm_${sorted[0]}_${sorted[1]}`.slice(0, 128);
}

function normalizeReactionsMap(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, string[]> = {};
  for (const [emoji, list] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(list)) {
      result[emoji] = list.map(String).filter(Boolean).slice(0, 30);
    }
  }
  return result;
}

export function subscribeUnreadWorkspaceCounts(
  currentUid: string,
  onUpdate: (counts: { unreadChat: number; unreadByRoom: Record<string, number> }) => void
): Unsubscribe {
  const channelNames = CHAT_CHANNELS.map((c) => c.id);
  const channelUnread = new Map<string, number>();
  const dmUnread = new Map<string, number>();

  const emit = () => {
    const unreadByRoom: Record<string, number> = {};
    let unreadChat = 0;
    for (const [room, count] of [...channelUnread.entries(), ...dmUnread.entries()]) {
      if (count > 0) {
        unreadByRoom[room] = count;
        unreadChat += count;
      }
    }
    onUpdate({ unreadChat, unreadByRoom });
  };

  const qChannels = query(
    collection(db, 'chat_messages'),
    where('channel', 'in', channelNames),
    limit(200)
  );
  const qDms = query(
    collection(db, 'chat_messages'),
    where('participants', 'array-contains', currentUid),
    limit(150)
  );

  const unsubChannels = onSnapshot(
    qChannels,
    (snap) => {
      channelUnread.clear();
      for (const d of snap.docs) {
        const data = d.data();
        const ch = String(data.channel ?? '');
        const sender = String(data.senderUid ?? '');
        const readBy = Array.isArray(data.readBy) ? data.readBy.map(String) : [];
        if (ch && sender !== currentUid && !readBy.includes(currentUid)) {
          channelUnread.set(ch, (channelUnread.get(ch) ?? 0) + 1);
        }
      }
      emit();
    },
    () => {}
  );

  const unsubDms = onSnapshot(
    qDms,
    (snap) => {
      dmUnread.clear();
      for (const d of snap.docs) {
        const data = d.data();
        const ch = String(data.channel ?? '');
        const sender = String(data.senderUid ?? '');
        const readBy = Array.isArray(data.readBy) ? data.readBy.map(String) : [];
        if (ch && sender !== currentUid && !readBy.includes(currentUid)) {
          dmUnread.set(ch, (dmUnread.get(ch) ?? 0) + 1);
        }
      }
      emit();
    },
    () => {}
  );

  return () => {
    unsubChannels();
    unsubDms();
  };
}

export function subscribeChatRoom(
  roomId: string,
  currentUid: string,
  onMessages: (messages: ChatMessage[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const isDm = roomId.startsWith('dm_');
  const q = isDm
    ? query(
        collection(db, 'chat_messages'),
        where('participants', 'array-contains', currentUid),
        limit(160)
      )
    : query(
        collection(db, 'chat_messages'),
        where('channel', '==', roomId),
        limit(120)
      );

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            channel: String(data.channel ?? 'general'),
            participants: Array.isArray(data.participants) ? data.participants.map(String) : [],
            senderUid: String(data.senderUid ?? ''),
            senderName: String(data.senderName ?? 'Member'),
            senderRole: data.senderRole === 'owner' ? 'owner' : 'member',
            text: String(data.text ?? ''),
            replyToId: String(data.replyToId ?? ''),
            replyToSnippet: String(data.replyToSnippet ?? ''),
            reactions: normalizeReactionsMap(data.reactions),
            pinned: Boolean(data.pinned),
            readBy: Array.isArray(data.readBy) ? data.readBy.map(String) : [],
            createdAt: data.createdAt,
            createdAtMs: toMillis(data.createdAt),
          } satisfies ChatMessage;
        })
        .filter((msg) => (isDm ? msg.channel === roomId : true))
        .sort((a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0));
      onMessages(items);
    },
    (error) => {
      onError(error);
    }
  );
}

export async function sendChatMessage(params: {
  user: User;
  accessLevel: 'owner' | 'member';
  channel: string;
  participants?: string[];
  text: string;
  replyToId?: string;
  replyToSnippet?: string;
}): Promise<void> {
  const id = makeDocId('msg');
  const cleanParticipants = Array.isArray(params.participants)
    ? Array.from(new Set(params.participants.map((p) => sanitizeId(p)))).slice(0, 2)
    : [];
  try {
    await setDoc(doc(db, 'chat_messages', id), {
      channel: params.channel.slice(0, 128),
      participants: cleanParticipants,
      senderUid: params.user.uid,
      senderName: (params.user.displayName || params.user.email?.split('@')[0] || 'Member').slice(0, 100),
      senderRole: params.accessLevel,
      text: params.text.trim().slice(0, 2000),
      replyToId: params.replyToId ? sanitizeId(params.replyToId) : '',
      replyToSnippet: (params.replyToSnippet ?? '').slice(0, 160),
      reactions: {},
      pinned: false,
      readBy: [params.user.uid],
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `chat_messages/${id}`);
  }
}

export async function toggleChatReaction(
  message: ChatMessage,
  emoji: string,
  uid: string
): Promise<void> {
  const safeId = sanitizeId(message.id);
  const currentMap: Record<string, string[]> = { ...message.reactions };
  const existingUsers = currentMap[emoji] ?? [];
  const nextUsers = existingUsers.includes(uid)
    ? existingUsers.filter((id) => id !== uid)
    : [...existingUsers, uid].slice(0, 30);
  if (nextUsers.length === 0) {
    delete currentMap[emoji];
  } else {
    currentMap[emoji] = nextUsers;
  }
  try {
    await updateDoc(doc(db, 'chat_messages', safeId), {
      participants: message.participants ?? [],
      reactions: currentMap,
      pinned: Boolean(message.pinned),
      readBy: message.readBy?.length ? message.readBy : [message.senderUid],
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chat_messages/${safeId}`);
  }
}

export async function toggleChatPin(message: ChatMessage): Promise<void> {
  const safeId = sanitizeId(message.id);
  try {
    await updateDoc(doc(db, 'chat_messages', safeId), {
      participants: message.participants ?? [],
      reactions: message.reactions ?? {},
      pinned: !message.pinned,
      readBy: message.readBy?.length ? message.readBy : [message.senderUid],
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `chat_messages/${safeId}`);
  }
}

export async function markMessagesRead(messages: ChatMessage[], uid: string): Promise<void> {
  const unread = messages.filter(
    (m) => m.senderUid !== uid && !(m.readBy ?? []).includes(uid)
  );
  if (unread.length === 0) return;
  const targets = unread.slice(-15);
  await Promise.all(
    targets.map((m) => {
      const safeId = sanitizeId(m.id);
      const nextRead = Array.from(new Set([...(m.readBy ?? []), uid])).slice(0, 30);
      return updateDoc(doc(db, 'chat_messages', safeId), {
        participants: m.participants ?? [],
        reactions: m.reactions ?? {},
        pinned: Boolean(m.pinned),
        readBy: nextRead,
      }).catch(() => {});
    })
  );
}

export async function deleteChatMessage(messageId: string): Promise<void> {
  const safeId = sanitizeId(messageId);
  try {
    await deleteDoc(doc(db, 'chat_messages', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `chat_messages/${safeId}`);
  }
}

// ---------- ALL USERS & ROLE PROMOTION DIRECTORY ----------
export async function fetchAllUsersDirectory(): Promise<TeamUserRecord[]> {
  const [rolesSnap, presenceSnap, loginsSnap] = await Promise.all([
    getDocs(query(collection(db, 'roles'), limit(120))).catch(() => null),
    getDocs(query(collection(db, 'presence'), limit(120))).catch(() => null),
    getDocs(query(collection(db, 'login_events'), limit(200))).catch(() => null),
  ]);

  const map = new Map<string, TeamUserRecord>();
  const nowMs = Date.now();

  if (rolesSnap) {
    for (const d of rolesSnap.docs) {
      const data = d.data();
      const email = String(data.email ?? '').trim().toLowerCase();
      const primary = isBootstrappedOwnerEmail(email);
      map.set(d.id, {
        uid: d.id,
        displayName: String(data.displayName ?? (email.split('@')[0] || 'User')),
        email,
        role: primary ? 'owner' : data.role === 'owner' ? 'owner' : data.role === 'member' ? 'member' : 'visitor',
        online: false,
        lastActiveAtMs: toMillis(data.updatedAt),
        loginCount: 0,
        lastMethod: 'google',
        isPrimaryOwner: primary,
      });
    }
  }

  if (presenceSnap) {
    for (const d of presenceSnap.docs) {
      const data = d.data();
      const p: UserPresence = {
        uid: String(data.uid ?? d.id),
        displayName: String(data.displayName ?? 'User'),
        role: data.role === 'owner' ? 'owner' : data.role === 'member' ? 'member' : 'visitor',
        status: data.status === 'online' ? 'online' : 'offline',
        typingIn: String(data.typingIn ?? ''),
        lastActiveAtMs: toMillis(data.lastActiveAt),
        typingAtMs: toMillis(data.typingAt),
      };
      const existing = map.get(p.uid);
      if (existing) {
        existing.online = isPresenceOnline(p, nowMs);
        existing.lastActiveAtMs = Math.max(existing.lastActiveAtMs, p.lastActiveAtMs ?? 0);
        if (!existing.displayName && p.displayName) existing.displayName = p.displayName;
      } else {
        map.set(p.uid, {
          uid: p.uid,
          displayName: p.displayName,
          email: '',
          role: p.role,
          online: isPresenceOnline(p, nowMs),
          lastActiveAtMs: p.lastActiveAtMs ?? 0,
          loginCount: 0,
          lastMethod: 'google',
          isPrimaryOwner: false,
        });
      }
    }
  }

  if (loginsSnap) {
    for (const d of loginsSnap.docs) {
      const data = d.data();
      const uid = String(data.uid ?? '');
      if (!uid) continue;
      const ts = toMillis(data.createdAt);
      const roleVal = data.role === 'owner' ? 'owner' : data.role === 'member' ? 'member' : 'visitor';
      const existing = map.get(uid);
      if (existing) {
        existing.loginCount += 1;
        if (ts > existing.lastActiveAtMs) {
          existing.lastActiveAtMs = ts;
          existing.lastMethod = data.method === 'passcode' ? 'passcode' : 'google';
        }
      } else {
        map.set(uid, {
          uid,
          displayName: String(data.displayName ?? 'User'),
          email: '',
          role: roleVal,
          online: false,
          lastActiveAtMs: ts,
          loginCount: 1,
          lastMethod: data.method === 'passcode' ? 'passcode' : 'google',
          isPrimaryOwner: false,
        });
      }
    }
  }

  const roleWeight = { owner: 0, member: 1, visitor: 2 } as const;
  return Array.from(map.values()).sort((a, b) => {
    if (a.online !== b.online) return a.online ? -1 : 1;
    if (roleWeight[a.role] !== roleWeight[b.role]) return roleWeight[a.role] - roleWeight[b.role];
    return b.lastActiveAtMs - a.lastActiveAtMs;
  });
}

export async function updateUserRole(params: {
  actor: User;
  targetUid: string;
  displayName: string;
  email: string;
  newRole: 'owner' | 'member' | 'visitor';
}): Promise<void> {
  const safeUid = sanitizeId(params.targetUid);
  const cleanEmail = params.email.trim().toLowerCase().slice(0, 160);
  if (isBootstrappedOwnerEmail(cleanEmail) && params.newRole !== 'owner') {
    throw new Error('Primary co-owners cannot be demoted.');
  }
  const roleRef = doc(db, 'roles', safeUid);
  try {
    const snap = await getDoc(roleRef);
    const safeName = (params.displayName.trim() || cleanEmail.split('@')[0] || 'NOVA User').slice(0, 120);
    if (!snap.exists()) {
      await setDoc(roleRef, {
        role: params.newRole,
        displayName: safeName,
        email: cleanEmail || `${safeUid}@nova.local`,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(roleRef, {
        role: params.newRole,
        displayName: safeName,
        email: snap.data().email || cleanEmail || `${safeUid}@nova.local`,
        updatedAt: serverTimestamp(),
      });
    }
    await logAuditEvent(params.actor, `Changed role to ${params.newRole}`, cleanEmail || safeName);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `roles/${safeUid}`);
  }
}

// ---------- ANALYTICS & AUDIT LOG ----------
export interface AnalyticsSnapshot {
  totalLogins: number;
  uniqueUsers: number;
  ownerLogins: number;
  memberLogins: number;
  visitorLogins: number;
  projectCount: number;
  blockCount: number;
  memberCount: number;
  feedbackTotal: number;
  feedbackOpen: number;
  commentCount: number;
  chatCount: number;
  loginSeries: LoginSeriesPoint[];
  recentLogins: LoginEvent[];
  recentAudit: AuditLogEntry[];
}

function buildLoginSeries(events: LoginEvent[], days = 10): LoginSeriesPoint[] {
  const buckets = new Map<string, LoginSeriesPoint>();
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const dateKey = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    buckets.set(dateKey, { dateKey, label, total: 0, owners: 0, members: 0, visitors: 0 });
  }
  for (const evt of events) {
    if (!evt.createdAtMs) continue;
    const key = new Date(evt.createdAtMs).toISOString().slice(0, 10);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    bucket.total += 1;
    if (evt.role === 'owner') bucket.owners += 1;
    else if (evt.role === 'member') bucket.members += 1;
    else bucket.visitors += 1;
  }
  return Array.from(buckets.values());
}

export async function fetchAnalyticsSnapshot(): Promise<AnalyticsSnapshot> {
  const [loginsSnap, projectsSnap, blocksSnap, membersSnap, feedbackSnap, commentsSnap, chatSnap, auditSnap] =
    await Promise.all([
      getDocs(query(collection(db, 'login_events'), limit(150))).catch(() => null),
      getDocs(query(collection(db, 'projects'), limit(100))).catch(() => null),
      getDocs(query(collection(db, 'pages', 'overview', 'blocks'), where('published', '==', true), limit(100))).catch(() => null),
      getDocs(query(collection(db, 'team_members'), limit(50))).catch(() => null),
      getDocs(query(collection(db, 'feedback'), limit(150))).catch(() => null),
      getDocs(query(collection(db, 'work_comments'), limit(150))).catch(() => null),
      getDocs(query(collection(db, 'chat_messages'), limit(200))).catch(() => null),
      getDocs(query(collection(db, 'audit_log'), limit(100))).catch(() => null),
    ]);

  const recentLogins: LoginEvent[] = loginsSnap
    ? loginsSnap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            uid: String(data.uid ?? ''),
            displayName: String(data.displayName ?? 'User'),
            role: data.role === 'owner' ? 'owner' : data.role === 'member' ? 'member' : 'visitor',
            method: data.method === 'passcode' ? 'passcode' : 'google',
            createdAtMs: toMillis(data.createdAt),
          } satisfies LoginEvent;
        })
        .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0))
    : [];

  const uniqueUids = new Set(recentLogins.map((l) => l.uid));
  const recentAudit: AuditLogEntry[] = auditSnap
    ? auditSnap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            actorUid: String(data.actorUid ?? ''),
            actorName: String(data.actorName ?? 'Member'),
            action: String(data.action ?? ''),
            target: String(data.target ?? ''),
            createdAtMs: toMillis(data.createdAt),
          } satisfies AuditLogEntry;
        })
        .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0))
    : [];

  const feedbackDocs = feedbackSnap?.docs ?? [];
  const feedbackOpen = feedbackDocs.filter((d) => {
    const st = d.data().status;
    return st === 'New' || st === 'Reviewing' || st === 'Planned';
  }).length;

  return {
    totalLogins: recentLogins.length,
    uniqueUsers: uniqueUids.size,
    ownerLogins: recentLogins.filter((l) => l.role === 'owner').length,
    memberLogins: recentLogins.filter((l) => l.role === 'member').length,
    visitorLogins: recentLogins.filter((l) => l.role === 'visitor').length,
    projectCount: projectsSnap && !projectsSnap.empty ? projectsSnap.size : SEED_PROJECTS.length,
    blockCount: blocksSnap?.size ?? 0,
    memberCount: membersSnap && !membersSnap.empty ? membersSnap.size : SEED_TEAM_MEMBERS.length,
    feedbackTotal: feedbackDocs.length,
    feedbackOpen,
    commentCount: commentsSnap?.size ?? 0,
    chatCount: chatSnap?.size ?? 0,
    loginSeries: buildLoginSeries(recentLogins, 10),
    recentLogins: recentLogins.slice(0, 12),
    recentAudit: recentAudit.slice(0, 15),
  };
}

// ---------- SERVER AUDIT LOG ----------
export async function fetchServerAuditLog(authToken?: string | null): Promise<AuditLogEntry[]> {
  if (!authToken) return [];
  try {
    const res = await fetch('/api/audit', {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { entries?: AuditLogEntry[] };
    return Array.isArray(data.entries) ? data.entries : [];
  } catch {
    return [];
  }
}

// ---------- SITE SETTINGS ----------
export async function fetchSiteSettings(): Promise<SiteSettings> {
  try {
    const res = await fetch('/api/settings');
    if (res.ok) {
      const data = (await res.json()) as { settings?: Partial<SiteSettings> | null };
      if (data.settings && typeof data.settings === 'object') {
        return {
          siteName: String(data.settings.siteName ?? DEFAULT_SITE_SETTINGS.siteName),
          tagline: String(data.settings.tagline ?? DEFAULT_SITE_SETTINGS.tagline),
          githubUrl: String(data.settings.githubUrl ?? DEFAULT_SITE_SETTINGS.githubUrl),
          contactEmail: String(data.settings.contactEmail ?? DEFAULT_SITE_SETTINGS.contactEmail),
          accentPreset: isValidAccentPreset(data.settings.accentPreset)
            ? data.settings.accentPreset
            : DEFAULT_SITE_SETTINGS.accentPreset,
        };
      }
    }
  } catch {
    // Fall through to Firestore / defaults
  }

  try {
    const snap = await getDoc(doc(db, 'settings', 'site'));
    if (!snap.exists()) return DEFAULT_SITE_SETTINGS;
    const data = snap.data();
    return {
      siteName: String(data.siteName ?? DEFAULT_SITE_SETTINGS.siteName),
      tagline: String(data.tagline ?? DEFAULT_SITE_SETTINGS.tagline),
      githubUrl: String(data.githubUrl ?? DEFAULT_SITE_SETTINGS.githubUrl),
      contactEmail: String(data.contactEmail ?? DEFAULT_SITE_SETTINGS.contactEmail),
      accentPreset: isValidAccentPreset(data.accentPreset)
        ? data.accentPreset
        : DEFAULT_SITE_SETTINGS.accentPreset,
    };
  } catch {
    return DEFAULT_SITE_SETTINGS;
  }
}

export async function saveSiteSettings(
  actor: User | null,
  settings: SiteSettings,
  allowAccentUpdate: boolean,
  authToken?: string | null
): Promise<void> {
  if (authToken) {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        siteName: (settings.siteName.trim() || 'NOVA').slice(0, 60),
        tagline: settings.tagline.trim().slice(0, 240),
        githubUrl: isValidHttpUrl(settings.githubUrl) ? settings.githubUrl.trim().slice(0, 512) : '',
        contactEmail: settings.contactEmail.trim().slice(0, 160),
        accentPreset: allowAccentUpdate ? settings.accentPreset : undefined,
      }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'Could not save site settings.');
    }
    return;
  }

  if (!actor) {
    throw new Error('Please sign in to save site settings.');
  }

  try {
    const existingSnap = await getDoc(doc(db, 'settings', 'site')).catch(() => null);
    const existingAccent = existingSnap?.exists() && isValidAccentPreset(existingSnap.data().accentPreset)
      ? existingSnap.data().accentPreset
      : undefined;

    const payload: Record<string, unknown> = {
      siteName: (settings.siteName.trim() || 'NOVA').slice(0, 60),
      tagline: settings.tagline.trim().slice(0, 240),
      githubUrl: isValidHttpUrl(settings.githubUrl) ? settings.githubUrl.trim().slice(0, 512) : '',
      contactEmail: settings.contactEmail.trim().slice(0, 160),
      updatedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    };

    if (allowAccentUpdate && isValidAccentPreset(settings.accentPreset)) {
      payload.accentPreset = settings.accentPreset;
    } else if (existingAccent) {
      payload.accentPreset = existingAccent;
    }

    await setDoc(doc(db, 'settings', 'site'), payload);
    await logAuditEvent(actor, 'Updated site settings', settings.siteName || 'NOVA');
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/site');
  }
}
