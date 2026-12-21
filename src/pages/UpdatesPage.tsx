import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowUpRight, Check, Copy, Newspaper, Plus, Search } from 'lucide-react';
import { fetchReleases } from '../lib/platformStore';
import { SEED_RELEASES, type ReleaseCategory, type ReleaseEntry } from '../types/platform';
import type { RouteId } from '../types/navigation';
import type { UserAccessLevel } from '../types/overview';
import { Button, EmptyState, Skeleton } from '../components/ui';

const CATEGORIES: ('All' | ReleaseCategory)[] = [
  'All',
  'Release',
  'Hardware',
  'Firmware',
  'Fix',
  'Announcement',
];

export interface UpdatesPageProps {
  accessLevel: UserAccessLevel;
  hasPassSession: boolean;
  onNavigate: (route: RouteId) => void;
  onSelectProject: (projectId: string) => void;
  onOpenManageReleases: () => void;
}

export function UpdatesPage({
  accessLevel,
  hasPassSession,
  onNavigate,
  onSelectProject,
  onOpenManageReleases,
}: UpdatesPageProps) {
  const [releases, setReleases] = useState<ReleaseEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<'All' | ReleaseCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const isStaff = accessLevel === 'owner' || accessLevel === 'member' || hasPassSession;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchReleases(false);
      setReleases(data.length > 0 ? data : SEED_RELEASES);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return releases.filter((rel) => {
      if (category !== 'All' && rel.category !== category) return false;
      if (!q) return true;
      return (
        rel.version.toLowerCase().includes(q) ||
        rel.title.toLowerCase().includes(q) ||
        rel.summary.toLowerCase().includes(q) ||
        rel.projectName.toLowerCase().includes(q)
      );
    });
  }, [category, releases, searchQuery]);

  const handleCopyVersion = async (rel: ReleaseEntry) => {
    try {
      await navigator.clipboard.writeText(`${rel.version} — ${rel.title}`);
      setCopiedId(rel.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === rel.id ? null : prev)), 1600);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="max-w-[1040px] mx-auto px-5 sm:px-8 py-14 sm:py-20">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pb-8 border-b border-[var(--border-subtle)]">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-[var(--text-muted)] mb-2">
            Engineering Changelog · {releases.length} Milestones
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--text-primary)]">
            Updates & Releases
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-[var(--text-secondary)]">
            Chronological hardware revisions, firmware builds, bug fixes, and laboratory releases from the NOVA team.
          </p>
        </div>

        {isStaff && (
          <Button
            size="sm"
            variant="secondary"
            iconLeft={<Plus className="w-3.5 h-3.5" />}
            onClick={onOpenManageReleases}
          >
            Post Release
          </Button>
        )}
      </div>

      {/* Filters */}
      <div className="mt-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--surface-elevated)] w-fit max-w-full overflow-x-auto border border-[var(--border-subtle)]">
          {CATEGORIES.map((item) => {
            const active = category === item;
            return (
              <button
                key={item}
                type="button"
                onClick={() => setCategory(item)}
                className={`relative px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="updates-category-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-md bg-[var(--surface)] shadow-sm border border-[var(--border-subtle)]"
                  />
                )}
                <span className="relative z-10">{item}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72">
          <Search
            className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search version, project, fix…"
            aria-label="Search releases"
            className="w-full h-10 pl-10 pr-3.5 rounded-lg bg-[var(--surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>
      </div>

      {/* Chronological Timeline */}
      <div className="mt-10">
        {loading ? (
          <div className="flex flex-col gap-5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="p-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] flex flex-col gap-3">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-6 w-2/3" />
                <Skeleton className="h-16 w-full" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Newspaper className="w-8 h-8" />}
            title="No matching updates"
            description="Try clearing the search query or exploring active hardware and software builds in Projects."
            actionLabel="Explore Projects"
            onAction={() => onNavigate('projects')}
          />
        ) : (
          <div className="relative sm:pl-6 sm:border-l border-[var(--border-subtle)] flex flex-col gap-6">
            {filtered.map((rel, idx) => (
              <motion.article
                key={rel.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.22,
                  delay: Math.min(idx * 0.04, 0.2),
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="relative rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 hover:border-[var(--border-strong)] transition-colors"
              >
                <span
                  aria-hidden="true"
                  className="hidden sm:block absolute -left-[30px] top-7 w-2.5 h-2.5 rounded-full bg-[var(--accent)] ring-4 ring-[var(--canvas)]"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                    <span className="font-mono font-semibold text-[var(--accent)]">
                      {rel.version}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--text-secondary)] font-medium">{rel.category}</span>
                    {rel.createdAtMs ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <time className="tabular-nums">
                          {new Date(rel.createdAtMs).toLocaleDateString(undefined, {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })}
                        </time>
                      </>
                    ) : null}
                    {rel.authorName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{rel.authorName}</span>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCopyVersion(rel)}
                    title="Copy release reference"
                    className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                  >
                    {copiedId === rel.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                        <span className="text-[var(--success)]">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>

                <h2 className="mt-2.5 font-display text-lg sm:text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                  {rel.title}
                </h2>

                <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)] whitespace-pre-line">
                  {rel.summary}
                </p>

                {rel.projectId && (
                  <div className="mt-4 pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
                    <span className="text-xs text-[var(--text-muted)]">
                      Related build:{' '}
                      <strong className="text-[var(--text-primary)]">
                        {rel.projectName || 'View Project'}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectProject(rel.projectId)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      <span>Open build</span>
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </motion.article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
