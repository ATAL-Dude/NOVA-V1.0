import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowUpRight,
  BrainCircuit,
  FileAudio,
  Globe,
  ImagePlus,
  Layers,
  Lock,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  fetchProjects,
  fetchReleases,
  fetchTeamMembers,
} from '../lib/platformStore';
import {
  deleteResearchReport,
  fetchResearchReports,
  runDeepSearchStream,
  runGoogleSearchData,
  runSmartMatchSearch,
  saveResearchReport,
} from '../lib/sqlDataStore';
import type { RouteId } from '../types/navigation';
import type { UserAccessLevel } from '../types/overview';
import type { ProjectItem, ReleaseEntry, TeamMemberProfile } from '../types/platform';
import type {
  DeepSearchExtractedRow,
  GoogleSearchResponse,
  ResearchSource,
  SavedResearchReport,
  SmartMatchCatalogItem,
  SmartMatchMediaPayload,
  SmartMatchResponse,
} from '../types/sqlData';
import {
  Button,
  EmptyState,
  ErrorBanner,
  Input,
  StatusLabel,
} from './ui';

export type SearchEngineMode = 'smart' | 'google' | 'deep';

export interface SearchSqlWorkbenchProps {
  user: User | null;
  authToken?: string | null;
  sessionUser?: { uid?: string; email: string; username: string; role: string } | null;
  accessLevel: UserAccessLevel;
  isStaff: boolean;
  onOpenAccount: () => void;
  onNavigate: (route: RouteId) => void;
  onNotify: (tone: 'info' | 'success' | 'error', message: string) => void;
  initialQuery?: string;
  initialMode?: SearchEngineMode;
  onConsumedSeed?: () => void;
}

export function SearchSqlWorkbench({
  user,
  authToken = null,
  sessionUser = null,
  accessLevel,
  isStaff,
  onOpenAccount,
  onNavigate,
  onNotify,
  initialQuery = '',
  initialMode = 'smart',
  onConsumedSeed,
}: SearchSqlWorkbenchProps) {
  const isVerifiedUser = Boolean(authToken || (user && user.emailVerified));
  const activeUid = sessionUser?.uid || user?.uid || '';
  const activeDisplayName =
    sessionUser?.username || user?.displayName || sessionUser?.email || user?.email || 'NOVA User';
  const effectiveRoleLabel =
    sessionUser?.role === 'owner' || accessLevel === 'owner'
      ? 'owner'
      : sessionUser?.role === 'member' || accessLevel === 'member'
      ? 'member'
      : sessionUser
      ? 'user'
      : accessLevel;

  const [searchMode, setSearchMode] = useState<SearchEngineMode>(initialMode);
  const [queryText, setQueryText] = useState(initialQuery);
  const [focusUrlsText, setFocusUrlsText] = useState('');

  // Live site entities for Smart Match
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [members, setMembers] = useState<TeamMemberProfile[]>([]);
  const [releases, setReleases] = useState<ReleaseEntry[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  // Saved search / deep research reports
  const [reports, setReports] = useState<SavedResearchReport[]>([]);

  // Search results state
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [smartMedia, setSmartMedia] = useState<(SmartMatchMediaPayload & { previewUrl?: string }) | null>(null);
  const smartFileInputRef = useRef<HTMLInputElement | null>(null);
  const [smartResult, setSmartResult] = useState<SmartMatchResponse | null>(null);
  const [googleResult, setGoogleResult] = useState<GoogleSearchResponse | null>(null);
  const [deepThoughts, setDeepThoughts] = useState<string[]>([]);
  const [deepAnswer, setDeepAnswer] = useState('');
  const [deepSources, setDeepSources] = useState<ResearchSource[]>([]);
  const [deepRows, setDeepRows] = useState<DeepSearchExtractedRow[]>([]);
  const [savingReport, setSavingReport] = useState(false);

  const loadSearchState = useCallback(async () => {
    setLoadingData(true);
    try {
      const [projList, memList, relList, reportsList] = await Promise.all([
        fetchProjects(isStaff),
        fetchTeamMembers(),
        fetchReleases(isStaff),
        fetchResearchReports(user, isStaff, authToken),
      ]);
      setProjects(projList);
      setMembers(memList);
      setReleases(relList);
      setReports(reportsList);
    } finally {
      setLoadingData(false);
    }
  }, [authToken, isStaff, user]);

  useEffect(() => {
    void loadSearchState();
  }, [loadSearchState]);

  // Smart Match catalog combining projects, team, and releases
  const smartCatalog = useMemo<SmartMatchCatalogItem[]>(() => {
    const items: SmartMatchCatalogItem[] = [];
    for (const p of projects) {
      items.push({
        id: `proj:${p.id}`,
        kind: 'project',
        title: p.name,
        subtitle: `${p.category} · ${p.status}`,
        tags: p.technologies,
        body: p.summary,
        route: 'projects',
        refId: p.id,
      });
    }
    for (const m of members) {
      items.push({
        id: `team:${m.id}`,
        kind: 'team',
        title: m.name,
        subtitle: `${m.title} (${m.role})`,
        tags: m.skills,
        body: m.bio,
        route: 'team',
        refId: m.id,
      });
    }
    for (const r of releases) {
      const releaseDate = r.createdAtMs ? new Date(r.createdAtMs).toISOString().slice(0, 10) : 'Recent';
      items.push({
        id: `rel:${r.id}`,
        kind: 'release',
        title: `${r.version} — ${r.title}`,
        subtitle: `${r.category} · ${releaseDate}`,
        tags: [r.category, r.version],
        body: r.summary,
        route: 'updates',
        refId: r.id,
      });
    }
    return items;
  }, [members, projects, releases]);

  const handleAttachSmartMedia = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setSearchError('Please choose an image or audio file smaller than 4 MB.');
      return;
    }
    const mime = (file.type || '').toLowerCase();
    if (!mime.startsWith('image/') && !mime.startsWith('audio/')) {
      setSearchError('Only image (PNG, JPEG, WebP) and audio (MP3, WAV, OGG, WebM) files are supported.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        setSearchError('Could not read the selected media file.');
        return;
      }
      setSearchError(null);
      setSmartMedia({
        data: result.slice(commaIdx + 1),
        mimeType: mime,
        name: file.name,
        previewUrl: mime.startsWith('image/') ? result : undefined,
      });
    };
    reader.onerror = () => {
      setSearchError('Failed to read the selected media file.');
    };
    reader.readAsDataURL(file);
  };

  const executeSearch = useCallback(
    async (explicitQuery?: string, explicitMode?: SearchEngineMode) => {
      const q = (explicitQuery ?? queryText).trim();
      const mode = explicitMode ?? searchMode;
      const hasMedia = mode === 'smart' && Boolean(smartMedia);
      if (!q && !hasMedia) {
        setSearchError(
          mode === 'smart'
            ? 'Enter a search query or attach an image/audio file first.'
            : 'Enter a query or research question first.'
        );
        return;
      }

      setSearching(true);
      setSearchError(null);

      try {
        if (mode === 'smart') {
          const mediaPayload = smartMedia
            ? { data: smartMedia.data, mimeType: smartMedia.mimeType, name: smartMedia.name }
            : null;
          const result = await runSmartMatchSearch(q, smartCatalog, mediaPayload);
          setSmartResult(result);
        } else if (mode === 'google') {
          const result = await runGoogleSearchData(q);
          setGoogleResult(result);
        } else {
          setDeepThoughts([]);
          setDeepAnswer('');
          setDeepSources([]);
          setDeepRows([]);
          const urls = focusUrlsText
            .split(/[\n,\s]+/)
            .map((u) => u.trim())
            .filter(Boolean);

          await runDeepSearchStream(q, urls, {
            onThought: (text) => setDeepThoughts((prev) => [...prev.slice(-12), text]),
            onDelta: (text) => setDeepAnswer((prev) => prev + text),
            onComplete: (payload) => {
              setDeepAnswer(payload.answer);
              setDeepSources(payload.sources);
              setDeepRows(payload.extractedRows);
            },
          });
        }
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'Search request failed.');
      } finally {
        setSearching(false);
      }
    },
    [focusUrlsText, queryText, searchMode, smartCatalog, smartMedia]
  );

  // Run initial query passed from Command Palette
  useEffect(() => {
    if (initialQuery && smartCatalog.length > 0) {
      setSearchMode(initialMode);
      setQueryText(initialQuery);
      void executeSearch(initialQuery, initialMode);
      onConsumedSeed?.();
    }
  }, [executeSearch, initialMode, initialQuery, onConsumedSeed, smartCatalog.length]);

  const handleSaveCurrentReport = async (
    mode: SearchEngineMode,
    summary: string,
    sources: ResearchSource[]
  ) => {
    if (!isVerifiedUser) {
      onOpenAccount();
      return;
    }
    setSavingReport(true);
    try {
      const saved = await saveResearchReport(
        user,
        {
          mode,
          query: queryText.trim() || `${mode} search`,
          summary,
          sources,
          visibility: isStaff ? 'team' : 'private',
        },
        authToken
      );
      setReports((prev) => [saved, ...prev]);
      onNotify('success', 'Saved search report.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save search report.');
    } finally {
      setSavingReport(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Search Status Strip */}
      <div className="p-4 sm:p-5 rounded-xl bg-[var(--surface)] border border-[var(--border-subtle)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Smart &amp; Deep Search
              </h2>
              <StatusLabel
                tone={isVerifiedUser ? 'success' : 'neutral'}
                label={isVerifiedUser ? `Authenticated · ${effectiveRoleLabel}` : 'Read-only public view'}
              />
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {isVerifiedUser
                ? `Signed in as ${activeDisplayName}. Run searches and save verified research reports.`
                : 'Sign in with your Gmail ID and password to save research reports and citations.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isVerifiedUser ? (
            <Button size="sm" variant="primary" onClick={onOpenAccount} iconLeft={<Lock className="w-3.5 h-3.5" />}>
              Sign in to Save Reports
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void loadSearchState()}
              iconLeft={<RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />}
            >
              Refresh Index
            </Button>
          )}
        </div>
      </div>

      {/* SMART SEARCH & MATCH + GOOGLE SEARCH DATA + DEEP SEARCH */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 flex flex-col gap-5">
          <div className="p-5 sm:p-6 rounded-xl bg-[var(--surface)] border border-[var(--border-subtle)] flex flex-col gap-4">
            {/* 3 Search Mode Tabs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                {
                  id: 'smart' as const,
                  title: 'Smart Search & Match',
                  desc: 'Semantic cosine similarity across text, image & audio',
                  Icon: Sparkles,
                },
                {
                  id: 'google' as const,
                  title: 'Google Search Data',
                  desc: 'Live grounded web search answers & source links',
                  Icon: Globe,
                },
                {
                  id: 'deep' as const,
                  title: 'Deep Search',
                  desc: 'Multi-step reasoning & structured findings extraction',
                  Icon: BrainCircuit,
                },
              ].map((tab) => {
                const active = searchMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setSearchMode(tab.id);
                      setSearchError(null);
                    }}
                    className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--canvas)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                      <tab.Icon className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>{tab.title}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-1 leading-snug">
                      {tab.desc}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Search Input Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void executeSearch();
              }}
              className="flex flex-col gap-3"
            >
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="flex-1">
                  <Input
                    value={queryText}
                    onChange={(e) => setQueryText(e.target.value)}
                    placeholder={
                      searchMode === 'smart'
                        ? 'Search text or attach an image/audio clip to match NOVA records…'
                        : searchMode === 'google'
                        ? 'e.g. Latest CAN-FD transceivers and STM32H7 motor control benchmarks…'
                        : 'e.g. Compare strain-wave vs cycloidal robotic actuators for 40Nm manipulators…'
                    }
                  />
                </div>
                {searchMode === 'smart' && (
                  <>
                    <input
                      ref={smartFileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/webm,audio/mp4,audio/aac"
                      className="hidden"
                      onChange={handleAttachSmartMedia}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      iconLeft={<ImagePlus className="w-4 h-4" />}
                      onClick={() => smartFileInputRef.current?.click()}
                    >
                      Image / Audio
                    </Button>
                  </>
                )}
                <Button
                  type="submit"
                  loading={searching}
                  iconLeft={<Search className="w-4 h-4" />}
                >
                  {searchMode === 'smart'
                    ? 'Run Smart Match'
                    : searchMode === 'google'
                    ? 'Search Google Data'
                    : 'Run Deep Search'}
                </Button>
              </div>

              {searchMode === 'smart' && smartMedia && (
                <div className="p-2.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {smartMedia.previewUrl ? (
                      <img
                        src={smartMedia.previewUrl}
                        alt={smartMedia.name}
                        className="w-9 h-9 rounded object-cover border border-[var(--border-subtle)] shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded bg-[var(--surface)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                        <FileAudio className="w-4 h-4 text-[var(--accent)]" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {smartMedia.name}
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {smartMedia.mimeType} · Multimodal embedding active
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSmartMedia(null)}
                    aria-label="Remove attached media"
                    className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {searchMode === 'deep' && (
                <Input
                  label="Optional Reference URLs (comma or space separated)"
                  value={focusUrlsText}
                  onChange={(e) => setFocusUrlsText(e.target.value)}
                  placeholder="https://example.com/spec-sheet"
                />
              )}
            </form>

            {searchError && <ErrorBanner message={searchError} />}
          </div>

          {/* Smart Match Output */}
          {searchMode === 'smart' && smartResult && (
            <div className="p-5 sm:p-6 rounded-xl bg-[var(--surface)] border border-[var(--border-subtle)] flex flex-col gap-4">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Smart Match Results
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  {smartResult.intentSummary}
                </p>
              </div>

              {smartResult.matches.length === 0 ? (
                <EmptyState
                  title="No strong matches"
                  description="Try broader keywords or switch to Google Search Data for external web results."
                />
              ) : (
                <div className="grid grid-cols-1 gap-3">
                  {smartResult.matches.map((hit) => {
                    const catalogItem = smartCatalog.find((c) => c.id === hit.id);
                    return (
                      <div
                        key={hit.id}
                        className="p-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--canvas)] flex flex-col gap-2"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-[var(--surface-elevated)] border border-[var(--border-subtle)] font-mono text-[11px] uppercase text-[var(--highlight)]">
                                {hit.kind}
                              </span>
                              <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                                {hit.title}
                              </h4>
                            </div>
                            <p className="text-xs text-[var(--text-secondary)] mt-1">
                              {hit.reason}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="font-mono text-sm font-semibold text-[var(--highlight)]">
                              {hit.score}%
                            </span>
                            <p className="text-[10px] text-[var(--text-muted)]">match</p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap gap-1.5">
                            {hit.matchedKeywords.map((kw) => (
                              <span
                                key={kw}
                                className="px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]"
                              >
                                {kw}
                              </span>
                            ))}
                          </div>

                          {catalogItem?.route && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => onNavigate(catalogItem.route!)}
                              iconRight={<ArrowUpRight className="w-3.5 h-3.5" />}
                            >
                              Open
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Google Search Data Output */}
          {searchMode === 'google' && googleResult && (
            <div className="p-5 sm:p-6 rounded-xl bg-[var(--surface)] border border-[var(--border-subtle)] flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Google Search Grounded Synthesis
                  </h3>
                  {googleResult.searchQueries.length > 0 && (
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Queries: {googleResult.searchQueries.join(' · ')}
                    </p>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={savingReport}
                  iconLeft={<Save className="w-3.5 h-3.5" />}
                  onClick={() =>
                    void handleSaveCurrentReport('google', googleResult.answer, googleResult.sources)
                  }
                >
                  Save Report
                </Button>
              </div>

              <div className="p-4 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
                {googleResult.answer}
              </div>

              {googleResult.sources.length > 0 && (
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    Grounded Citations ({googleResult.sources.length})
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {googleResult.sources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--canvas)] hover:border-[var(--border-strong)] flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[var(--text-primary)] truncate">
                            {src.title}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate">{src.url}</p>
                        </div>
                        <ArrowUpRight className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Deep Search Streaming & Structured Findings Output */}
          {searchMode === 'deep' && (searching || deepAnswer || deepThoughts.length > 0) && (
            <div className="p-5 sm:p-6 rounded-xl bg-[var(--surface)] border border-[var(--border-subtle)] flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Deep Search Report
                  </h3>
                  {searching && <StatusLabel tone="info" label="Streaming research…" />}
                </div>

                {!searching && deepAnswer && (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={savingReport}
                    iconLeft={<Save className="w-3.5 h-3.5" />}
                    onClick={() => void handleSaveCurrentReport('deep', deepAnswer, deepSources)}
                  >
                    Save Report
                  </Button>
                )}
              </div>

              {deepThoughts.length > 0 && (
                <div className="p-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] flex flex-col gap-1">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent)]">
                    Research Reasoning Steps
                  </p>
                  {deepThoughts.slice(-4).map((t, idx) => (
                    <p key={idx} className="text-xs text-[var(--text-secondary)]">
                      {t}
                    </p>
                  ))}
                </div>
              )}

              {deepAnswer && (
                <div className="p-4 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
                  {deepAnswer}
                </div>
              )}

              {deepRows.length > 0 && (
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    Structured Findings ({deepRows.length})
                  </p>
                  <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[var(--surface-elevated)] border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                          <th className="py-2 px-3 font-medium">Topic</th>
                          <th className="py-2 px-3 font-medium">Metric</th>
                          <th className="py-2 px-3 font-medium">Value</th>
                          <th className="py-2 px-3 font-medium">Source</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {deepRows.map((row, idx) => (
                          <tr key={idx} className="bg-[var(--canvas)]">
                            <td className="py-2 px-3 text-[var(--text-primary)] font-medium">{row.topic}</td>
                            <td className="py-2 px-3 text-[var(--text-secondary)]">{row.metric}</td>
                            <td className="py-2 px-3 font-mono text-[var(--highlight)]">{row.value}</td>
                            <td className="py-2 px-3 truncate max-w-[200px]">
                              {/^https?:\/\//i.test(row.source_url) ? (
                                <a
                                  href={row.source_url}
                                  target="_blank"
                                  rel="noreferrer noopener"
                                  className="text-[var(--secondary)] hover:underline"
                                >
                                  {row.source_url}
                                </a>
                              ) : (
                                <span className="text-[var(--text-muted)]">{row.source_url}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {deepSources.length > 0 && (
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    Verified Citations ({deepSources.length})
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {deepSources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--canvas)] hover:border-[var(--border-strong)] flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[var(--text-primary)] truncate">{src.title}</p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate">{src.url}</p>
                        </div>
                        <ArrowUpRight className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Sidebar: Saved Research Reports */}
        <div className="lg:col-span-4 p-5 rounded-xl bg-[var(--surface)] border border-[var(--border-subtle)] flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[var(--accent)]" />
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Saved Research Reports
              </h3>
            </div>
            <span className="font-mono text-xs text-[var(--highlight)]">{reports.length}</span>
          </div>

          {reports.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed py-4">
              Save Google Search or Deep Search findings to store verified reports and citations.
            </p>
          ) : (
            <div className="flex flex-col gap-2.5 max-h-[520px] overflow-y-auto pr-1">
              {reports.map((rep) => {
                const canDelete = Boolean(
                  isVerifiedUser &&
                    (rep.ownerUid === activeUid ||
                      accessLevel === 'owner' ||
                      sessionUser?.role === 'owner')
                );
                return (
                  <div
                    key={rep.id}
                    className="p-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--canvas)] flex flex-col gap-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setQueryText(rep.query);
                          if (rep.mode === 'google') {
                            setSearchMode('google');
                            setGoogleResult({
                              answer: rep.summary,
                              sources: rep.sources,
                              searchQueries: [],
                            });
                          } else if (rep.mode === 'deep') {
                            setSearchMode('deep');
                            setDeepThoughts([]);
                            setDeepAnswer(rep.summary);
                            setDeepSources(rep.sources);
                            setDeepRows([]);
                          }
                        }}
                        className="text-left text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent)] transition-colors cursor-pointer line-clamp-2"
                      >
                        {rep.query}
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteResearchReport(rep.id, authToken);
                            setReports((prev) => prev.filter((item) => item.id !== rep.id));
                            onNotify('info', 'Report deleted.');
                          }}
                          aria-label="Delete saved report"
                          className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                      <span className="font-mono uppercase">{rep.mode}</span>
                      <span>{rep.ownerName} · {rep.visibility}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
