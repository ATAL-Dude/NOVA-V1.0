import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  DEFAULT_OVERVIEW_BLOCKS,
  DEFAULT_OVERVIEW_META,
  isBootstrappedOwnerEmail,
  sanitizeId,
  sanitizeMetaForFirestore,
  type OverviewBlock,
  type OverviewPageMeta,
  type UserAccessLevel,
} from '../types/overview';
import { db, handleFirestoreError, OperationType, storage } from './firebase';

const OVERVIEW_DOC_PATH = 'pages/overview';
const BLOCKS_COL_PATH = 'pages/overview/blocks';

export async function resolveUserAccessLevel(user: User | null): Promise<UserAccessLevel> {
  if (!user || !user.emailVerified) {
    return 'public';
  }
  if (isBootstrappedOwnerEmail(user.email)) {
    return 'owner';
  }
  const rolePath = `roles/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'roles', user.uid));
    if (!snap.exists()) return 'public';
    const data = snap.data();
    if (data.role === 'owner') return 'owner';
    if (data.role === 'member') return 'member';
    return 'public';
  } catch (error) {
    console.warn('Role lookup resolved to public view:', rolePath, error);
    return 'public';
  }
}

export async function syncVerifiedUserRoleRecord(
  user: User | null,
  level: UserAccessLevel
): Promise<void> {
  if (!user || !user.emailVerified || !user.email) return;
  const refDoc = doc(db, 'roles', user.uid);
  const displayName = (user.displayName || user.email.split('@')[0] || 'NOVA User').slice(0, 120);
  const email = user.email.trim().toLowerCase().slice(0, 160);
  try {
    const existing = await getDoc(refDoc);
    if (!existing.exists()) {
      const initialRole: 'owner' | 'visitor' = isBootstrappedOwnerEmail(email) ? 'owner' : 'visitor';
      await setDoc(refDoc, {
        role: initialRole,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const current = existing.data();
      const targetRole =
        isBootstrappedOwnerEmail(email)
          ? 'owner'
          : current.role === 'owner' || current.role === 'member' || current.role === 'visitor'
          ? current.role
          : level === 'owner'
          ? 'owner'
          : level === 'member'
          ? 'member'
          : 'visitor';
      if (current.displayName !== displayName || current.role !== targetRole) {
        await updateDoc(refDoc, {
          displayName,
          email: current.email || email,
          role: targetRole,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    console.warn('Non-blocking user role sync skipped:', error);
  }
}

export async function fetchOverviewCanvas(includeDrafts = false): Promise<{
  meta: OverviewPageMeta;
  blocks: OverviewBlock[];
  hasRemoteData: boolean;
}> {
  let meta: OverviewPageMeta = { ...DEFAULT_OVERVIEW_META };
  let hasRemoteMeta = false;

  try {
    const metaSnap = await getDoc(doc(db, 'pages', 'overview'));
    if (metaSnap.exists()) {
      const data = metaSnap.data();
      meta = {
        kicker: typeof data.kicker === 'string' ? data.kicker : DEFAULT_OVERVIEW_META.kicker,
        title: typeof data.title === 'string' ? data.title : DEFAULT_OVERVIEW_META.title,
        subtitle: typeof data.subtitle === 'string' ? data.subtitle : DEFAULT_OVERVIEW_META.subtitle,
        updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : undefined,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      };
      hasRemoteMeta = true;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, OVERVIEW_DOC_PATH);
  }

  let blocks: OverviewBlock[] = [];
  let hasRemoteBlocks = false;
  try {
    const blocksQuery = includeDrafts
      ? query(collection(db, 'pages', 'overview', 'blocks'), limit(80))
      : query(
          collection(db, 'pages', 'overview', 'blocks'),
          where('published', '==', true),
          limit(60)
        );
    const snap = await getDocs(blocksQuery);
    if (!snap.empty) {
      hasRemoteBlocks = true;
      blocks = snap.docs
        .map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            type: data.type,
            order: typeof data.order === 'number' ? data.order : 0,
            content: typeof data.content === 'string' ? data.content : '',
            published: Boolean(data.published),
            meta: (data.meta ?? {}) as OverviewBlock['meta'],
            authorUid: typeof data.authorUid === 'string' ? data.authorUid : undefined,
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
            isNew: false,
          } satisfies OverviewBlock;
        })
        .sort((a, b) => a.order - b.order);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, BLOCKS_COL_PATH);
  }

  const hasRemoteData = hasRemoteMeta || hasRemoteBlocks;
  return {
    meta,
    blocks: hasRemoteBlocks ? blocks : DEFAULT_OVERVIEW_BLOCKS.map((b) => ({ ...b, isNew: true })),
    hasRemoteData,
  };
}

export async function saveOverviewCanvas(params: {
  user: User;
  meta: OverviewPageMeta;
  hasExistingMeta: boolean;
  blocks: OverviewBlock[];
  deletedBlockIds: string[];
}): Promise<void> {
  const { user, meta, hasExistingMeta, blocks, deletedBlockIds } = params;
  const batch = writeBatch(db);
  const overviewRef = doc(db, 'pages', 'overview');

  const safeKicker = meta.kicker.trim().slice(0, 120);
  const safeTitle = (meta.title.trim() || 'NOVA').slice(0, 80);
  const safeSubtitle = meta.subtitle.trim().slice(0, 320);

  if (hasExistingMeta) {
    batch.update(overviewRef, {
      kicker: safeKicker,
      title: safeTitle,
      subtitle: safeSubtitle,
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(overviewRef, {
      kicker: safeKicker,
      title: safeTitle,
      subtitle: safeSubtitle,
      updatedByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const id of deletedBlockIds) {
    const safeId = sanitizeId(id);
    batch.delete(doc(db, 'pages', 'overview', 'blocks', safeId));
  }

  blocks.forEach((block, index) => {
    const safeId = sanitizeId(block.id);
    const blockRef = doc(db, 'pages', 'overview', 'blocks', safeId);
    const cleanMeta = sanitizeMetaForFirestore(block.meta ?? {});
    const safeContent = (block.content ?? '').slice(0, 20000);
    const isPublished = block.published !== false;

    if (block.isNew || !block.createdAt) {
      batch.set(blockRef, {
        type: block.type,
        order: index,
        content: safeContent,
        published: isPublished,
        meta: cleanMeta,
        authorUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(blockRef, {
        type: block.type,
        order: index,
        content: safeContent,
        published: isPublished,
        meta: cleanMeta,
        authorUid: user.uid,
        updatedAt: serverTimestamp(),
      });
    }
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, BLOCKS_COL_PATH);
  }
}

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_DATA_URL_LENGTH = 540000;

async function compressImageToDataUrl(file: File): Promise<string> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode the selected image.'));
      el.src = bitmapUrl;
    });

    const maxEdge = 1280;
    let targetW = img.naturalWidth || 1200;
    let targetH = img.naturalHeight || 800;
    if (targetW > maxEdge || targetH > maxEdge) {
      const scale = Math.min(maxEdge / targetW, maxEdge / targetH);
      targetW = Math.max(1, Math.round(targetW * scale));
      targetH = Math.max(1, Math.round(targetH * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas image compression is unavailable.');
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const candidates = [
      { type: 'image/webp', quality: 0.8 },
      { type: 'image/webp', quality: 0.65 },
      { type: 'image/jpeg', quality: 0.78 },
      { type: 'image/jpeg', quality: 0.58 },
      { type: 'image/jpeg', quality: 0.42 },
    ];

    for (const c of candidates) {
      const url = canvas.toDataURL(c.type, c.quality);
      if (url.length <= MAX_DATA_URL_LENGTH && /^data:image\/(jpeg|png|webp);base64,/.test(url)) {
        return url;
      }
    }

    throw new Error('Image is still too large after compression. Try a smaller photo or paste an HTTPS image URL.');
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export async function uploadOverviewImage(user: User | null, file: File): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Only JPEG, PNG, and WebP images are allowed.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Please choose an image smaller than 10 MB.');
  }

  if (!user) {
    return await compressImageToDataUrl(file);
  }

  try {
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `overview/${user.uid}/${Date.now()}.${ext}`;
    const storageRef = ref(storage, path);
    await uploadBytes(storageRef, file, { contentType: file.type });
    return await getDownloadURL(storageRef);
  } catch {
    return await compressImageToDataUrl(file);
  }
}

export interface GitHubRepoSummary {
  owner: string;
  name: string;
  description: string;
  stars: number;
  language: string;
  url: string;
}

export async function fetchGitHubRepoMetadata(
  owner: string,
  repo: string
): Promise<GitHubRepoSummary | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      {
        headers: { Accept: 'application/vnd.github+json' },
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      owner?: { login?: string };
      name?: string;
      description?: string | null;
      stargazers_count?: number;
      language?: string | null;
      html_url?: string;
    };
    return {
      owner: data.owner?.login ?? owner,
      name: data.name ?? repo,
      description: data.description ?? '',
      stars: typeof data.stargazers_count === 'number' ? data.stargazers_count : 0,
      language: data.language ?? '',
      url: data.html_url ?? `https://github.com/${owner}/${repo}`,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
