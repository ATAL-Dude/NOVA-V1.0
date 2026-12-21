import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { AnimatePresence, Reorder, motion } from 'framer-motion';
import {
  ArrowRight,
  Check,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Search,
} from 'lucide-react';
import { fetchOverviewCanvas, saveOverviewCanvas } from '../../lib/overviewStore';
import {
  DEFAULT_OVERVIEW_BLOCKS,
  DEFAULT_OVERVIEW_META,
  createEmptyBlock,
  type BlockType,
  type OverviewBlock,
  type OverviewPageMeta,
  type UserAccessLevel,
} from '../../types/overview';
import type { RouteId } from '../../types/navigation';
import { EngineeringBackdrop } from '../EngineeringBackdrop';
import { Button, ConfirmDialog, ErrorBanner, Skeleton } from '../ui';
import { BlockItem } from './BlockItem';
import { ImageLightbox, type LightboxImage } from './ImageLightbox';
import { SlashMenu } from './SlashMenu';

export interface OverviewCanvasProps {
  user: User | null;
  accessLevel: UserAccessLevel;
  onOpenPalette: () => void;
  onNavigate: (route: RouteId) => void;
  onOpenAccount: () => void;
  onNotify: (tone: 'info' | 'success' | 'error', message: string) => void;
}

export function OverviewCanvas({
  user,
  accessLevel,
  onOpenPalette,
  onNavigate,
  onOpenAccount,
  onNotify,
}: OverviewCanvasProps) {
  const canEdit = Boolean(user) && (accessLevel === 'owner' || accessLevel === 'member');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasExistingMeta, setHasExistingMeta] = useState(false);

  const [savedMeta, setSavedMeta] = useState<OverviewPageMeta>(DEFAULT_OVERVIEW_META);
  const [savedBlocks, setSavedBlocks] = useState<OverviewBlock[]>(DEFAULT_OVERVIEW_BLOCKS);

  const [meta, setMeta] = useState<OverviewPageMeta>(DEFAULT_OVERVIEW_META);
  const [blocks, setBlocks] = useState<OverviewBlock[]>(DEFAULT_OVERVIEW_BLOCKS);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);

  const [editing, setEditing] = useState(false);
  const [showDraftsPreview, setShowDraftsPreview] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const [bottomSlashOpen, setBottomSlashOpen] = useState(false);
  const [revertDialogOpen, setRevertDialogOpen] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<LightboxImage | null>(null);
  const [focusBlockId, setFocusBlockId] = useState<string | null>(null);

  const loadCanvas = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchOverviewCanvas(canEdit);
      setSavedMeta(result.meta);
      setSavedBlocks(result.blocks);
      setMeta(result.meta);
      setBlocks(result.blocks);
      setHasExistingMeta(result.hasRemoteData);
      setDeletedIds([]);
      setDirty(false);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? 'Could not sync Overview content from Firestore. Showing the baseline layout.'
          : 'Unable to load Overview content.'
      );
    } finally {
      setLoading(false);
    }
  }, [canEdit]);

  useEffect(() => {
    void loadCanvas();
  }, [loadCanvas]);

  useEffect(() => {
    if (!canEdit && editing) {
      setEditing(false);
    }
  }, [canEdit, editing]);

  const handleSave = useCallback(async () => {
    if (!user || !canEdit || saving) return;
    setSaving(true);
    try {
      await saveOverviewCanvas({
        user,
        meta,
        hasExistingMeta,
        blocks,
        deletedBlockIds: deletedIds,
      });
      await loadCanvas();
      setJustSaved(true);
      onNotify('success', 'Overview saved and published to Firestore.');
      window.setTimeout(() => setJustSaved(false), 2200);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? 'Unable to save changes. Check permissions and URLs.' : 'Save failed.'
      );
    } finally {
      setSaving(false);
    }
  }, [blocks, canEdit, deletedIds, hasExistingMeta, loadCanvas, meta, onNotify, saving, user]);

  // Cmd/Ctrl + S shortcut when editing with unsaved changes
  useEffect(() => {
    if (!editing || !dirty) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dirty, editing, handleSave]);

  const handleMetaChange = (patch: Partial<OverviewPageMeta>) => {
    setMeta((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  };

  const handleBlockChange = (id: string, patch: Partial<OverviewBlock>) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
    setDirty(true);
  };

  const handleReorder = (nextOrder: OverviewBlock[]) => {
    setBlocks(nextOrder.map((b, i) => ({ ...b, order: i })));
    setDirty(true);
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= blocks.length) return;
    const copy = [...blocks];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    handleReorder(copy);
  };

  const handleDuplicate = (id: string) => {
    const idx = blocks.findIndex((b) => b.id === id);
    if (idx === -1) return;
    const source = blocks[idx];
    const clone: OverviewBlock = {
      ...createEmptyBlock(source.type, idx + 1),
      content: source.content,
      published: source.published,
      meta: structuredClone(source.meta),
    };
    const next = [...blocks];
    next.splice(idx + 1, 0, clone);
    handleReorder(next);
  };

  const handleDelete = (id: string, focusPrevious = false) => {
    const idx = blocks.findIndex((b) => b.id === id);
    const target = idx >= 0 ? blocks[idx] : undefined;
    if (!target) return;
    if (focusPrevious && idx > 0) {
      setFocusBlockId(blocks[idx - 1].id);
    }
    if (!target.isNew && target.createdAt) {
      setDeletedIds((prev) => [...prev, id]);
    }
    setBlocks((prev) => prev.filter((b) => b.id !== id).map((b, i) => ({ ...b, order: i })));
    setDirty(true);
  };

  const handleInsertAfter = (afterId: string | null, type: BlockType) => {
    const nextBlock = createEmptyBlock(type, blocks.length);
    setFocusBlockId(nextBlock.id);
    if (!afterId) {
      handleReorder([...blocks, nextBlock]);
      return;
    }
    const idx = blocks.findIndex((b) => b.id === afterId);
    const next = [...blocks];
    next.splice(idx === -1 ? next.length : idx + 1, 0, nextBlock);
    handleReorder(next);
  };

  const handleConvertBlock = (id: string, type: BlockType) => {
    const idx = blocks.findIndex((b) => b.id === id);
    if (idx === -1) return;
    const replacement = createEmptyBlock(type, idx);
    const next = [...blocks];
    next[idx] = {
      ...replacement,
      id: blocks[idx].id,
      published: blocks[idx].published,
      isNew: blocks[idx].isNew,
      createdAt: blocks[idx].createdAt,
    };
    setFocusBlockId(blocks[idx].id);
    handleReorder(next);
  };

  const handleRevert = () => {
    setMeta(savedMeta);
    setBlocks(savedBlocks);
    setDeletedIds([]);
    setDirty(false);
    setRevertDialogOpen(false);
    onNotify('info', 'Reverted unsaved changes.');
  };

  const draftCount = blocks.filter((b) => !b.published).length;
  const visibleBlocks =
    editing || (canEdit && showDraftsPreview)
      ? blocks
      : blocks.filter((b) => b.published !== false);

  return (
    <div>
      {/* Clean Centered Editorial Hero */}
      <section className="relative overflow-hidden border-b border-[var(--border-subtle)]">
        <EngineeringBackdrop />

        <div className="relative max-w-[1120px] mx-auto px-5 sm:px-8 pt-6 pb-20 sm:pb-28">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-12 sm:pb-16">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <span>{meta.kicker || 'Engineering Laboratory'}</span>
              {canEdit && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize text-[var(--text-secondary)]">
                    {accessLevel}
                  </span>
                </>
              )}
              {canEdit && draftCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[var(--warning)] tabular-nums">
                    {draftCount} {draftCount === 1 ? 'draft' : 'drafts'}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              {canEdit && !editing && draftCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowDraftsPreview((prev) => !prev)}
                  className="h-9 px-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title="Toggle whether draft blocks appear in preview"
                >
                  {showDraftsPreview ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">
                    {showDraftsPreview ? 'Showing Drafts' : 'Visitor View'}
                  </span>
                </button>
              )}

              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setBottomSlashOpen(false);
                    setEditing((prev) => !prev);
                  }}
                  className={`h-9 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    editing
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {editing ? <Eye className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                  <span>{editing ? 'Preview' : 'Edit Overview'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onOpenPalette}
                className="h-9 px-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Search</span>
                <kbd className="hidden sm:inline font-mono text-[11px] text-[var(--text-muted)]">
                  ⌘K
                </kbd>
              </button>
            </div>
          </div>

          {/* Centered Hero */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-3xl mx-auto text-center flex flex-col items-center"
          >
            {editing ? (
              <div className="w-full max-w-2xl flex flex-col items-center gap-3 mb-2">
                <input
                  type="text"
                  value={meta.kicker}
                  maxLength={120}
                  onChange={(e) => handleMetaChange({ kicker: e.target.value })}
                  placeholder="Kicker label…"
                  aria-label="Hero kicker"
                  className="w-full max-w-xs text-center text-xs font-medium text-[var(--text-secondary)] bg-[var(--surface)] border border-[var(--border-subtle)] rounded-lg px-3 py-1.5 focus:outline-none focus:border-[var(--accent)]"
                />
                <input
                  type="text"
                  value={meta.title}
                  maxLength={80}
                  onChange={(e) => handleMetaChange({ title: e.target.value })}
                  placeholder="NOVA"
                  aria-label="Hero title"
                  className="w-full text-center font-display font-bold tracking-[-0.03em] text-[var(--text-primary)] text-[clamp(3rem,6.5vw,5rem)] leading-[1.02] bg-transparent border-b border-dashed border-[var(--border-strong)] focus:border-[var(--accent)] focus:outline-none pb-1"
                />
                <textarea
                  value={meta.subtitle}
                  maxLength={320}
                  rows={2}
                  onChange={(e) => handleMetaChange({ subtitle: e.target.value })}
                  placeholder="One concise sentence about your laboratory…"
                  aria-label="Hero subtitle"
                  className="w-full text-center text-base sm:text-lg leading-relaxed text-[var(--text-secondary)] bg-[var(--surface)] border border-[var(--border-subtle)] rounded-lg px-4 py-2 focus:outline-none focus:border-[var(--accent)] resize-none"
                />
              </div>
            ) : (
              <>
                <h1 className="font-display font-bold tracking-[-0.035em] text-[var(--text-primary)] leading-[1.02] text-[clamp(3.25rem,7vw,5.25rem)]">
                  {meta.title || 'NOVA'}
                </h1>
                <p className="mt-6 max-w-2xl text-base sm:text-lg leading-relaxed text-[var(--text-secondary)]">
                  {meta.subtitle}
                </p>
              </>
            )}

            <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
              <Button
                size="lg"
                iconRight={<ArrowRight className="w-4 h-4" />}
                onClick={() => onNavigate('projects')}
              >
                Explore Projects
              </Button>
              <Button variant="secondary" size="lg" onClick={() => onNavigate('team')}>
                Meet the Team
              </Button>
            </div>

            {!user && (
              <button
                type="button"
                onClick={onOpenAccount}
                className="mt-8 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              >
                Team member? Sign in with your Gmail &amp; password to customize this page
              </button>
            )}
          </motion.div>
        </div>
      </section>

      {/* Notion-Style Customizable Overview Canvas */}
      <section className="max-w-[820px] mx-auto px-5 sm:px-8 py-16 sm:py-24">
        {loadError && (
          <div className="mb-8">
            <ErrorBanner
              title="Sync notice"
              message={loadError}
              onRetry={() => void loadCanvas()}
            />
          </div>
        )}

        {loading ? (
          <div className="flex flex-col gap-6">
            <Skeleton className="h-8 w-1/2" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-36 w-full" />
          </div>
        ) : editing ? (
          <div className="flex flex-col gap-3">
            <Reorder.Group
              axis="y"
              values={blocks}
              onReorder={handleReorder}
              className="flex flex-col gap-4"
            >
              {blocks.map((block, index) => (
                <BlockItem
                  key={block.id}
                  block={block}
                  index={index}
                  total={blocks.length}
                  editing
                  shouldFocus={focusBlockId === block.id}
                  onFocused={() => setFocusBlockId(null)}
                  user={user}
                  onChange={handleBlockChange}
                  onConvertBlock={handleConvertBlock}
                  onMove={handleMove}
                  onDuplicate={handleDuplicate}
                  onDelete={handleDelete}
                  onInsertAfter={(afterId, type) => handleInsertAfter(afterId, type)}
                  onOpenLightbox={setLightboxImage}
                  onNotify={onNotify}
                />
              ))}
            </Reorder.Group>

            {/* Bottom Add Block trigger */}
            <div className="pt-6 border-t border-dashed border-[var(--border-subtle)] flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  iconLeft={<Plus className="w-3.5 h-3.5" />}
                  onClick={() => setBottomSlashOpen((prev) => !prev)}
                >
                  Add Block
                </Button>
                <span className="text-xs text-[var(--text-muted)]">
                  Headings, checklists, lists, toggles, GitHub cards, code, images, or type &ldquo;/&rdquo; in prose
                </span>
              </div>
              <AnimatePresence>
                {bottomSlashOpen && (
                  <SlashMenu
                    onSelect={(type) => {
                      setBottomSlashOpen(false);
                      handleInsertAfter(null, type);
                    }}
                    onClose={() => setBottomSlashOpen(false)}
                  />
                )}
              </AnimatePresence>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-7">
            {visibleBlocks.length === 0 ? (
              <p className="py-16 text-center text-sm text-[var(--text-muted)]">
                No Overview sections published yet.
              </p>
            ) : (
              visibleBlocks.map((block, index) => (
                <motion.div
                  key={block.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.24,
                    delay: Math.min(index * 0.03, 0.2),
                    ease: [0.16, 1, 0.3, 1],
                  }}
                >
                  <BlockItem
                    block={block}
                    index={index}
                    total={visibleBlocks.length}
                    editing={false}
                    user={user}
                    onChange={handleBlockChange}
                    onMove={handleMove}
                    onDuplicate={handleDuplicate}
                    onDelete={handleDelete}
                    onInsertAfter={(afterId, type) => handleInsertAfter(afterId, type)}
                    onOpenLightbox={setLightboxImage}
                    onNotify={onNotify}
                  />
                </motion.div>
              ))
            )}
          </div>
        )}
      </section>

      {/* Floating Save / Revert Bar for Editors */}
      <AnimatePresence>
        {editing && (dirty || justSaved) && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-4 py-2.5 rounded-xl border border-[var(--border-strong)] nova-floating shadow-2xl"
          >
            <span className="text-xs font-medium text-[var(--text-secondary)] whitespace-nowrap">
              {saving ? 'Saving…' : justSaved && !dirty ? 'All changes saved' : 'Unsaved changes'}
            </span>
            {dirty && (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  iconLeft={<RotateCcw className="w-3.5 h-3.5" />}
                  disabled={saving}
                  onClick={() => setRevertDialogOpen(true)}
                >
                  Revert
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  loading={saving}
                  iconLeft={saving ? <Loader2 className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                  onClick={() => void handleSave()}
                >
                  Save Changes
                </Button>
              </>
            )}
            {justSaved && !dirty && (
              <Check className="w-4 h-4 text-[var(--success)]" aria-hidden="true" />
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={revertDialogOpen}
        title="Revert unsaved edits?"
        description="This discards all staged block changes and restores the last saved version from Firestore."
        confirmLabel="Revert Changes"
        cancelLabel="Keep Editing"
        variant="danger"
        onConfirm={handleRevert}
        onCancel={() => setRevertDialogOpen(false)}
      />

      <ImageLightbox image={lightboxImage} onClose={() => setLightboxImage(null)} />
    </div>
  );
}
