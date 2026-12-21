import { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useScroll, useSpring } from 'framer-motion';
import type { User } from 'firebase/auth';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { PRIMARY_NAV_ITEMS, type RouteId, type ThemeMode } from '../types/navigation';
import type { SiteSettings } from '../types/platform';
import type { UserAccessLevel } from '../types/overview';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';
import { Button } from './ui';

export interface LayoutProps {
  currentRoute: RouteId;
  onNavigate: (route: RouteId) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  user: User | null;
  ownerPassSession: { uid?: string; email: string; username: string; role: 'owner' | 'member' | 'user' } | null;
  accessLevel: UserAccessLevel;
  siteSettings: SiteSettings;
  onOpenAccount: () => void;
  children: ReactNode;
}

export function Layout({
  currentRoute,
  onNavigate,
  theme,
  onToggleTheme,
  user,
  ownerPassSession,
  accessLevel,
  siteSettings,
  onOpenAccount,
  children,
}: LayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 280,
    damping: 32,
    restDelta: 0.001,
  });

  const isSignedIn = Boolean(user || ownerPassSession);
  const isStaff =
    accessLevel === 'owner' ||
    accessLevel === 'member' ||
    ownerPassSession?.role === 'owner' ||
    ownerPassSession?.role === 'member';

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleNav = (route: RouteId) => {
    onNavigate(route);
    setMobileMenuOpen(false);
  };

  const accountLabel = ownerPassSession
    ? ownerPassSession.username
    : user?.displayName?.split(' ')[0] || 'Account';

  return (
    <div className="min-h-screen flex flex-col bg-[var(--canvas)] text-[var(--text-primary)]">
      {/* Hairline scroll progress indicator */}
      <motion.div
        aria-hidden="true"
        style={{ scaleX: smoothProgress, transformOrigin: '0% 50%' }}
        className="fixed top-0 inset-x-0 h-[2px] z-50 bg-[var(--accent)] pointer-events-none"
      />
      {/* Header with NOVA wordmark, single-line nav links, Light/Dark toggle, and primary Account action */}
      <header
        className={[
          'sticky top-0 z-40 h-16 border-b transition-[background-color,border-color,box-shadow] duration-200 nova-header',
          scrolled ? 'nova-header-scrolled' : 'border-transparent',
        ].join(' ')}
      >
        <div className="max-w-[1200px] mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-6">
          {/* Zone 1: Wordmark */}
          <button
            type="button"
            onClick={() => handleNav('home')}
            className="font-display text-lg font-bold tracking-[0.06em] text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {siteSettings.siteName || 'NOVA'}
          </button>

          {/* Zone 2: Concise single-line navigation */}
          <nav aria-label="Primary" className="hidden md:flex items-center gap-6 lg:gap-7">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const active = currentRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={[
                    'relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer',
                    active
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                  ].join(' ')}
                >
                  {item.label}
                  {active && (
                    <motion.span
                      layoutId="nova-nav-underline"
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-[var(--accent)]"
                    />
                  )}
                </button>
              );
            })}
            {isStaff && (
              <button
                type="button"
                onClick={() => handleNav('workspace')}
                aria-current={currentRoute === 'workspace' ? 'page' : undefined}
                className={[
                  'relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer',
                  currentRoute === 'workspace'
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                ].join(' ')}
              >
                Dashboard
                {currentRoute === 'workspace' && (
                  <motion.span
                    layoutId="nova-nav-underline"
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-[var(--accent)]"
                  />
                )}
              </button>
            )}
          </nav>

          {/* Zone 3: Top header Light/Dark toggle + primary Sign in / Account button */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="h-9 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-elevated)] inline-flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={theme}
                  initial={{ rotate: -40, opacity: 0, scale: 0.7 }}
                  animate={{ rotate: 0, opacity: 1, scale: 1 }}
                  exit={{ rotate: 40, opacity: 0, scale: 0.7 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="inline-flex items-center gap-1.5"
                >
                  {theme === 'dark' ? (
                    <>
                      <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="hidden lg:inline">Light</span>
                    </>
                  ) : (
                    <>
                      <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="hidden lg:inline">Dark</span>
                    </>
                  )}
                </motion.span>
              </AnimatePresence>
            </button>

            <div className="hidden md:block">
              <Button variant={isSignedIn ? 'secondary' : 'primary'} size="sm" onClick={onOpenAccount}>
                {isSignedIn ? accountLabel : 'Sign in'}
              </Button>
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile navigation drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="md:hidden fixed inset-x-0 top-16 z-30 border-b border-[var(--border-subtle)] bg-[var(--surface)] px-5 py-5 shadow-xl"
          >
            <nav aria-label="Mobile" className="flex flex-col gap-1">
              {PRIMARY_NAV_ITEMS.map((item) => {
                const active = currentRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    className={[
                      'h-11 px-3 rounded-lg text-left text-sm font-medium transition-colors cursor-pointer',
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]',
                    ].join(' ')}
                  >
                    {item.label}
                  </button>
                );
              })}
              {isStaff && (
                <button
                  type="button"
                  onClick={() => handleNav('workspace')}
                  className={[
                    'h-11 px-3 rounded-lg text-left text-sm font-medium transition-colors cursor-pointer',
                    currentRoute === 'workspace'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]',
                  ].join(' ')}
                >
                  Dashboard
                </button>
              )}
            </nav>
            <div className="mt-4 pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
              <Button
                variant="secondary"
                size="sm"
                onClick={onToggleTheme}
                iconLeft={theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              >
                {theme === 'dark' ? 'Light mode' : 'Dark mode'}
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAccount();
                }}
              >
                {isSignedIn ? accountLabel : 'Sign in'}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Offline connectivity alert & Main content */}
      <OfflineIndicator />
      <main className="flex-1">{children}</main>

      {/* Clean editorial footer */}
      <footer className="border-t border-[var(--border-subtle)] bg-[var(--surface)]">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-14">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
            <div className="md:col-span-5">
              <button
                type="button"
                onClick={() => handleNav('home')}
                className="font-display text-lg font-bold tracking-[0.06em] text-[var(--text-primary)] cursor-pointer"
              >
                {siteSettings.siteName || 'NOVA'}
              </button>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-[var(--text-secondary)]">
                {siteSettings.tagline}
              </p>
            </div>

            <div className="md:col-span-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Platform</h3>
              <ul className="mt-3 flex flex-col gap-2.5 text-sm text-[var(--text-secondary)]">
                <li>
                  <button type="button" onClick={() => handleNav('projects')} className="hover:text-[var(--text-primary)] transition-colors cursor-pointer">
                    Projects
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleNav('team')} className="hover:text-[var(--text-primary)] transition-colors cursor-pointer">
                    Team
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleNav('updates')} className="hover:text-[var(--text-primary)] transition-colors cursor-pointer">
                    Updates
                  </button>
                </li>
              </ul>
            </div>

            <div className="md:col-span-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Legal</h3>
              <ul className="mt-3 flex flex-col gap-2.5 text-sm text-[var(--text-secondary)]">
                <li>
                  <button type="button" onClick={() => handleNav('privacy')} className="hover:text-[var(--text-primary)] transition-colors cursor-pointer">
                    Privacy Policy
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleNav('terms')} className="hover:text-[var(--text-primary)] transition-colors cursor-pointer">
                    Terms of Service
                  </button>
                </li>
              </ul>
            </div>

            <div className="md:col-span-3">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Connect</h3>
              <ul className="mt-3 flex flex-col gap-2.5 text-sm text-[var(--text-secondary)]">
                {siteSettings.githubUrl && (
                  <li>
                    <a
                      href={siteSettings.githubUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="hover:text-[var(--text-primary)] transition-colors"
                    >
                      GitHub
                    </a>
                  </li>
                )}
                <li>
                  <button
                    type="button"
                    onClick={onOpenAccount}
                    className="hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                  >
                    Account &amp; Sign In
                  </button>
                </li>
                <li className="pt-1">
                  <PWAInstallButton />
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-12 pt-6 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[var(--text-muted)]">
            <p>© 2026 {siteSettings.siteName || 'NOVA'}. All rights reserved.</p>
            <p>Engineering Laboratory · Dark and light polarity</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
