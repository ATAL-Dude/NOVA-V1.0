import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import type { User } from 'firebase/auth';
import { AuthGmailModal, type OwnerPassSession } from './components/AuthGmailModal';
import { CommandPalette } from './components/CommandPalette';
import { Layout } from './components/Layout';
import { WorkspaceDashboard, type WorkspaceTab } from './components/WorkspaceDashboard';
import { ToastStack, type ToastItem, type ToastTone } from './components/ui';
import { useTheme } from './hooks/useTheme';
import { applyAccentPreset } from './lib/accentTheme';
import { safeFetchJson } from './lib/apiClient';
import { initAuth, logout, testFirestoreConnection } from './lib/firebase';
import { resolveUserAccessLevel, syncVerifiedUserRoleRecord } from './lib/overviewStore';
import { fetchSiteSettings, upsertPresence } from './lib/platformStore';
import { HomePage } from './pages/HomePage';
import { LegalPage } from './pages/PlaceholderShells';
import { ProjectsPage } from './pages/ProjectsPage';
import { SearchDataPage } from './pages/SearchDataPage';
import type { SearchEngineMode } from './components/SearchSqlWorkbench';
import { TeamPage } from './pages/TeamPage';
import { UpdatesPage } from './pages/UpdatesPage';
import type { RouteId } from './types/navigation';
import type { UserAccessLevel } from './types/overview';
import { DEFAULT_SITE_SETTINGS, type SiteSettings } from './types/platform';

const VALID_ROUTES = new Set<RouteId>([
  'home',
  'projects',
  'team',
  'updates',
  'search',
  'workspace',
  'privacy',
  'terms',
]);

function readRouteFromHash(): RouteId {
  const hash = window.location.hash.replace(/^#\/?/, '').trim() as RouteId;
  return VALID_ROUTES.has(hash) ? hash : 'home';
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [route, setRoute] = useState<RouteId>(readRouteFromHash);
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('overview');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [searchSeed, setSearchSeed] = useState<{ query: string; mode: SearchEngineMode } | null>(
    null
  );

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [accessLevel, setAccessLevel] = useState<UserAccessLevel>('public');
  // Bearer token kept strictly in React memory (never persisted to localStorage/sessionStorage)
  const [ownerPassToken, setOwnerPassToken] = useState<string | null>(null);
  const [ownerPassSession, setOwnerPassSession] = useState<OwnerPassSession | null>(null);

  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const isStaff =
    accessLevel === 'owner' ||
    accessLevel === 'member' ||
    ownerPassSession?.role === 'owner' ||
    ownerPassSession?.role === 'member';

  const pushToast = useCallback((tone: ToastTone, message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { id, tone, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    void testFirestoreConnection();
    void fetchSiteSettings().then(setSiteSettings);

    // Restore server-issued HttpOnly session cookie after page refresh (no token in localStorage/sessionStorage)
    let active = true;
    void safeFetchJson<{ token?: string; session?: OwnerPassSession }>('/api/auth/session').then(
      (result) => {
        if (!active || !result.ok || !result.data?.token || !result.data?.session) return;
        setOwnerPassToken(result.data.token);
        setOwnerPassSession(result.data.session);
      }
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    applyAccentPreset(siteSettings.accentPreset, theme);
  }, [siteSettings.accentPreset, theme]);

  useEffect(() => {
    const unsubscribe = initAuth((signedInUser) => {
      setUser(signedInUser);
      void resolveUserAccessLevel(signedInUser).then((level) => {
        setAccessLevel(level);
        if (signedInUser) {
          void syncVerifiedUserRoleRecord(signedInUser, level);
        }
      });
    });
    return unsubscribe;
  }, []);

  // Throttled live online/offline presence heartbeat for verified users
  useEffect(() => {
    if (!user || !user.emailVerified) return;
    void upsertPresence(user, accessLevel, 'online', '');

    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void upsertPresence(user, accessLevel, 'online', '');
      }
    }, 30_000);

    const handleVisibility = () => {
      void upsertPresence(
        user,
        accessLevel,
        document.visibilityState === 'visible' ? 'online' : 'offline',
        ''
      );
    };
    const handleUnload = () => {
      void upsertPresence(user, accessLevel, 'offline', '');
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [accessLevel, user]);

  useEffect(() => {
    const handleHashChange = () => {
      setRoute(readRouteFromHash());
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const navigate = useCallback((next: RouteId) => {
    setRoute(next);
    const targetHash = next === 'home' ? '#/' : `#/${next}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openAnalytics = useCallback(() => {
    setWorkspaceTab('analytics');
    navigate('workspace');
  }, [navigate]);

  // Global shortcuts: Cmd/Ctrl+K palette & hidden Ctrl/Cmd+Shift+A staff Analytics
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (mod && event.shiftKey && event.key.toLowerCase() === 'a') {
        if (isStaff) {
          event.preventDefault();
          openAnalytics();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isStaff, openAnalytics]);

  const handleAuthSuccess = useCallback(
    (token: string, session: OwnerPassSession, notice?: string) => {
      const isProfileRefresh =
        ownerPassSession?.email === session.email && ownerPassSession?.role === session.role;

      setOwnerPassToken(token);
      setOwnerPassSession(session);

      if (!isProfileRefresh) {
        setAccountOpen(false);
        if (session.role === 'owner' || session.role === 'member') {
          setWorkspaceTab('overview');
          navigate('workspace');
        }
      }

      pushToast('success', notice || `Signed in as ${session.username}.`);
    },
    [navigate, ownerPassSession, pushToast]
  );

  const handleSessionExpired = useCallback(() => {
    setOwnerPassToken(null);
    setOwnerPassSession(null);
    pushToast('info', 'Your session expired. Please sign in again.');
  }, [pushToast]);

  const handleSignOut = useCallback(async () => {
    if (user) {
      await upsertPresence(user, accessLevel, 'offline', '').catch(() => {});
    }
    await logout();
    await safeFetchJson('/api/auth/logout', { method: 'POST' }, ownerPassToken).catch(() => {});
    setUser(null);
    setAccessLevel('public');
    setOwnerPassToken(null);
    setOwnerPassSession(null);
    if (route === 'workspace') {
      navigate('home');
    }
    pushToast('info', 'Signed out cleanly.');
  }, [accessLevel, navigate, ownerPassToken, pushToast, route, user]);

  const handleSelectProject = useCallback(
    (projectId: string) => {
      setSelectedProjectId(projectId);
      navigate('projects');
    },
    [navigate]
  );

  return (
    <MotionConfig reducedMotion="user">
      <Layout
        currentRoute={route}
        onNavigate={navigate}
        theme={theme}
        onToggleTheme={toggleTheme}
        user={user}
        ownerPassSession={ownerPassSession}
        accessLevel={accessLevel}
        siteSettings={siteSettings}
        onOpenAccount={() => setAccountOpen(true)}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={route}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            {route === 'home' && (
              <HomePage
                onNavigate={navigate}
                onSelectProject={handleSelectProject}
                onOpenPalette={() => setPaletteOpen(true)}
                user={user}
                ownerPassSession={ownerPassSession}
                accessLevel={accessLevel}
                onOpenAccount={() => setAccountOpen(true)}
                onNotify={pushToast}
              />
            )}
            {route === 'projects' && (
              <ProjectsPage
                user={user}
                accessLevel={accessLevel}
                onOpenAccount={() => setAccountOpen(true)}
                onNotify={pushToast}
                initialProjectId={selectedProjectId}
                onClearInitialProject={() => setSelectedProjectId(null)}
              />
            )}
            {route === 'team' && (
              <TeamPage
                onNavigate={navigate}
                user={user}
                accessLevel={accessLevel}
                authToken={ownerPassToken}
                ownerPassSession={ownerPassSession}
                onOpenAccount={() => setAccountOpen(true)}
                onNotify={pushToast}
              />
            )}
            {route === 'updates' && (
              <UpdatesPage
                accessLevel={accessLevel}
                hasPassSession={Boolean(
                  ownerPassSession?.role === 'owner' || ownerPassSession?.role === 'member'
                )}
                onNavigate={navigate}
                onSelectProject={handleSelectProject}
                onOpenManageReleases={() => {
                  setWorkspaceTab('releases');
                  navigate('workspace');
                }}
              />
            )}
            {route === 'search' && (
              <SearchDataPage
                user={user}
                authToken={ownerPassToken}
                sessionUser={ownerPassSession}
                accessLevel={accessLevel}
                isStaff={isStaff}
                onOpenAccount={() => setAccountOpen(true)}
                onNavigate={navigate}
                onNotify={pushToast}
                initialQuery={searchSeed?.query}
                initialMode={searchSeed?.mode}
                onConsumedSeed={() => setSearchSeed(null)}
              />
            )}
            {route === 'workspace' && (
              <WorkspaceDashboard
                user={user}
                accessToken={null}
                accessLevel={accessLevel}
                ownerPassSession={ownerPassSession}
                ownerPassToken={ownerPassToken}
                onOwnerPassTokenUpdated={(token, session) => {
                  setOwnerPassToken(token);
                  setOwnerPassSession(session);
                }}
                onSessionExpired={handleSessionExpired}
                siteSettings={siteSettings}
                onSiteSettingsSaved={setSiteSettings}
                initialTab={workspaceTab}
                onTabChange={setWorkspaceTab}
                onNavigate={navigate}
                onOpenAccount={() => setAccountOpen(true)}
                onNotify={pushToast}
              />
            )}
            {route === 'privacy' && <LegalPage type="privacy" />}
            {route === 'terms' && <LegalPage type="terms" />}
          </motion.div>
        </AnimatePresence>
      </Layout>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={navigate}
        isStaff={isStaff}
        onOpenAnalytics={openAnalytics}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenAccount={() => setAccountOpen(true)}
        onQuickSearch={(q, mode) => {
          setSearchSeed({ query: q, mode });
          navigate('search');
        }}
      />

      <AuthGmailModal
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        user={user}
        accessLevel={accessLevel}
        ownerPassSession={ownerPassSession}
        authToken={ownerPassToken}
        onSignOut={handleSignOut}
        onAuthSuccess={handleAuthSuccess}
        onOpenDashboard={() => {
          setWorkspaceTab('overview');
          navigate('workspace');
        }}
        onNotify={pushToast}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </MotionConfig>
  );
}
