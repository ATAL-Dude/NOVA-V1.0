import type { User } from 'firebase/auth';
import { motion } from 'framer-motion';
import { SearchSqlWorkbench, type SearchEngineMode } from '../components/SearchSqlWorkbench';
import type { RouteId } from '../types/navigation';
import type { UserAccessLevel } from '../types/overview';

export interface SearchDataPageProps {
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

export function SearchDataPage({
  user,
  authToken = null,
  sessionUser = null,
  accessLevel,
  isStaff,
  onOpenAccount,
  onNavigate,
  onNotify,
  initialQuery,
  initialMode,
  onConsumedSeed,
}: SearchDataPageProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="max-w-[1200px] mx-auto px-5 sm:px-8 py-12 sm:py-16 flex flex-col gap-8"
    >
      <div className="flex flex-col gap-2 max-w-2xl">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--accent)]">
          Intelligence &amp; Search
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--text-primary)]">
          Smart &amp; Deep Search
        </h1>
        <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
          Run semantic Smart Match across NOVA projects and team profiles, query live Google Search
          data, and execute Deep Search synthesis.
        </p>
      </div>

      <SearchSqlWorkbench
        user={user}
        authToken={authToken}
        sessionUser={sessionUser}
        accessLevel={accessLevel}
        isStaff={isStaff}
        onOpenAccount={onOpenAccount}
        onNavigate={onNavigate}
        onNotify={onNotify}
        initialQuery={initialQuery}
        initialMode={initialMode}
        onConsumedSeed={onConsumedSeed}
      />
    </motion.div>
  );
}
