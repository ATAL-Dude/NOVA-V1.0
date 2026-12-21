import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Clock, Info } from 'lucide-react';
import { Button } from './Button';

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`nova-skeleton rounded-lg ${className}`} />;
}

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6 border border-dashed border-[var(--border-subtle)] rounded-xl bg-[var(--surface)]">
      {icon && (
        <div className="mb-4 text-[var(--text-muted)]" aria-hidden="true">
          {icon}
        </div>
      )}
      <h3 className="text-lg font-semibold text-[var(--text-primary)]">{title}</h3>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
        {description}
      </p>
      {actionLabel && onAction && (
        <div className="mt-6">
          <Button variant="secondary" size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

export interface ErrorBannerProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export function ErrorBanner({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Try again',
}: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)]"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-[var(--danger)] shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">{title}</p>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} className="self-start sm:self-center">
          {retryLabel}
        </Button>
      )}
    </div>
  );
}

export type StatusTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

const statusConfig: Record<StatusTone, { colorClass: string; Icon: typeof Info }> = {
  neutral: { colorClass: 'text-[var(--text-secondary)]', Icon: Clock },
  success: { colorClass: 'text-[var(--success)]', Icon: CheckCircle2 },
  warning: { colorClass: 'text-[var(--warning)]', Icon: Clock },
  danger: { colorClass: 'text-[var(--danger)]', Icon: AlertCircle },
  info: { colorClass: 'text-[var(--accent)]', Icon: Info },
};

export function StatusLabel({ tone = 'neutral', label }: { tone?: StatusTone; label: string }) {
  const { colorClass, Icon } = statusConfig[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${colorClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export interface SectionHeadingProps {
  index?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function SectionHeading({ index, title, description, action }: SectionHeadingProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
      <div className="max-w-2xl">
        <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
          {index ? <span className="font-mono text-[var(--text-muted)] mr-2.5 text-lg font-normal tabular-nums">{index}.</span> : null}
          {title}
        </h2>
        {description && (
          <p className="mt-2.5 text-[15px] leading-relaxed text-[var(--text-secondary)]">
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
