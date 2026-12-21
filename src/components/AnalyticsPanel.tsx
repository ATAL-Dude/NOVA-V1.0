import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { motion } from 'framer-motion';
import { Eye, EyeOff, RefreshCw } from 'lucide-react';
import { fetchAnalyticsSnapshot, type AnalyticsSnapshot } from '../lib/platformStore';
import type { LoginSeriesPoint } from '../types/platform';
import { Button, Skeleton, StatusLabel } from './ui';

export interface AnalyticsPanelProps {
  user: User | null;
  hasGmailToken: boolean;
  serverHealthy: boolean;
}

interface ChartPoint {
  x: number;
  y: number;
  data: LoginSeriesPoint;
}

/**
 * Converts ordered (x, y) points into a smooth Catmull-Rom cubic Bezier SVG path.
 */
function buildSmoothCurvePath(points: ChartPoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  const tension = 0.22;

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp1y = p1.y + (p2.y - p0.y) * tension;
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const cp2y = p2.y - (p3.y - p1.y) * tension;

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }

  return d;
}

function SmoothLoginAreaChart({
  series,
  masked,
}: {
  series: LoginSeriesPoint[];
  masked: boolean;
}) {
  const gradientId = useId();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 640;
  const height = 220;
  const padX = 28;
  const padTop = 22;
  const padBottom = 34;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const { points, linePath, areaPath, maxY } = useMemo(() => {
    const safeSeries = series.length > 0 ? series : [];
    const peak = Math.max(4, ...safeSeries.map((s) => s.total));
    const stepX = safeSeries.length > 1 ? plotW / (safeSeries.length - 1) : 0;

    const pts: ChartPoint[] = safeSeries.map((item, idx) => {
      const x = padX + idx * stepX;
      const ratio = item.total / peak;
      const y = padTop + plotH - ratio * plotH;
      return { x, y, data: item };
    });

    const line = buildSmoothCurvePath(pts);
    const area =
      pts.length > 0
        ? `${line} L ${pts[pts.length - 1].x.toFixed(2)} ${(padTop + plotH).toFixed(2)} L ${pts[0].x.toFixed(2)} ${(padTop + plotH).toFixed(2)} Z`
        : '';

    return { points: pts, linePath: line, areaPath: area, maxY: peak };
  }, [plotH, plotW, series]);

  const activePoint =
    hoveredIdx !== null && points[hoveredIdx]
      ? points[hoveredIdx]
      : points.length > 0
      ? points[points.length - 1]
      : null;

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden">
      <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            10-Day Login Activity Curve
          </h3>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Hover any day to inspect Owner, Member, and Visitor sign-ins
          </p>
        </div>
        {activePoint && !masked && (
          <div className="flex items-center gap-3 text-xs tabular-nums">
            <span className="font-medium text-[var(--text-primary)]">
              {activePoint.data.label}: {activePoint.data.total}
            </span>
            <span className="text-[var(--text-muted)]">
              O:{activePoint.data.owners} · M:{activePoint.data.members} · V:{activePoint.data.visitors}
            </span>
          </div>
        )}
      </div>

      <div className={`p-4 sm:p-5 transition-all duration-200 ${masked ? 'blur-md select-none pointer-events-none' : ''}`}>
        {points.length === 0 ? (
          <p className="py-12 text-center text-xs text-[var(--text-muted)]">
            No timeline points available yet.
          </p>
        ) : (
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-56 overflow-visible"
            role="img"
            aria-label="Smooth login trend area chart"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--highlight)" stopOpacity="0.34" />
                <stop offset="100%" stopColor="var(--highlight)" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Horizontal subtle grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((step) => {
              const y = padTop + plotH - step * plotH;
              const tickVal = Math.round(step * maxY);
              return (
                <g key={step}>
                  <line
                    x1={padX}
                    y1={y}
                    x2={width - padX}
                    y2={y}
                    stroke="var(--border-subtle)"
                    strokeDasharray="3 4"
                    strokeWidth="1"
                  />
                  <text
                    x={padX - 6}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="10"
                    fill="var(--text-muted)"
                    className="tabular-nums"
                  >
                    {tickVal}
                  </text>
                </g>
              );
            })}

            {/* Area fill */}
            <motion.path
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.45 }}
              d={areaPath}
              fill={`url(#${gradientId})`}
            />

            {/* Smooth Bezier curve */}
            <motion.path
              initial={{ pathLength: 0, opacity: 0.4 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              d={linePath}
              fill="none"
              stroke="var(--highlight)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />

            {/* Vertical scrubber guide & point */}
            {hoveredIdx !== null && points[hoveredIdx] && (
              <line
                x1={points[hoveredIdx].x}
                y1={padTop}
                x2={points[hoveredIdx].x}
                y2={padTop + plotH}
                stroke="var(--highlight)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            )}

            {/* Data nodes & invisible hover hit columns */}
            {points.map((pt, idx) => {
              const isActive = hoveredIdx === idx;
              return (
                <g key={pt.data.dateKey}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isActive ? 5.5 : 3.2}
                    fill={isActive ? 'var(--surface)' : 'var(--highlight)'}
                    stroke="var(--highlight)"
                    strokeWidth={isActive ? 2.5 : 1.5}
                    className="transition-all duration-150"
                  />
                  {(idx === 0 || idx === points.length - 1 || idx % 2 === 0) && (
                    <text
                      x={pt.x}
                      y={height - 8}
                      textAnchor="middle"
                      fontSize="10"
                      fill={isActive ? 'var(--text-primary)' : 'var(--text-muted)'}
                    >
                      {pt.data.label}
                    </text>
                  )}
                  <rect
                    x={pt.x - plotW / Math.max(2, points.length * 2)}
                    y={padTop}
                    width={plotW / Math.max(1, points.length)}
                    height={plotH + 20}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(idx)}
                  />
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </div>
  );
}

export function AnalyticsPanel({
  user,
  hasGmailToken,
  serverHealthy,
}: AnalyticsPanelProps) {
  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [privacyHide, setPrivacyHide] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAnalyticsSnapshot();
      setSnapshot(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const kpis = snapshot
    ? [
        { label: 'Total Logins', value: snapshot.totalLogins, note: `${snapshot.uniqueUsers} unique users` },
        { label: 'Published Builds', value: snapshot.projectCount, note: `${snapshot.blockCount} overview blocks` },
        { label: 'Team Members', value: snapshot.memberCount, note: 'Directory profiles' },
        { label: 'Open Feedback', value: snapshot.feedbackOpen, note: `${snapshot.feedbackTotal} total notes` },
        { label: 'Public Replies', value: snapshot.commentCount, note: 'Across projects' },
        { label: 'Chat Messages', value: snapshot.chatCount, note: 'Channels & DMs' },
      ]
    : [];

  const activityBars = snapshot
    ? [
        { label: 'Overview Blocks', value: snapshot.blockCount },
        { label: 'Projects', value: snapshot.projectCount },
        { label: 'Public Replies', value: snapshot.commentCount },
        { label: 'Feedback Notes', value: snapshot.feedbackTotal },
        { label: 'Chat Messages', value: snapshot.chatCount },
      ]
    : [];
  const maxActivity = Math.max(1, ...activityBars.map((b) => b.value));

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent)] mb-1">
            Private Staff View · Shortcut Ctrl/⌘+Shift+A
          </p>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Analytics
          </h2>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Smooth login trends, engagement bars, and live integration health.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            iconLeft={privacyHide ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            onClick={() => setPrivacyHide((prev) => !prev)}
          >
            {privacyHide ? 'Show Metrics' : 'Hide Metrics'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            iconLeft={<RefreshCw className="w-3.5 h-3.5" />}
            loading={loading}
            onClick={() => void load()}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* KPI Grid */}
      {loading && !snapshot ? (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          {kpis.map((item) => (
            <div
              key={item.label}
              className="p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]"
            >
              <p className="text-xs text-[var(--text-muted)]">{item.label}</p>
              <p className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--highlight)] tabular-nums">
                {privacyHide ? '•••' : item.value.toLocaleString()}
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {privacyHide ? 'Hidden for privacy' : item.note}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Smooth Curved Area Graph */}
      <SmoothLoginAreaChart series={snapshot?.loginSeries ?? []} masked={privacyHide} />

      {/* Activity Bar Chart + Role Breakdown + Integration Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--border-subtle)]">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Workspace Activity Breakdown
            </h3>
          </div>
          <div className={`p-5 flex flex-col gap-4 transition-all ${privacyHide ? 'blur-sm select-none' : ''}`}>
            {activityBars.map((bar, idx) => {
              const pct = Math.max(4, Math.round((bar.value / maxActivity) * 100));
              return (
                <div key={bar.label} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--text-primary)]">{bar.label}</span>
                    <span className="text-[var(--text-muted)] tabular-nums">
                      {privacyHide ? '••' : bar.value}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${bar.value === 0 ? 0 : pct}%` }}
                      transition={{ duration: 0.5, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
                      className="h-full rounded-full bg-[var(--highlight)]"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-6">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--border-subtle)]">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Login Breakdown by Role
              </h3>
            </div>
            <div className={`p-5 flex flex-col gap-3.5 ${privacyHide ? 'blur-sm select-none' : ''}`}>
              {[
                { label: 'Owners', count: snapshot?.ownerLogins ?? 0 },
                { label: 'Team Members', count: snapshot?.memberLogins ?? 0 },
                { label: 'Visitors', count: snapshot?.visitorLogins ?? 0 },
              ].map((row) => {
                const total = Math.max(1, snapshot?.totalLogins ?? 1);
                const pct = Math.round((row.count / total) * 100);
                return (
                  <div key={row.label} className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-primary)]">{row.label}</span>
                      <span className="text-[var(--text-muted)] tabular-nums">
                        {row.count} ({snapshot?.totalLogins ? pct : 0}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${snapshot?.totalLogins ? pct : 0}%` }}
                        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                        className="h-full rounded-full bg-[var(--secondary)]"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--border-subtle)]">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Service Status
              </h3>
            </div>
            <div className="divide-y divide-[var(--border-subtle)] text-sm">
              {[
                {
                  name: 'Firebase Auth',
                  tone: user ? ('success' as const) : ('warning' as const),
                  label: user ? 'Signed in' : 'Passcode only',
                },
                {
                  name: 'Cloud Firestore',
                  tone: snapshot ? ('success' as const) : ('neutral' as const),
                  label: snapshot ? 'Connected' : 'Checking',
                },
                {
                  name: 'Gmail Integration',
                  tone: hasGmailToken ? ('success' as const) : ('neutral' as const),
                  label: hasGmailToken ? 'Connected' : 'Sign in to connect',
                },
                {
                  name: 'Express Auth API',
                  tone: serverHealthy ? ('success' as const) : ('danger' as const),
                  label: serverHealthy ? 'Healthy' : 'Offline',
                },
              ].map((svc) => (
                <div key={svc.name} className="px-5 py-3 flex items-center justify-between gap-4">
                  <span className="font-medium text-[var(--text-primary)]">{svc.name}</span>
                  <StatusLabel tone={svc.tone} label={svc.label} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Recent Login Events */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Recent Login History
          </h3>
          {privacyHide && (
            <span className="text-xs text-[var(--text-muted)]">Hidden</span>
          )}
        </div>
        {!snapshot || snapshot.recentLogins.length === 0 ? (
          <p className="p-6 text-sm text-[var(--text-muted)]">
            No login events recorded yet. Sign-ins with verified Google accounts will appear here automatically.
          </p>
        ) : (
          <div className={`overflow-x-auto transition-all ${privacyHide ? 'blur-sm select-none' : ''}`}>
            <table className="w-full text-left border-collapse min-w-[520px]">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs font-medium text-[var(--text-muted)]">
                  <th className="py-3 px-5">User</th>
                  <th className="py-3 px-5">Role</th>
                  <th className="py-3 px-5">Method</th>
                  <th className="py-3 px-5 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                {snapshot.recentLogins.map((evt) => (
                  <tr key={evt.id}>
                    <td className="py-3 px-5 font-medium text-[var(--text-primary)]">
                      {privacyHide ? 'Masked User' : evt.displayName}
                    </td>
                    <td className="py-3 px-5 capitalize text-[var(--text-secondary)]">
                      {evt.role}
                    </td>
                    <td className="py-3 px-5 capitalize text-[var(--text-muted)]">
                      {evt.method}
                    </td>
                    <td className="py-3 px-5 text-right text-xs text-[var(--text-muted)] tabular-nums">
                      {evt.createdAtMs ? new Date(evt.createdAtMs).toLocaleString() : 'Just now'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
