import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import type { User } from 'firebase/auth';
import { ArrowRight, ArrowUpRight, Mail } from 'lucide-react';
import { fetchProjects } from '../lib/platformStore';
import { OverviewCanvas } from '../components/overview/OverviewCanvas';
import { TiltCard } from '../components/TiltCard';
import { Button, SafeImage, SectionHeading, StatusLabel } from '../components/ui';
import type { RouteId } from '../types/navigation';
import type { UserAccessLevel } from '../types/overview';
import { SEED_PROJECTS, type ProjectItem } from '../types/platform';

const BUILD_PHASES = [
  { phase: 'Phase 01', name: 'Foundation', scope: 'Dual-theme design system, top-bar light toggle, layout shell, Gmail & password auth', status: 'Complete' as const },
  { phase: 'Phase 02', name: 'Overview Canvas', scope: 'Centered hero, Notion-style editable blocks, Firestore persistence', status: 'Complete' as const },
  { phase: 'Phase 03', name: 'Public Showcase', scope: 'Interactive projects, TiltCard photography, copyable code, replies, team directory', status: 'Complete' as const },
  { phase: 'Phase 04', name: 'Team Dashboard', scope: 'Member & project CRUD, audit log, site settings, dual-owner protections', status: 'Complete' as const },
  { phase: 'Phase 05', name: 'Community Inbox', scope: 'Private feedback/bug inbox, status triage, threaded project notes', status: 'Complete' as const },
  { phase: 'Phase 06', name: 'Smart & Deep Search', scope: 'Smart Match embeddings, Google Search grounding, and Deep Search synthesis', status: 'Complete' as const },
];

export interface HomePageProps {
  onNavigate: (route: RouteId) => void;
  onSelectProject: (projectId: string) => void;
  onOpenPalette: () => void;
  user: User | null;
  ownerPassSession?: { uid?: string; email: string; username: string; role: 'owner' | 'member' | 'user' } | null;
  accessLevel: UserAccessLevel;
  onOpenAccount: () => void;
  onNotify: (tone: 'info' | 'success' | 'error', message: string) => void;
}

export function HomePage({
  onNavigate,
  onSelectProject,
  onOpenPalette,
  user,
  ownerPassSession = null,
  accessLevel,
  onOpenAccount,
  onNotify,
}: HomePageProps) {
  const [featured, setFeatured] = useState<ProjectItem[]>(SEED_PROJECTS.slice(0, 4));
  const activeEmail = ownerPassSession?.email || user?.email || '';
  const activeUsername = ownerPassSession?.username || user?.displayName || activeEmail;

  useEffect(() => {
    void fetchProjects(false).then((items) => {
      if (items.length > 0) {
        setFeatured(items.slice(0, 4));
      }
    });
  }, []);

  return (
    <div>
      <OverviewCanvas
        user={user}
        accessLevel={accessLevel}
        onOpenPalette={onOpenPalette}
        onNavigate={onNavigate}
        onOpenAccount={onOpenAccount}
        onNotify={onNotify}
      />

      {/* Interactive Featured Engineering Work Strip */}
      <section className="max-w-[1120px] mx-auto px-5 sm:px-8 pb-20">
        <SectionHeading
          index="01"
          title="Featured Engineering Work"
          description="Explore hardware prototypes, copyable firmware snippets, and leave threaded replies directly on any build."
          action={
            <Button
              variant="secondary"
              size="sm"
              iconRight={<ArrowRight className="w-3.5 h-3.5" />}
              onClick={() => onNavigate('projects')}
            >
              View All
            </Button>
          }
        />

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {featured.map((project, index) => (
            <motion.div
              key={project.id}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.16 }}
              transition={{
                duration: 0.34,
                delay: index * 0.055,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="h-full"
            >
              <TiltCard className="h-full">
                <button
                  type="button"
                  onClick={() => onSelectProject(project.id)}
                  className="w-full h-full text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--accent-border)] nova-card-hover overflow-hidden flex flex-col cursor-pointer group"
                >
                  {project.coverImage && (
                    <div className="aspect-[4/3] w-full overflow-hidden bg-[var(--surface-elevated)] border-b border-[var(--border-subtle)]">
                      <SafeImage
                        src={project.coverImage}
                        alt={project.name}
                        className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.05]"
                      />
                    </div>
                  )}
                  <div className="p-4 flex-1 flex flex-col">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {project.category} · {project.status}
                    </p>
                    <h3 className="mt-1.5 font-display text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors line-clamp-1">
                      {project.name}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)] line-clamp-2 flex-1">
                      {project.summary}
                    </p>
                    <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-primary)]">
                      Open build
                      <ArrowUpRight className="w-3 h-3 text-[var(--accent)] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                    </span>
                  </div>
                </button>
              </TiltCard>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Account readiness strip */}
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
        className="border-y border-[var(--border-subtle)] bg-[var(--surface)]"
      >
        <div className="max-w-[1120px] mx-auto px-5 sm:px-8 py-12 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-xl">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] mb-2">
              <Mail className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>Account Access</span>
              <span aria-hidden="true">·</span>
              <span>{activeEmail ? 'Signed in' : 'User & Owner Sign-In'}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
              Gmail ID, Username &amp; Password Accounts
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              {activeEmail
                ? `Signed in as ${activeUsername} (${activeEmail}). Open your profile to customize your description, GitHub & Git links, or view saved research reports.`
                : 'Type your Gmail ID, set a username and password to create a user account, save research reports, and manage your engineering profile.'}
            </p>
          </div>
          <div className="shrink-0">
            <Button
              variant={activeEmail ? 'secondary' : 'primary'}
              size="sm"
              iconLeft={<Mail className="w-4 h-4" />}
              onClick={onOpenAccount}
            >
              {activeEmail ? 'Open Profile' : 'Sign In / Create Account'}
            </Button>
          </div>
        </div>
      </motion.section>

      {/* Platform Architecture Overview */}
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.14 }}
        transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-[1120px] mx-auto px-5 sm:px-8 py-16 sm:py-20"
      >
        <SectionHeading
          index="02"
          title="Platform Architecture"
          description="Unified dual-theme design, Gmail & password authentication, Smart Match embeddings, and Deep Search synthesis."
        />

        <div className="mt-8 border border-[var(--border-subtle)] rounded-xl overflow-hidden bg-[var(--surface)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[600px]">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs font-medium text-[var(--text-muted)]">
                  <th className="py-3.5 px-5">Phase</th>
                  <th className="py-3.5 px-5">Milestone</th>
                  <th className="py-3.5 px-5">Scope</th>
                  <th className="py-3.5 px-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                {BUILD_PHASES.map((item) => (
                  <tr key={item.phase} className="hover:bg-[var(--surface-elevated)] transition-colors">
                    <td className="py-3.5 px-5 font-mono text-xs text-[var(--text-muted)] whitespace-nowrap tabular-nums">
                      {item.phase}
                    </td>
                    <td className="py-3.5 px-5 font-medium text-[var(--text-primary)] whitespace-nowrap">
                      {item.name}
                    </td>
                    <td className="py-3.5 px-5 text-[var(--text-secondary)]">
                      {item.scope}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <StatusLabel tone="success" label={item.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </motion.section>
    </div>
  );
}
