import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { AnimatePresence, Reorder, motion, useDragControls } from 'framer-motion';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  GitBranch,
  GripVertical,
  Info,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { fetchGitHubRepoMetadata, uploadOverviewImage } from '../../lib/overviewStore';
import {
  isValidHttpUrl,
  isValidImageSource,
  parseGitHubRepoUrl,
  type BlockChecklistItem,
  type BlockType,
  type CalloutTone,
  type ImageAspect,
  type OverviewBlock,
} from '../../types/overview';
import { SafeImage } from '../ui';
import { CodeBlockView } from './CodeBlockView';
import type { LightboxImage } from './ImageLightbox';
import { SlashMenu, filterBlockMenuItems } from './SlashMenu';

export interface BlockItemProps {
  block: OverviewBlock;
  index: number;
  total: number;
  editing: boolean;
  shouldFocus?: boolean;
  onFocused?: () => void;
  user: User | null;
  onChange: (id: string, patch: Partial<OverviewBlock>) => void;
  onConvertBlock?: (id: string, type: BlockType) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string, focusPrevious?: boolean) => void;
  onInsertAfter: (afterId: string, type: BlockType) => void;
  onOpenLightbox: (image: LightboxImage) => void;
  onNotify: (tone: 'info' | 'success' | 'error', message: string) => void;
}

const ASPECT_CLASSES: Record<ImageAspect, string> = {
  wide: 'aspect-[16/9]',
  standard: 'aspect-[4/3]',
  square: 'aspect-square max-w-md mx-auto',
  auto: 'max-h-[560px]',
};

const CODE_LANGUAGES = [
  'typescript',
  'javascript',
  'python',
  'cpp',
  'rust',
  'bash',
  'json',
  'sql',
  'html',
  'css',
];

const INLINE_SLASH_REGEX = /(?:^|\n)\/([a-zA-Z0-9-]*)$/;

function formatHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function makeItemId(): string {
  return `it_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function BlockItem({
  block,
  index,
  total,
  editing,
  shouldFocus,
  onFocused,
  user,
  onChange,
  onConvertBlock,
  onMove,
  onDuplicate,
  onDelete,
  onInsertAfter,
  onOpenLightbox,
  onNotify,
}: BlockItemProps) {
  const dragControls = useDragControls();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const primaryInputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);

  const [slashMode, setSlashMode] = useState<'closed' | 'insert' | 'inline'>('closed');
  const [inlineSlashQuery, setInlineSlashQuery] = useState('');
  const [inlineSlashIdx, setInlineSlashIdx] = useState(0);

  const [uploading, setUploading] = useState(false);
  const [fetchingRepo, setFetchingRepo] = useState(false);
  const [dragOverImage, setDragOverImage] = useState(false);

  // Interactive read-mode state for checklist (visitor local state) and toggle block
  const [visitorChecks, setVisitorChecks] = useState<Record<string, boolean>>({});
  const [toggleOpen, setToggleOpen] = useState<boolean>(Boolean(block.meta.defaultOpen));

  useEffect(() => {
    setToggleOpen(Boolean(block.meta.defaultOpen));
  }, [block.id, block.meta.defaultOpen]);

  useEffect(() => {
    if (editing && shouldFocus) {
      const raf = requestAnimationFrame(() => {
        primaryInputRef.current?.focus();
        onFocused?.();
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [editing, shouldFocus, onFocused]);

  const updateMeta = (patch: Partial<OverviewBlock['meta']>) => {
    onChange(block.id, { meta: { ...block.meta, ...patch } });
  };

  const handleImageFile = async (file: File | undefined) => {
    if (!file || !user) return;
    setUploading(true);
    try {
      const url = await uploadOverviewImage(user, file);
      updateMeta({ imageUrl: url });
      onNotify('success', 'Image added to block. Save changes to publish.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to upload image.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFetchGitHub = async () => {
    const parsed = parseGitHubRepoUrl(block.meta.url ?? '');
    if (!parsed) {
      onNotify('error', 'Enter a valid GitHub repository URL (https://github.com/owner/repo).');
      return;
    }
    setFetchingRepo(true);
    try {
      const summary = await fetchGitHubRepoMetadata(parsed.owner, parsed.repo);
      if (summary) {
        onChange(block.id, {
          content: summary.description || block.content,
          meta: {
            ...block.meta,
            url: summary.url,
            repoOwner: summary.owner,
            repoName: summary.name,
            repoStars: summary.stars,
            repoLanguage: summary.language,
            description: summary.description || block.meta.description || '',
          },
        });
        onNotify('success', `Loaded metadata for ${summary.owner}/${summary.name}.`);
      } else {
        updateMeta({
          url: parsed.normalizedUrl,
          repoOwner: parsed.owner,
          repoName: parsed.repo,
        });
        onNotify('info', 'Could not reach GitHub API right now. You can edit the details manually.');
      }
    } finally {
      setFetchingRepo(false);
    }
  };

  const handleSelectSlashBlock = (type: BlockType) => {
    const mode = slashMode;
    setSlashMode('closed');
    setInlineSlashQuery('');
    setInlineSlashIdx(0);

    if (mode === 'inline') {
      const cleaned = block.content.replace(INLINE_SLASH_REGEX, '').trimEnd();
      if (!cleaned && onConvertBlock) {
        onConvertBlock(block.id, type);
      } else {
        onChange(block.id, { content: cleaned });
        onInsertAfter(block.id, type);
      }
      return;
    }

    onInsertAfter(block.id, type);
  };

  const itemsList: BlockChecklistItem[] = Array.isArray(block.meta.items) ? block.meta.items : [];

  const updateListItem = (itemId: string, patch: Partial<BlockChecklistItem>) => {
    const next = itemsList.map((it) => (it.id === itemId ? { ...it, ...patch } : it));
    updateMeta({ items: next });
  };

  const addListItemAfter = (afterId?: string) => {
    const fresh: BlockChecklistItem = { id: makeItemId(), text: '', done: false };
    if (!afterId) {
      updateMeta({ items: [...itemsList, fresh] });
      return;
    }
    const pos = itemsList.findIndex((it) => it.id === afterId);
    const next = [...itemsList];
    next.splice(pos === -1 ? next.length : pos + 1, 0, fresh);
    updateMeta({ items: next });
  };

  const removeListItem = (itemId: string) => {
    if (itemsList.length <= 1) {
      updateMeta({ items: [{ ...itemsList[0], text: '', done: false }] });
      return;
    }
    updateMeta({ items: itemsList.filter((it) => it.id !== itemId) });
  };

  // Pure Read Mode renderer
  if (!editing) {
    return (
      <div className="w-full relative">
        {!block.published && (
          <div className="mb-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--warning)]">
            <EyeOff className="w-3 h-3" />
            <span>Draft block (hidden from public visitors)</span>
          </div>
        )}

        {block.type === 'heading' && (() => {
          const level = block.meta.level ?? 2;
          if (level === 1) {
            return (
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--text-primary)] pt-4">
                {block.content}
              </h2>
            );
          }
          if (level === 3) {
            return (
              <h4 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[var(--text-primary)] pt-2">
                {block.content}
              </h4>
            );
          }
          return (
            <h3 className="font-display text-2xl sm:text-[28px] font-semibold tracking-tight text-[var(--text-primary)] pt-3">
              {block.content}
            </h3>
          );
        })()}

        {block.type === 'text' && (
          <p className="text-[15px] sm:text-base leading-[1.72] text-[var(--text-secondary)] whitespace-pre-line">
            {block.content}
          </p>
        )}

        {block.type === 'divider' && (
          <hr className="border-0 border-t border-[var(--border-subtle)] my-4" />
        )}

        {block.type === 'checklist' && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5">
            {block.content && (
              <h4 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
                {block.content}
              </h4>
            )}
            <div className="flex flex-col gap-2">
              {itemsList.filter((it) => it.text.trim()).map((item) => {
                const isChecked = visitorChecks[item.id] ?? item.done;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      setVisitorChecks((prev) => ({
                        ...prev,
                        [item.id]: !isChecked,
                      }))
                    }
                    className="flex items-start gap-3 text-left py-1 group cursor-pointer"
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded border inline-flex items-center justify-center shrink-0 transition-colors ${
                        isChecked
                          ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-ink)]'
                          : 'border-[var(--border-strong)] bg-[var(--canvas)] group-hover:border-[var(--accent)]'
                      }`}
                    >
                      {isChecked && <Check className="w-3 h-3 stroke-[2.5]" />}
                    </span>
                    <span
                      className={`text-sm leading-relaxed transition-colors ${
                        isChecked
                          ? 'line-through text-[var(--text-muted)]'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {item.text}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {block.type === 'list' && (() => {
          const validItems = itemsList.filter((it) => it.text.trim());
          if (validItems.length === 0) return null;
          if (block.meta.listStyle === 'numbered') {
            return (
              <ol className="list-decimal pl-6 space-y-2 text-[15px] sm:text-base leading-[1.68] text-[var(--text-secondary)]">
                {validItems.map((item) => (
                  <li key={item.id}>{item.text}</li>
                ))}
              </ol>
            );
          }
          return (
            <ul className="list-disc pl-6 space-y-2 text-[15px] sm:text-base leading-[1.68] text-[var(--text-secondary)]">
              {validItems.map((item) => (
                <li key={item.id}>{item.text}</li>
              ))}
            </ul>
          );
        })()}

        {block.type === 'toggle' && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden">
            <button
              type="button"
              onClick={() => setToggleOpen((prev) => !prev)}
              aria-expanded={toggleOpen}
              className="w-full px-5 py-3.5 flex items-center gap-2.5 text-left hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer"
            >
              <ChevronRight
                className={`w-4 h-4 text-[var(--accent)] shrink-0 transition-transform duration-200 ${
                  toggleOpen ? 'rotate-90' : ''
                }`}
                aria-hidden="true"
              />
              <span className="text-sm sm:text-[15px] font-semibold text-[var(--text-primary)]">
                {block.meta.toggleTitle || 'Toggle section'}
              </span>
            </button>
            <AnimatePresence initial={false}>
              {toggleOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                  <div className="px-5 pb-4 pt-1 border-t border-[var(--border-subtle)] text-sm leading-relaxed text-[var(--text-secondary)] whitespace-pre-line">
                    {block.content || 'No additional notes inside this toggle yet.'}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {block.type === 'callout' && (() => {
          const tone: CalloutTone = block.meta.tone ?? 'info';
          const toneStyles =
            tone === 'warning'
              ? {
                  box: 'border-[var(--warning-border)] bg-[var(--warning-soft)]',
                  icon: 'text-[var(--warning)]',
                  Icon: AlertTriangle,
                }
              : tone === 'note'
              ? {
                  box: 'border-[var(--border-subtle)] bg-[var(--surface-elevated)]',
                  icon: 'text-[var(--text-secondary)]',
                  Icon: AlertCircle,
                }
              : {
                  box: 'border-[var(--accent-border)] bg-[var(--accent-soft)]',
                  icon: 'text-[var(--accent)]',
                  Icon: Info,
                };
          const Icon = toneStyles.Icon;
          return (
            <div className={`flex items-start gap-3.5 rounded-xl border p-4 sm:p-5 ${toneStyles.box}`}>
              <Icon className={`w-4 h-4 mt-1 shrink-0 ${toneStyles.icon}`} aria-hidden="true" />
              <p className="text-sm sm:text-[15px] leading-relaxed text-[var(--text-primary)] whitespace-pre-line">
                {block.content}
              </p>
            </div>
          );
        })()}

        {block.type === 'link' && (() => {
          const href = isValidHttpUrl(block.meta.url ?? '') ? (block.meta.url ?? '').trim() : '';
          const title = block.meta.label || block.content || href || 'Untitled Link';
          const inner = (
            <div className="flex items-start justify-between gap-4 p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] transition-[transform,border-color,background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-0.5 group-hover:border-[var(--border-strong)]">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] flex items-center justify-center text-[var(--text-secondary)] shrink-0 mt-0.5">
                  <Link2 className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm sm:text-[15px] font-semibold text-[var(--text-primary)] truncate">
                    {title}
                  </p>
                  {block.meta.description && (
                    <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1 line-clamp-2 leading-relaxed">
                      {block.meta.description}
                    </p>
                  )}
                  {href && (
                    <p className="font-mono text-[11px] text-[var(--text-muted)] mt-2 truncate">
                      {formatHost(href)}
                    </p>
                  )}
                </div>
              </div>
              {href && (
                <ArrowUpRight
                  className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent)] transition-colors shrink-0 mt-1"
                  aria-hidden="true"
                />
              )}
            </div>
          );

          return href ? (
            <a href={href} target="_blank" rel="noreferrer noopener" className="block group">
              {inner}
            </a>
          ) : (
            <div className="group">{inner}</div>
          );
        })()}

        {block.type === 'github' && (() => {
          const href = isValidHttpUrl(block.meta.url ?? '') ? (block.meta.url ?? '').trim() : '';
          const owner = block.meta.repoOwner || 'repository';
          const name = block.meta.repoName || 'untitled';
          const description = block.meta.description || block.content;
          const inner = (
            <div className="p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] transition-[transform,border-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-0.5 group-hover:border-[var(--border-strong)]">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  <GitBranch className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
                  <p className="font-mono text-sm font-medium text-[var(--text-primary)] truncate">
                    <span className="text-[var(--text-muted)]">{owner} / </span>
                    {name}
                  </p>
                </div>
                {href && (
                  <ArrowUpRight
                    className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent)] shrink-0 transition-colors"
                    aria-hidden="true"
                  />
                )}
              </div>
              {description && (
                <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                  {description}
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
                <span>GitHub</span>
                {block.meta.repoLanguage && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{block.meta.repoLanguage}</span>
                  </>
                )}
                {typeof block.meta.repoStars === 'number' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Star className="w-3 h-3" aria-hidden="true" />
                      {block.meta.repoStars.toLocaleString()}
                    </span>
                  </>
                )}
              </div>
            </div>
          );

          return href ? (
            <a href={href} target="_blank" rel="noreferrer noopener" className="block group">
              {inner}
            </a>
          ) : (
            <div className="group">{inner}</div>
          );
        })()}

        {block.type === 'image' && (() => {
          const src = isValidImageSource(block.meta.imageUrl ?? '') ? (block.meta.imageUrl ?? '').trim() : '';
          if (!src) return null;
          const aspect = block.meta.aspect ?? 'wide';
          return (
            <figure className="w-full">
              <button
                type="button"
                onClick={() => onOpenLightbox({ src, caption: block.meta.caption })}
                className="w-full block rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--surface)] cursor-zoom-in group focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              >
                <div className={`w-full overflow-hidden ${ASPECT_CLASSES[aspect]}`}>
                  <SafeImage
                    src={src}
                    alt={block.meta.caption || 'NOVA overview media'}
                    fallbackTitle="Image unavailable"
                    className="w-full h-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.015]"
                  />
                </div>
              </button>
              {block.meta.caption && (
                <figcaption className="mt-2.5 text-xs text-[var(--text-muted)] text-center">
                  {block.meta.caption}
                </figcaption>
              )}
            </figure>
          );
        })()}

        {block.type === 'code' && (
          <CodeBlockView code={block.content} language={block.meta.language} />
        )}
      </div>
    );
  }

  // Edit Mode renderer with smooth drag handle, draft toggle, inline controls, and slash menu
  return (
    <Reorder.Item
      value={block}
      dragListener={false}
      dragControls={dragControls}
      layout="position"
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="relative group/block"
    >
      <div
        className={`relative rounded-xl border transition-colors p-3 sm:p-4 -mx-3 sm:-mx-4 ${
          !block.published
            ? 'border-dashed border-[var(--warning-border)] bg-[var(--warning-soft)]'
            : 'border-transparent hover:border-[var(--border-subtle)] focus-within:border-[var(--accent-border)] bg-transparent hover:bg-[var(--surface)] focus-within:bg-[var(--surface)]'
        }`}
      >
        {/* Top subtle block controls bar */}
        <div className="flex items-center justify-between gap-2 mb-2 opacity-80 sm:opacity-0 sm:group-hover/block:opacity-100 sm:group-focus-within/block:opacity-100 transition-opacity duration-150">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onPointerDown={(e) => dragControls.start(e)}
              title="Drag to reorder"
              aria-label="Drag to reorder block"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-grab active:cursor-grabbing touch-none"
            >
              <GripVertical className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-[11px] text-[var(--text-muted)] capitalize px-1">
              {block.type}
            </span>
            {!block.published && (
              <span className="text-[11px] font-medium text-[var(--warning)]">
                · Draft
              </span>
            )}
          </div>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onChange(block.id, { published: !block.published })}
              aria-label={block.published ? 'Mark block as draft' : 'Publish block'}
              title={block.published ? 'Visible to visitors (click to make Draft)' : 'Draft (click to Publish)'}
              className={`h-7 px-2 inline-flex items-center gap-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                block.published
                  ? 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]'
                  : 'text-[var(--warning)] hover:bg-[var(--surface)]'
              }`}
            >
              {block.published ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{block.published ? 'Published' : 'Draft'}</span>
            </button>
            <button
              type="button"
              onClick={() => onMove(index, -1)}
              disabled={index === 0}
              aria-label="Move block up"
              title="Move up"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-30 cursor-pointer"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onMove(index, 1)}
              disabled={index === total - 1}
              aria-label="Move block down"
              title="Move down"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] disabled:opacity-30 cursor-pointer"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDuplicate(block.id)}
              aria-label="Duplicate block"
              title="Duplicate"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setInlineSlashQuery('');
                setSlashMode((prev) => (prev === 'closed' ? 'insert' : 'closed'));
              }}
              aria-label="Insert block below"
              title="Add block below"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(block.id)}
              aria-label="Delete block"
              title="Delete block"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Inline Editors by Type */}
        {block.type === 'heading' && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1">
              {([1, 2, 3] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => updateMeta({ level: lvl })}
                  className={`px-2 py-0.5 text-[11px] font-mono rounded transition-colors cursor-pointer ${
                    (block.meta.level ?? 2) === lvl
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-medium'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  H{lvl}
                </button>
              ))}
            </div>
            <input
              ref={primaryInputRef as React.RefObject<HTMLInputElement>}
              type="text"
              value={block.content}
              maxLength={240}
              onChange={(e) => onChange(block.id, { content: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  onInsertAfter(block.id, 'text');
                } else if (e.key === 'Backspace' && block.content === '' && total > 1) {
                  e.preventDefault();
                  onDelete(block.id, true);
                }
              }}
              placeholder="Section heading… (Enter for next block)"
              className={`w-full bg-transparent font-display font-semibold tracking-tight text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none ${
                (block.meta.level ?? 2) === 1
                  ? 'text-3xl sm:text-4xl'
                  : (block.meta.level ?? 2) === 3
                  ? 'text-lg sm:text-xl'
                  : 'text-2xl sm:text-[28px]'
              }`}
            />
          </div>
        )}

        {block.type === 'text' && (
          <textarea
            ref={primaryInputRef as React.RefObject<HTMLTextAreaElement>}
            value={block.content}
            rows={Math.max(2, Math.min(10, block.content.split('\n').length))}
            maxLength={10000}
            onChange={(e) => {
              const val = e.target.value;
              onChange(block.id, { content: val });
              const match = val.match(INLINE_SLASH_REGEX);
              if (match) {
                setSlashMode('inline');
                setInlineSlashQuery(match[1]);
                setInlineSlashIdx(0);
              } else if (slashMode === 'inline') {
                setSlashMode('closed');
                setInlineSlashQuery('');
              }
            }}
            onKeyDown={(e) => {
              if (slashMode === 'inline') {
                const matched = filterBlockMenuItems(inlineSlashQuery);
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setSlashMode('closed');
                  return;
                }
                if (e.key === 'ArrowDown' && matched.length > 0) {
                  e.preventDefault();
                  setInlineSlashIdx((prev) => (prev + 1) % matched.length);
                  return;
                }
                if (e.key === 'ArrowUp' && matched.length > 0) {
                  e.preventDefault();
                  setInlineSlashIdx((prev) => (prev - 1 + matched.length) % matched.length);
                  return;
                }
                if (e.key === 'Enter' && !e.shiftKey && matched.length > 0) {
                  e.preventDefault();
                  const chosen = matched[Math.min(inlineSlashIdx, matched.length - 1)];
                  handleSelectSlashBlock(chosen.type);
                  return;
                }
              }

              if (e.key === 'Enter' && !e.shiftKey && slashMode === 'closed') {
                e.preventDefault();
                onInsertAfter(block.id, 'text');
              } else if (e.key === 'Backspace' && block.content === '' && total > 1) {
                e.preventDefault();
                onDelete(block.id, true);
              }
            }}
            placeholder='Write prose, Shift+Enter for new line, or type "/check" to filter blocks…'
            className="w-full bg-transparent text-[15px] leading-[1.7] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none resize-y"
          />
        )}

        {block.type === 'divider' && (
          <div className="py-3">
            <hr className="border-0 border-t border-[var(--border-strong)]" />
          </div>
        )}

        {block.type === 'checklist' && (
          <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
            <input
              ref={primaryInputRef as React.RefObject<HTMLInputElement>}
              type="text"
              value={block.content}
              maxLength={160}
              onChange={(e) => onChange(block.id, { content: e.target.value })}
              placeholder="Checklist title (optional)…"
              className="w-full bg-transparent text-sm font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
            <div className="flex flex-col gap-2">
              {itemsList.map((item) => (
                <div key={item.id} className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => updateListItem(item.id, { done: !item.done })}
                    aria-label={item.done ? 'Mark incomplete' : 'Mark complete'}
                    className={`w-4 h-4 rounded border inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                      item.done
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-ink)]'
                        : 'border-[var(--border-strong)] bg-[var(--canvas)]'
                    }`}
                  >
                    {item.done && <Check className="w-3 h-3 stroke-[2.5]" />}
                  </button>
                  <input
                    type="text"
                    value={item.text}
                    maxLength={400}
                    onChange={(e) => updateListItem(item.id, { text: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addListItemAfter(item.id);
                      } else if (e.key === 'Backspace' && item.text === '' && itemsList.length > 1) {
                        e.preventDefault();
                        removeListItem(item.id);
                      }
                    }}
                    placeholder="To-do item… (Enter to add next)"
                    className={`flex-1 bg-transparent text-sm focus:outline-none ${
                      item.done ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => removeListItem(item.id)}
                    aria-label="Remove item"
                    className="text-[var(--text-muted)] hover:text-[var(--danger)] p-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => addListItemAfter()}
              className="w-fit text-xs font-medium text-[var(--accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add item</span>
            </button>
          </div>
        )}

        {block.type === 'list' && (
          <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
            <div className="flex items-center gap-1.5">
              {(['bullet', 'numbered'] as const).map((styleMode) => (
                <button
                  key={styleMode}
                  type="button"
                  onClick={() => updateMeta({ listStyle: styleMode })}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize cursor-pointer transition-colors ${
                    (block.meta.listStyle ?? 'bullet') === styleMode
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {styleMode === 'bullet' ? 'Bulleted' : 'Numbered'}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-2">
              {itemsList.map((item, itemIdx) => (
                <div key={item.id} className="flex items-center gap-2.5">
                  <span className="w-5 text-xs font-mono text-[var(--text-muted)] text-right shrink-0">
                    {(block.meta.listStyle ?? 'bullet') === 'numbered' ? `${itemIdx + 1}.` : '•'}
                  </span>
                  <input
                    ref={itemIdx === 0 ? (primaryInputRef as React.RefObject<HTMLInputElement>) : undefined}
                    type="text"
                    value={item.text}
                    maxLength={400}
                    onChange={(e) => updateListItem(item.id, { text: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addListItemAfter(item.id);
                      } else if (e.key === 'Backspace' && item.text === '' && itemsList.length > 1) {
                        e.preventDefault();
                        removeListItem(item.id);
                      }
                    }}
                    placeholder="List item… (Enter to add next)"
                    className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => removeListItem(item.id)}
                    aria-label="Remove list item"
                    className="text-[var(--text-muted)] hover:text-[var(--danger)] p-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => addListItemAfter()}
              className="w-fit text-xs font-medium text-[var(--accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add item</span>
            </button>
          </div>
        )}

        {block.type === 'toggle' && (
          <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                <ChevronRight className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <input
                  ref={primaryInputRef as React.RefObject<HTMLInputElement>}
                  type="text"
                  value={block.meta.toggleTitle ?? ''}
                  maxLength={200}
                  onChange={(e) => updateMeta({ toggleTitle: e.target.value })}
                  placeholder="Toggle header title…"
                  className="w-full bg-transparent text-sm font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
              </div>
              <label className="text-xs text-[var(--text-secondary)] inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(block.meta.defaultOpen)}
                  onChange={(e) => updateMeta({ defaultOpen: e.target.checked })}
                />
                <span>Expanded by default</span>
              </label>
            </div>
            <textarea
              value={block.content}
              rows={3}
              maxLength={4000}
              onChange={(e) => onChange(block.id, { content: e.target.value })}
              placeholder="Write the collapsible body content shown when expanded…"
              className="w-full px-3 py-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-sm leading-relaxed text-[var(--text-secondary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] resize-y"
            />
          </div>
        )}

        {block.type === 'callout' && (
          <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
            <div className="flex items-center gap-1.5">
              {(['info', 'note', 'warning'] as const).map((tone) => (
                <button
                  key={tone}
                  type="button"
                  onClick={() => updateMeta({ tone })}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize cursor-pointer transition-colors ${
                    (block.meta.tone ?? 'info') === tone
                      ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tone}
                </button>
              ))}
            </div>
            <textarea
              value={block.content}
              rows={2}
              maxLength={2000}
              onChange={(e) => onChange(block.id, { content: e.target.value })}
              placeholder="Write a callout note…"
              className="w-full bg-transparent text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none resize-y"
            />
          </div>
        )}

        {block.type === 'link' && (
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
            <input
              type="text"
              value={block.meta.label ?? block.content}
              maxLength={160}
              onChange={(e) =>
                onChange(block.id, {
                  content: e.target.value,
                  meta: { ...block.meta, label: e.target.value },
                })
              }
              placeholder="Link title"
              className="w-full h-9 px-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
            <input
              type="url"
              value={block.meta.url ?? ''}
              onChange={(e) => updateMeta({ url: e.target.value })}
              placeholder="https://example.com/documentation"
              className={`w-full h-9 px-3 rounded-lg bg-[var(--canvas)] border text-xs font-mono text-[var(--text-primary)] focus:outline-none ${
                block.meta.url && !isValidHttpUrl(block.meta.url)
                  ? 'border-[var(--danger)]'
                  : 'border-[var(--border-subtle)] focus:border-[var(--accent)]'
              }`}
            />
            {block.meta.url && !isValidHttpUrl(block.meta.url) && (
              <p className="text-xs text-[var(--danger)]">Only http:// or https:// URLs are allowed.</p>
            )}
            <input
              type="text"
              value={block.meta.description ?? ''}
              maxLength={500}
              onChange={(e) => updateMeta({ description: e.target.value })}
              placeholder="Short description (optional)"
              className="w-full h-9 px-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        )}

        {block.type === 'github' && (
          <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={block.meta.url ?? ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  const parsed = parseGitHubRepoUrl(raw);
                  if (parsed) {
                    updateMeta({ url: raw, repoOwner: parsed.owner, repoName: parsed.repo });
                  } else {
                    updateMeta({ url: raw });
                  }
                }}
                placeholder="https://github.com/owner/repository"
                className="flex-1 h-9 px-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                onClick={() => void handleFetchGitHub()}
                disabled={fetchingRepo}
                className="h-9 px-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {fetchingRepo ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Fetch details</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={block.meta.repoOwner ?? ''}
                maxLength={100}
                onChange={(e) => updateMeta({ repoOwner: e.target.value })}
                placeholder="Owner / org"
                className="h-9 px-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
              <input
                type="text"
                value={block.meta.repoName ?? ''}
                maxLength={140}
                onChange={(e) => updateMeta({ repoName: e.target.value })}
                placeholder="Repository name"
                className="h-9 px-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
              <input
                type="text"
                value={block.meta.repoLanguage ?? ''}
                maxLength={60}
                onChange={(e) => updateMeta({ repoLanguage: e.target.value })}
                placeholder="Language (e.g. Rust)"
                className="h-9 px-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
            <input
              type="text"
              value={block.meta.description ?? block.content}
              maxLength={500}
              onChange={(e) =>
                onChange(block.id, {
                  content: e.target.value,
                  meta: { ...block.meta, description: e.target.value },
                })
              }
              placeholder="Repository summary…"
              className="h-9 px-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        )}

        {block.type === 'image' && (
          <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverImage(true);
              }}
              onDragLeave={() => setDragOverImage(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverImage(false);
                void handleImageFile(e.dataTransfer.files[0]);
              }}
              className={`rounded-lg border border-dashed p-4 text-center transition-colors ${
                dragOverImage
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-strong)] bg-[var(--canvas)]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleImageFile(e.target.files?.[0])}
                className="hidden"
              />
              {block.meta.imageUrl && isValidImageSource(block.meta.imageUrl) ? (
                <div className={`w-full overflow-hidden rounded-lg mb-3 ${ASPECT_CLASSES[block.meta.aspect ?? 'wide']}`}>
                  <SafeImage
                    src={block.meta.imageUrl}
                    alt={block.meta.caption || 'Uploaded media preview'}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : null}
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] hover:text-[var(--accent)] transition-colors cursor-pointer"
              >
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <span>{uploading ? 'Processing image…' : 'Drop an image here or click to upload (PNG, JPEG, WebP)'}</span>
              </button>
            </div>

            <input
              type="url"
              value={block.meta.imageUrl?.startsWith('data:') ? '' : (block.meta.imageUrl ?? '')}
              onChange={(e) => updateMeta({ imageUrl: e.target.value })}
              placeholder={
                block.meta.imageUrl?.startsWith('data:')
                  ? 'Uploaded image attached (paste HTTPS URL to replace)'
                  : 'Or paste an https:// image URL…'
              }
              className="w-full h-9 px-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={block.meta.caption ?? ''}
                maxLength={240}
                onChange={(e) => updateMeta({ caption: e.target.value })}
                placeholder="Caption (optional)"
                className="flex-1 h-9 px-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent)]"
              />
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] w-fit">
                {(['wide', 'standard', 'square'] as const).map((aspect) => (
                  <button
                    key={aspect}
                    type="button"
                    onClick={() => updateMeta({ aspect })}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md capitalize cursor-pointer ${
                      (block.meta.aspect ?? 'wide') === aspect
                        ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {aspect}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {block.type === 'code' && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden">
            <div className="flex items-center justify-between px-3 h-10 border-b border-[var(--border-subtle)] bg-[var(--surface-elevated)]">
              <select
                value={block.meta.language ?? 'typescript'}
                onChange={(e) => updateMeta({ language: e.target.value })}
                aria-label="Code language"
                className="bg-transparent font-mono text-xs text-[var(--text-primary)] focus:outline-none cursor-pointer"
              >
                {CODE_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang} className="bg-[var(--surface)] text-[var(--text-primary)]">
                    {lang}
                  </option>
                ))}
              </select>
              <span className="text-[11px] text-[var(--text-muted)]">Plain text / source code</span>
            </div>
            <textarea
              ref={primaryInputRef as React.RefObject<HTMLTextAreaElement>}
              value={block.content}
              rows={Math.max(4, Math.min(18, block.content.split('\n').length + 1))}
              maxLength={20000}
              spellCheck={false}
              onChange={(e) => onChange(block.id, { content: e.target.value })}
              placeholder="// Paste or write code…"
              className="w-full p-4 bg-transparent font-mono text-[13px] leading-[1.65] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none resize-y"
            />
          </div>
        )}

        {/* Inline slash insert popover */}
        {slashMode !== 'closed' && (
          <div className="mt-3">
            <SlashMenu
              externalQuery={slashMode === 'inline' ? inlineSlashQuery : undefined}
              highlightedIndex={slashMode === 'inline' ? inlineSlashIdx : undefined}
              onSelect={handleSelectSlashBlock}
              onClose={() => {
                setSlashMode('closed');
                setInlineSlashQuery('');
              }}
            />
          </div>
        )}
      </div>
    </Reorder.Item>
  );
}
