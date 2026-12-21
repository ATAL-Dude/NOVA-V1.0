export type BlockType =
  | 'heading'
  | 'text'
  | 'divider'
  | 'link'
  | 'github'
  | 'image'
  | 'code'
  | 'callout'
  | 'checklist'
  | 'list'
  | 'toggle';

export type CalloutTone = 'info' | 'note' | 'warning';
export type ImageAspect = 'wide' | 'standard' | 'square' | 'auto';
export type ListStyle = 'bullet' | 'numbered';
export type UserAccessLevel = 'public' | 'member' | 'owner';

export interface BlockChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface BlockMeta {
  level?: 1 | 2 | 3;
  label?: string;
  description?: string;
  url?: string;
  repoOwner?: string;
  repoName?: string;
  repoStars?: number;
  repoLanguage?: string;
  imageUrl?: string;
  caption?: string;
  aspect?: ImageAspect;
  language?: string;
  tone?: CalloutTone;
  items?: BlockChecklistItem[];
  listStyle?: ListStyle;
  toggleTitle?: string;
  defaultOpen?: boolean;
}

export interface OverviewBlock {
  id: string;
  type: BlockType;
  order: number;
  content: string;
  published: boolean;
  meta: BlockMeta;
  authorUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  isNew?: boolean;
}

export interface OverviewPageMeta {
  kicker: string;
  title: string;
  subtitle: string;
  updatedByUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeamRoleRecord {
  uid: string;
  role: 'owner' | 'member';
  displayName: string;
  email: string;
}

export const OWNER_BOOTSTRAP_EMAILS = [
  'oxygenislife02@gmail.com',
  'arghabhowmik009@gmail.com',
] as const;

export const OWNER_BOOTSTRAP_EMAIL = OWNER_BOOTSTRAP_EMAILS[0];

export function isBootstrappedOwnerEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return OWNER_BOOTSTRAP_EMAILS.some((allowed) => allowed === normalized);
}

export const DEFAULT_OVERVIEW_META: OverviewPageMeta = {
  kicker: 'Engineering Laboratory',
  title: 'NOVA',
  subtitle:
    'Three engineers building open hardware systems, precision software, and public technical research from one shared laboratory.',
};

export const DEFAULT_OVERVIEW_BLOCKS: OverviewBlock[] = [
  {
    id: 'welcome-heading',
    type: 'heading',
    order: 0,
    content: 'What we are building',
    published: true,
    meta: { level: 2 },
  },
  {
    id: 'welcome-text',
    type: 'text',
    order: 1,
    content:
      'NOVA is an open engineering notebook, project showcase, and private team lab. Everything on this overview page can be customized live by authorized team members—add headings, write checklists, embed GitHub repositories, drop images, create collapsible toggles, or share code snippets.',
    published: true,
    meta: {},
  },
  {
    id: 'welcome-checklist',
    type: 'checklist',
    order: 2,
    content: 'Laboratory Sprint Checkpoints',
    published: true,
    meta: {
      items: [
        { id: 'chk-1', text: 'Calibrate 20 kHz harmonic actuator torque loop', done: true },
        { id: 'chk-2', text: 'Publish Meridian LiDAR multi-file firmware & viewer', done: true },
        { id: 'chk-3', text: 'Ship v2.4 release notes and offline PWA build', done: false },
      ],
    },
  },
  {
    id: 'welcome-callout',
    type: 'callout',
    order: 3,
    content:
      'Sign in with an authorized team Google account and click Edit Overview above to customize, drag to reorder, toggle Draft vs. Published blocks, or type "/check" inside any text block to filter commands inline.',
    published: true,
    meta: { tone: 'info' },
  },
  {
    id: 'welcome-divider',
    type: 'divider',
    order: 4,
    content: '',
    published: true,
    meta: {},
  },
  {
    id: 'sample-github',
    type: 'github',
    order: 5,
    content: 'Open hardware telemetry, firmware libraries, and tooling built by the NOVA team.',
    published: true,
    meta: {
      url: 'https://github.com/vercel/next.js',
      repoOwner: 'nova-lab',
      repoName: 'nova-platform',
      repoLanguage: 'TypeScript',
      description: 'Replace this card with any public GitHub repository URL while editing.',
    },
  },
  {
    id: 'sample-toggle',
    type: 'toggle',
    order: 6,
    content:
      'Every hardware design at NOVA pairs Schematics (KiCad), real-time firmware (C++/Rust), and browser WebSerial diagnostics so collaborators can test directly from one repository.',
    published: true,
    meta: {
      toggleTitle: 'How NOVA structures hardware & software releases',
      defaultOpen: false,
    },
  },
  {
    id: 'sample-code',
    type: 'code',
    order: 7,
    content: `// Sample hardware telemetry frame\nexport interface TelemetryFrame {\n  timestampMs: number;\n  voltageMv: number;\n  temperatureC: number;\n}\n\nexport function isNominal(frame: TelemetryFrame): boolean {\n  return frame.voltageMv >= 3150 && frame.temperatureC < 72;\n}`,
    published: true,
    meta: { language: 'typescript' },
  },
];

export const ALLOWED_BLOCK_META_KEYS = new Set<keyof BlockMeta>([
  'level',
  'label',
  'description',
  'url',
  'repoOwner',
  'repoName',
  'repoStars',
  'repoLanguage',
  'imageUrl',
  'caption',
  'aspect',
  'language',
  'tone',
  'items',
  'listStyle',
  'toggleTitle',
  'defaultOpen',
]);

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned || `blk-${Date.now()}`;
}

export function createBlockId(): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `blk_${Date.now().toString(36)}_${random}`;
}

export function isValidHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.length > 1024) return false;
  return /^https?:\/\/[^\s<>"]+$/i.test(trimmed);
}

export function isValidImageSource(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.length <= 1024 && /^https?:\/\/[^\s<>"]+$/i.test(trimmed)) return true;
  if (
    trimmed.length <= 256 &&
    /^\/(?:src\/)?assets\/[A-Za-z0-9_./-]+\.(?:png|jpe?g|webp)$/i.test(trimmed) &&
    !trimmed.includes('..')
  ) {
    return true;
  }
  if (
    trimmed.length <= 550000 &&
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
  ) {
    return true;
  }
  return false;
}

export function parseGitHubRepoUrl(url: string): { owner: string; repo: string; normalizedUrl: string } | null {
  const trimmed = url.trim();
  const match = trimmed.match(/^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:[/?#].*)?$/i);
  if (!match) return null;
  const owner = match[1].slice(0, 100);
  const repo = match[2].slice(0, 140);
  return {
    owner,
    repo,
    normalizedUrl: `https://github.com/${owner}/${repo}`,
  };
}

export function parseGitHubUsername(urlOrHandle: string): string | null {
  const trimmed = urlOrHandle.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9-]+)(?:[/?#].*)?$/i);
  if (urlMatch) return urlMatch[1].slice(0, 60);
  if (/^[A-Za-z0-9-]+$/.test(trimmed)) return trimmed.slice(0, 60);
  return null;
}

export function sanitizeMetaForFirestore(meta: BlockMeta): BlockMeta {
  const out: BlockMeta = {};
  if (meta.level === 1 || meta.level === 2 || meta.level === 3) out.level = meta.level;
  if (typeof meta.label === 'string') out.label = meta.label.slice(0, 160);
  if (typeof meta.description === 'string') out.description = meta.description.slice(0, 500);
  if (typeof meta.url === 'string' && isValidHttpUrl(meta.url)) out.url = meta.url.trim().slice(0, 1024);
  if (typeof meta.repoOwner === 'string') out.repoOwner = meta.repoOwner.slice(0, 100);
  if (typeof meta.repoName === 'string') out.repoName = meta.repoName.slice(0, 140);
  if (typeof meta.repoStars === 'number' && Number.isFinite(meta.repoStars)) {
    out.repoStars = Math.max(0, Math.min(10000000, Math.round(meta.repoStars)));
  }
  if (typeof meta.repoLanguage === 'string') out.repoLanguage = meta.repoLanguage.slice(0, 60);
  if (typeof meta.imageUrl === 'string' && isValidImageSource(meta.imageUrl)) {
    out.imageUrl = meta.imageUrl.trim();
  }
  if (typeof meta.caption === 'string') out.caption = meta.caption.slice(0, 240);
  if (meta.aspect && ['wide', 'standard', 'square', 'auto'].includes(meta.aspect)) {
    out.aspect = meta.aspect;
  }
  if (typeof meta.language === 'string') out.language = meta.language.slice(0, 40);
  if (meta.tone && ['info', 'note', 'warning'].includes(meta.tone)) out.tone = meta.tone;
  if (Array.isArray(meta.items)) {
    out.items = meta.items.slice(0, 40).map((it, i) => ({
      id: typeof it.id === 'string' && it.id ? it.id.slice(0, 64) : `it_${i}_${Date.now().toString(36)}`,
      text: String(it.text ?? '').slice(0, 400),
      done: Boolean(it.done),
    }));
  }
  if (meta.listStyle && ['bullet', 'numbered'].includes(meta.listStyle)) {
    out.listStyle = meta.listStyle;
  }
  if (typeof meta.toggleTitle === 'string') out.toggleTitle = meta.toggleTitle.slice(0, 200);
  if (typeof meta.defaultOpen === 'boolean') out.defaultOpen = meta.defaultOpen;
  return out;
}

export function createEmptyBlock(type: BlockType, order: number): OverviewBlock {
  const id = createBlockId();
  switch (type) {
    case 'heading':
      return { id, type, order, content: '', published: true, meta: { level: 2 }, isNew: true };
    case 'text':
      return { id, type, order, content: '', published: true, meta: {}, isNew: true };
    case 'divider':
      return { id, type, order, content: '', published: true, meta: {}, isNew: true };
    case 'link':
      return {
        id,
        type,
        order,
        content: '',
        published: true,
        meta: { label: '', description: '', url: '' },
        isNew: true,
      };
    case 'github':
      return {
        id,
        type,
        order,
        content: '',
        published: true,
        meta: { url: '', repoOwner: '', repoName: '', repoLanguage: '', description: '' },
        isNew: true,
      };
    case 'image':
      return {
        id,
        type,
        order,
        content: '',
        published: true,
        meta: { imageUrl: '', caption: '', aspect: 'wide' },
        isNew: true,
      };
    case 'code':
      return {
        id,
        type,
        order,
        content: '',
        published: true,
        meta: { language: 'typescript' },
        isNew: true,
      };
    case 'callout':
      return {
        id,
        type,
        order,
        content: '',
        published: true,
        meta: { tone: 'info' },
        isNew: true,
      };
    case 'checklist':
      return {
        id,
        type,
        order,
        content: 'Checklist',
        published: true,
        meta: { items: [{ id: `it_${Date.now().toString(36)}`, text: '', done: false }] },
        isNew: true,
      };
    case 'list':
      return {
        id,
        type,
        order,
        content: '',
        published: true,
        meta: { listStyle: 'bullet', items: [{ id: `it_${Date.now().toString(36)}`, text: '', done: false }] },
        isNew: true,
      };
    case 'toggle':
      return {
        id,
        type,
        order,
        content: '',
        published: true,
        meta: { toggleTitle: '', defaultOpen: true },
        isNew: true,
      };
  }
}
