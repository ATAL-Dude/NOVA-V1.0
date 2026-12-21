import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, BarChart3, BrainCircuit, Globe, LayoutDashboard, Mail, Moon, Search, Sparkles, Sun } from 'lucide-react';
import { PRIMARY_NAV_ITEMS, type RouteId, type ThemeMode } from '../types/navigation';

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (route: RouteId) => void;
  isStaff: boolean;
  onOpenAnalytics: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenAccount: () => void;
  onQuickSearch?: (query: string, mode: 'smart' | 'google' | 'deep') => void;
}

interface PaletteEntry {
  id: string;
  title: string;
  subtitle: string;
  category: 'Pages' | 'Workspace' | 'Actions' | 'Legal';
  action: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onNavigate,
  isStaff,
  onOpenAnalytics,
  theme,
  onToggleTheme,
  onOpenAccount,
  onQuickSearch,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      const frame = requestAnimationFrame(() => inputRef.current?.focus());
      return () => cancelAnimationFrame(frame);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const pages: PaletteEntry[] = PRIMARY_NAV_ITEMS.map((item) => ({
      id: `route-${item.id}`,
      title: item.label,
      subtitle: item.description,
      category: 'Pages',
      action: () => {
        onNavigate(item.id);
        onClose();
      },
    }));

    const workspace: PaletteEntry[] = isStaff
      ? [
          {
            id: 'staff-dashboard',
            title: 'Dashboard',
            subtitle: 'Manage team members, projects, inbox, chat, and settings',
            category: 'Workspace',
            action: () => {
              onNavigate('workspace');
              onClose();
            },
          },
          {
            id: 'staff-analytics',
            title: 'Analytics',
            subtitle: 'Staff view (Ctrl/⌘+Shift+A)',
            category: 'Workspace',
            action: () => {
              onOpenAnalytics();
              onClose();
            },
          },
        ]
      : [];

    const actions: PaletteEntry[] = [
      {
        id: 'action-theme',
        title: theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
        subtitle: 'Toggle the NOVA surface polarity',
        category: 'Actions',
        action: () => {
          onToggleTheme();
          onClose();
        },
      },
      {
        id: 'action-gmail',
        title: 'Account & Profile',
        subtitle: 'Sign in with Gmail, username, and password or edit profile',
        category: 'Actions',
        action: () => {
          onOpenAccount();
          onClose();
        },
      },
    ];

    const legal: PaletteEntry[] = [
      {
        id: 'route-privacy',
        title: 'Privacy Policy',
        subtitle: 'How NOVA handles accounts and stored data',
        category: 'Legal',
        action: () => {
          onNavigate('privacy');
          onClose();
        },
      },
      {
        id: 'route-terms',
        title: 'Terms of Service',
        subtitle: 'Community guidelines and platform terms',
        category: 'Legal',
        action: () => {
          onNavigate('terms');
          onClose();
        },
      },
    ];

    return [...pages, ...workspace, ...actions, ...legal];
  }, [isStaff, onClose, onNavigate, onOpenAccount, onOpenAnalytics, onToggleTheme, theme]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return entries;
    return entries.filter(
      (entry) =>
        entry.title.toLowerCase().includes(normalized) ||
        entry.subtitle.toLowerCase().includes(normalized) ||
        entry.category.toLowerCase().includes(normalized)
    );
  }, [entries, query]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-xl rounded-xl bg-[var(--surface)] border border-[var(--border-subtle)] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 h-12 border-b border-[var(--border-subtle)]">
              <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to a page or action…"
                className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                className="font-mono text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] px-1.5 py-0.5 rounded border border-[var(--border-subtle)] cursor-pointer"
              >
                Esc
              </button>
            </div>

            <div className="max-h-[55vh] overflow-y-auto p-2">
              {query.trim() && onQuickSearch && (
                <div className="mb-2 p-2 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] flex flex-col gap-1.5">
                  <p className="px-1 font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    Run AI & Grounded Search for “{query.trim()}”
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onQuickSearch(query.trim(), 'smart');
                        onClose();
                      }}
                      className="px-2.5 py-2 rounded-md border border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                      <span>Smart Match</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onQuickSearch(query.trim(), 'google');
                        onClose();
                      }}
                      className="px-2.5 py-2 rounded-md border border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Globe className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                      <span>Google Search</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onQuickSearch(query.trim(), 'deep');
                        onClose();
                      }}
                      className="px-2.5 py-2 rounded-md border border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <BrainCircuit className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                      <span>Deep Search</span>
                    </button>
                  </div>
                </div>
              )}

              {filtered.length === 0 ? (
                <p className="py-10 text-center text-sm text-[var(--text-muted)]">
                  No matching pages or actions found.
                </p>
              ) : (
                <ul className="flex flex-col gap-0.5">
                  {filtered.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={item.action}
                        className="w-full flex items-center justify-between gap-4 px-3 py-2.5 rounded-lg text-left hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer group"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-[var(--text-primary)] truncate">
                              {item.title}
                            </span>
                            <span className="text-xs text-[var(--text-muted)]">
                              · {item.category}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                            {item.subtitle}
                          </p>
                        </div>
                        <span className="text-[var(--text-muted)] group-hover:text-[var(--accent)] shrink-0">
                          {item.id === 'action-theme' ? (
                            theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />
                          ) : item.id === 'action-gmail' ? (
                            <Mail className="w-4 h-4" />
                          ) : item.id === 'staff-dashboard' ? (
                            <LayoutDashboard className="w-4 h-4" />
                          ) : item.id === 'staff-analytics' ? (
                            <BarChart3 className="w-4 h-4" />
                          ) : item.id === 'route-search' ? (
                            <Search className="w-4 h-4" />
                          ) : (
                            <ArrowRight className="w-4 h-4" />
                          )}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
