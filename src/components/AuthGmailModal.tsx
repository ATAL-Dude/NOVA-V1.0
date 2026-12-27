import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { User } from 'firebase/auth';
import {
  ArrowUpRight,
  Code2,
  Edit3,
  GitBranch,
  Globe,
  KeyRound,
  LayoutDashboard,
  LogIn,
  LogOut,
  RefreshCw,
  UserPlus,
  X,
} from 'lucide-react';
import { fetchGitHubUserProfile } from '../lib/platformStore';
import { isValidGmailAddress, safeFetchJson } from '../lib/apiClient';
import { isValidHttpUrl, type UserAccessLevel } from '../types/overview';
import {
  Button,
  ErrorBanner,
  Input,
  PasswordInput,
  SafeImage,
  Textarea,
} from './ui';

export interface OwnerPassSession {
  uid?: string;
  email: string;
  username: string;
  role: 'owner' | 'member' | 'user';
  expiresAt?: number;
  bio?: string;
  githubUrl?: string;
  gitUrl?: string;
  websiteUrl?: string;
  avatarUrl?: string;
}

export interface AuthGmailModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  accessLevel: UserAccessLevel;
  ownerPassSession: OwnerPassSession | null;
  authToken: string | null;
  onSignOut: () => Promise<void>;
  onAuthSuccess: (token: string, session: OwnerPassSession, notice?: string) => void;
  onOpenDashboard: () => void;
  onNotify?: (tone: 'info' | 'success' | 'error', message: string) => void;
}

function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'NV'
  );
}

export function AuthGmailModal({
  open,
  onClose,
  user,
  accessLevel,
  ownerPassSession,
  authToken,
  onSignOut,
  onAuthSuccess,
  onOpenDashboard,
  onNotify,
}: AuthGmailModalProps) {
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [signedInTab, setSignedInTab] = useState<'profile' | 'owner'>('profile');
  const [loggingOut, setLoggingOut] = useState(false);

  // Sign In / Register form state (Gmail ID + Username + Password with view toggle)
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [slotInfo, setSlotInfo] = useState<{ userCount: number; maxUsers: number } | null>(null);

  // Owner elevation state for signed-in 'user' accounts
  const [ownerPasscode, setOwnerPasscode] = useState('');
  const [ownerPassError, setOwnerPassError] = useState<string | null>(null);
  const [elevatingOwner, setElevatingOwner] = useState(false);

  // Editable Profile & Links state
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileUsername, setProfileUsername] = useState('');
  const [profileBio, setProfileBio] = useState('');
  const [profileGithubUrl, setProfileGithubUrl] = useState('');
  const [profileGitUrl, setProfileGitUrl] = useState('');
  const [profileWebsiteUrl, setProfileWebsiteUrl] = useState('');
  const [profileAvatarUrl, setProfileAvatarUrl] = useState('');
  const [syncingGithub, setSyncingGithub] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const isSignedIn = Boolean(ownerPassSession || user);
  const isOwner = accessLevel === 'owner' || ownerPassSession?.role === 'owner';
  const isStaff = isOwner || accessLevel === 'member' || ownerPassSession?.role === 'member';

  const syncProfileFormFromSession = useCallback(() => {
    setProfileUsername(ownerPassSession?.username || user?.displayName || '');
    setProfileBio(ownerPassSession?.bio || '');
    setProfileGithubUrl(ownerPassSession?.githubUrl || '');
    setProfileGitUrl(ownerPassSession?.gitUrl || '');
    setProfileWebsiteUrl(ownerPassSession?.websiteUrl || '');
    setProfileAvatarUrl(ownerPassSession?.avatarUrl || user?.photoURL || '');
  }, [ownerPassSession, user]);

  useEffect(() => {
    if (open && isSignedIn) {
      syncProfileFormFromSession();
    } else if (!open) {
      setEditingProfile(false);
      setAuthError(null);
      setOwnerPassError(null);
    }
    if (open && !isSignedIn) {
      void safeFetchJson<{ userCount?: number; maxUsers?: number }>('/api/health').then((res) => {
        if (res.ok && typeof res.data?.userCount === 'number' && typeof res.data?.maxUsers === 'number') {
          setSlotInfo({ userCount: res.data.userCount, maxUsers: res.data.maxUsers });
        }
      });
    }
  }, [isSignedIn, open, syncProfileFormFromSession]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleFullLogout = async () => {
    setLoggingOut(true);
    try {
      await onSignOut();
      setEditingProfile(false);
      setPassword('');
      setConfirmPassword('');
      setOwnerPasscode('');
      onClose();
    } finally {
      setLoggingOut(false);
    }
  };

  const handleLoginSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setAuthError(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!isValidGmailAddress(trimmedEmail)) {
      setAuthError('Only @gmail.com email addresses are allowed (for example: name@gmail.com).');
      return;
    }
    if (!password) {
      setAuthError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await safeFetchJson<{
        error?: string;
        token?: string;
        session?: OwnerPassSession;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: trimmedEmail,
          password,
        }),
      });

      if (!result.ok || !result.data?.token || !result.data?.session) {
        setAuthError(result.error || 'Could not sign in with those credentials.');
        return;
      }

      const { token, session } = result.data;
      setPassword('');
      onAuthSuccess(
        token,
        session,
        session.role === 'owner'
          ? `Signed in as Owner (${session.username}).`
          : `Welcome back, ${session.username}.`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setAuthError(null);

    const trimmedUser = username.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (trimmedUser.length < 2) {
      setAuthError('Please enter a username (at least 2 characters).');
      return;
    }
    if (!isValidGmailAddress(trimmedEmail)) {
      setAuthError('Only @gmail.com email addresses are allowed (for example: name@gmail.com).');
      return;
    }
    if (password.length < 6) {
      setAuthError('Choose a password that is at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await safeFetchJson<{
        error?: string;
        token?: string;
        session?: OwnerPassSession;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          username: trimmedUser,
          email: trimmedEmail,
          password,
        }),
      });

      if (!result.ok || !result.data?.token || !result.data?.session) {
        setAuthError(result.error || 'Could not create your account.');
        return;
      }

      const { token, session } = result.data;
      setPassword('');
      setConfirmPassword('');
      onAuthSuccess(
        token,
        session,
        session.role === 'owner'
          ? `Account created with Owner access (${session.username}).`
          : `Account created for ${session.username}.`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleElevateOwner = async (event: React.FormEvent) => {
    event.preventDefault();
    setOwnerPassError(null);
    const activeEmail = (ownerPassSession?.email || user?.email || '').trim().toLowerCase();
    const activeUsername = (ownerPassSession?.username || user?.displayName || activeEmail.split('@')[0] || 'NOVA Owner').trim();

    if (!isValidGmailAddress(activeEmail)) {
      setOwnerPassError('Sign in with a valid @gmail.com address first.');
      return;
    }
    if (!ownerPasscode) {
      setOwnerPassError('Please enter the Owner passcode.');
      return;
    }

    setElevatingOwner(true);
    try {
      const result = await safeFetchJson<{
        error?: string;
        token?: string;
        session?: OwnerPassSession;
      }>('/api/auth/verify-owner', {
        method: 'POST',
        body: JSON.stringify({
          email: activeEmail,
          username: activeUsername,
          passcode: ownerPasscode,
        }),
      });
      if (!result.ok || !result.data?.token || !result.data?.session) {
        setOwnerPassError(result.error || 'Invalid Owner passcode.');
        return;
      }
      const { token, session } = result.data;
      setOwnerPasscode('');
      setSignedInTab('profile');
      onAuthSuccess(token, session, `Owner access unlocked for ${session.email}.`);
    } finally {
      setElevatingOwner(false);
    }
  };

  const handleSyncGithub = async () => {
    const handleOrUrl = profileGithubUrl || profileUsername;
    if (!handleOrUrl.trim()) {
      onNotify?.('info', 'Enter your GitHub profile URL or username first.');
      return;
    }
    setSyncingGithub(true);
    try {
      const synced = await fetchGitHubUserProfile(handleOrUrl);
      if (!synced) {
        onNotify?.('error', 'Could not fetch that GitHub profile. Check your username or URL.');
        return;
      }
      setProfileUsername((prev) => synced.name || synced.username || prev);
      setProfileBio((prev) => synced.bio || prev);
      setProfileAvatarUrl((prev) => synced.avatarUrl || prev);
      setProfileGithubUrl((prev) => synced.githubUrl || prev);
      onNotify?.('success', `Synced bio & avatar from github.com/${synced.username}.`);
    } finally {
      setSyncingGithub(false);
    }
  };

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!authToken && !ownerPassSession) {
      onNotify?.('error', 'Sign in again to save profile updates.');
      return;
    }
    setSavingProfile(true);
    try {
      const result = await safeFetchJson<{
        error?: string;
        token?: string;
        session?: OwnerPassSession;
      }>(
        '/api/auth/profile',
        {
          method: 'PUT',
          body: JSON.stringify({
            username: profileUsername,
            bio: profileBio,
            githubUrl: profileGithubUrl,
            gitUrl: profileGitUrl,
            websiteUrl: profileWebsiteUrl,
            avatarUrl: profileAvatarUrl,
          }),
        },
        authToken
      );
      if (!result.ok || !result.data?.token || !result.data?.session) {
        onNotify?.('error', result.error || 'Could not save profile changes.');
        return;
      }
      setEditingProfile(false);
      onAuthSuccess(
        result.data.token,
        result.data.session,
        'Your profile, description, and links have been saved.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const displayName = ownerPassSession?.username || user?.displayName || 'NOVA User';
  const displayEmail = ownerPassSession?.email || user?.email || '';
  const displayAvatar = ownerPassSession?.avatarUrl || user?.photoURL || '';
  const displayRole = isOwner ? 'Owner' : isStaff ? 'Team Member' : 'User';

  const profileLinks = [
    { label: 'GitHub', url: ownerPassSession?.githubUrl ?? '', Icon: GitBranch },
    { label: 'Git', url: ownerPassSession?.gitUrl ?? '', Icon: Code2 },
    { label: 'Website', url: ownerPassSession?.websiteUrl ?? '', Icon: Globe },
  ].filter((l) => Boolean(l.url && isValidHttpUrl(l.url)));

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Account Sign In and Profile"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl bg-[var(--surface)] border border-[var(--border-subtle)] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[var(--border-subtle)]">
              <div>
                <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                  {isSignedIn ? 'My Profile & Account' : 'Sign in to NOVA'}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  {isSignedIn
                    ? `${displayRole} · ${displayEmail}`
                    : 'Enter your Gmail ID, username, and password'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {isSignedIn ? (
                <div className="flex flex-col gap-6">
                  {/* Profile Summary Header with Logout */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)]">
                    <div className="flex items-center gap-3.5 min-w-0">
                      {displayAvatar ? (
                        <SafeImage
                          src={displayAvatar}
                          alt={displayName}
                          className="w-12 h-12 rounded-xl object-cover border border-[var(--border-subtle)] shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] flex items-center justify-center font-display font-bold text-base shrink-0">
                          {getInitials(displayName)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                            {displayName}
                          </p>
                          <span className="text-[11px] font-medium text-[var(--accent)]">
                            · {displayRole}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                          {displayEmail}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isStaff && (
                        <Button
                          variant="secondary"
                          size="sm"
                          iconLeft={<LayoutDashboard className="w-3.5 h-3.5" />}
                          onClick={() => {
                            onClose();
                            onOpenDashboard();
                          }}
                        >
                          Dashboard
                        </Button>
                      )}
                      <Button
                        variant="danger"
                        size="sm"
                        loading={loggingOut}
                        iconLeft={<LogOut className="w-3.5 h-3.5" />}
                        onClick={() => void handleFullLogout()}
                      >
                        Log out
                      </Button>
                    </div>
                  </div>

                  {/* Tabs for signed-in user */}
                  {!isOwner && (
                    <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[var(--surface-elevated)] w-fit">
                      <button
                        type="button"
                        onClick={() => setSignedInTab('profile')}
                        className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          signedInTab === 'profile'
                            ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-sm'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        Profile &amp; Links
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOwnerPassError(null);
                          setSignedInTab('owner');
                        }}
                        className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                          signedInTab === 'owner'
                            ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-sm'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <KeyRound className="w-3.5 h-3.5 text-[var(--accent)]" />
                        <span>Owner Access</span>
                      </button>
                    </div>
                  )}

                  {signedInTab === 'profile' || isOwner ? (
                    editingProfile ? (
                      <form
                        onSubmit={(e) => void handleSaveProfile(e)}
                        className="p-5 rounded-xl border border-[var(--accent-border)] bg-[var(--canvas)] flex flex-col gap-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                            Edit Username, Description &amp; Links
                          </h3>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            loading={syncingGithub}
                            iconLeft={<RefreshCw className="w-3.5 h-3.5" />}
                            onClick={() => void handleSyncGithub()}
                          >
                            Sync from GitHub
                          </Button>
                        </div>

                        <Input
                          label="Username"
                          value={profileUsername}
                          onChange={(e) => setProfileUsername(e.target.value)}
                          placeholder="Your display username"
                          required
                        />

                        <Textarea
                          label="Description / Bio"
                          rows={3}
                          maxLength={1200}
                          value={profileBio}
                          onChange={(e) => setProfileBio(e.target.value)}
                          placeholder="Describe what you build, your engineering focus, and current work…"
                        />

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <Input
                            label="GitHub URL"
                            type="url"
                            value={profileGithubUrl}
                            onChange={(e) => setProfileGithubUrl(e.target.value)}
                            placeholder="https://github.com/username"
                          />
                          <Input
                            label="Git / Forge URL"
                            type="url"
                            value={profileGitUrl}
                            onChange={(e) => setProfileGitUrl(e.target.value)}
                            placeholder="https://gitlab.com/username"
                          />
                          <Input
                            label="Website / Portfolio URL"
                            type="url"
                            value={profileWebsiteUrl}
                            onChange={(e) => setProfileWebsiteUrl(e.target.value)}
                            placeholder="https://yourdomain.dev"
                          />
                          <Input
                            label="Avatar Image URL"
                            type="url"
                            value={profileAvatarUrl}
                            onChange={(e) => setProfileAvatarUrl(e.target.value)}
                            placeholder="https://avatars.githubusercontent.com/..."
                          />
                        </div>

                        <div className="flex justify-end gap-2 pt-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingProfile(false);
                              syncProfileFormFromSession();
                            }}
                          >
                            Cancel
                          </Button>
                          <Button type="submit" size="sm" loading={savingProfile}>
                            Save Profile
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <div className="p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--canvas)] flex flex-col gap-4">
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                              @{displayName} · {displayRole}
                            </h3>
                            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)] whitespace-pre-line">
                              {ownerPassSession?.bio ||
                                'No description added yet. Click Edit Profile to add your bio, Git, GitHub, and portfolio links.'}
                            </p>
                          </div>
                          <Button
                            variant="secondary"
                            size="sm"
                            iconLeft={<Edit3 className="w-3.5 h-3.5" />}
                            onClick={() => {
                              syncProfileFormFromSession();
                              setEditingProfile(true);
                            }}
                          >
                            Edit Profile
                          </Button>
                        </div>

                        <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2.5">
                          {profileLinks.length === 0 ? (
                            <span className="text-xs text-[var(--text-muted)]">
                              No Git, GitHub, or website links added yet.
                            </span>
                          ) : (
                            profileLinks.map((lnk) => {
                              const Icon = lnk.Icon;
                              return (
                                <a
                                  key={lnk.label}
                                  href={lnk.url}
                                  target="_blank"
                                  rel="noreferrer noopener"
                                  className="h-8 px-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
                                >
                                  <Icon className="w-3.5 h-3.5 text-[var(--accent)]" />
                                  <span>{lnk.label}</span>
                                  <ArrowUpRight className="w-3 h-3 text-[var(--text-muted)]" />
                                </a>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )
                  ) : (
                    <form
                      onSubmit={(e) => void handleElevateOwner(e)}
                      className="p-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--canvas)] flex flex-col gap-4"
                    >
                      <div>
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                          Unlock Owner Access
                        </h3>
                        <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                          Signed in as <strong className="text-[var(--text-primary)]">{displayEmail}</strong>.
                          Enter the Owner passcode to enable Owner permissions.
                        </p>
                      </div>

                      {ownerPassError && (
                        <ErrorBanner title="Verification failed" message={ownerPassError} />
                      )}

                      <PasswordInput
                        label="Owner passcode"
                        placeholder="Enter owner passcode"
                        value={ownerPasscode}
                        onChange={(e) => setOwnerPasscode(e.target.value)}
                        autoComplete="current-password"
                        required
                      />

                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          size="sm"
                          loading={elevatingOwner}
                          iconLeft={<KeyRound className="w-3.5 h-3.5" />}
                        >
                          Verify &amp; Become Owner
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-6">
                  {/* Switch between Sign In & Create User Account */}
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--surface-elevated)] w-fit mx-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthError(null);
                        setAuthTab('login');
                      }}
                      className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                        authTab === 'login'
                          ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-sm'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Sign In</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthError(null);
                        setAuthTab('register');
                      }}
                      className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                        authTab === 'register'
                          ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-sm'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Create Account</span>
                    </button>
                  </div>

                  {authTab === 'login' ? (
                    <form
                      onSubmit={(e) => void handleLoginSubmit(e)}
                      className="flex flex-col gap-4 max-w-md mx-auto w-full"
                    >
                      <div className="text-center mb-1">
                        <h3 className="text-lg font-semibold text-[var(--text-primary)]">
                          Sign in with Gmail &amp; Password
                        </h3>
                        <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                          Enter your Gmail ID and password to sign in as a User, or enter the Owner
                          passcode for Owner access.
                        </p>
                      </div>

                      {authError && (
                        <ErrorBanner title="Sign-in failed" message={authError} />
                      )}

                      <Input
                        label="Gmail ID"
                        type="email"
                        placeholder="you@gmail.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        autoComplete="email"
                        required
                      />
                      <PasswordInput
                        label="Password"
                        placeholder="Enter your password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="current-password"
                        required
                      />

                      <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                        <span>New to NOVA?</span>
                        <button
                          type="button"
                          onClick={() => {
                            setAuthError(null);
                            setAuthTab('register');
                          }}
                          className="text-[var(--accent)] hover:underline font-medium cursor-pointer"
                        >
                          Create a User account
                        </button>
                      </div>

                      <Button
                        type="submit"
                        loading={submitting}
                        iconLeft={<LogIn className="w-4 h-4" />}
                        className="w-full"
                      >
                        Sign In
                      </Button>
                    </form>
                  ) : (
                    <form
                      onSubmit={(e) => void handleRegisterSubmit(e)}
                      className="flex flex-col gap-4 max-w-md mx-auto w-full"
                    >
                      <div className="text-center mb-1">
                        <h3 className="text-lg font-semibold text-[var(--text-primary)]">
                          Create your NOVA account
                        </h3>
                        <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                          Type your Gmail ID, choose a username, and set your password. Use the Show
                          toggle inside password fields anytime to verify your entry.
                        </p>
                      </div>

                      {slotInfo && (
                        <p
                          className={`text-xs text-center font-medium tabular-nums ${
                            slotInfo.userCount >= slotInfo.maxUsers
                              ? 'text-[var(--danger)]'
                              : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {slotInfo.userCount >= slotInfo.maxUsers
                            ? `Account limit reached (${slotInfo.userCount} / ${slotInfo.maxUsers} people). Ask an Owner to free a slot.`
                            : `${slotInfo.userCount} / ${slotInfo.maxUsers} user accounts used`}
                        </p>
                      )}

                      {authError && (
                        <ErrorBanner title="Registration failed" message={authError} />
                      )}

                      <Input
                        label="Username"
                        type="text"
                        placeholder="Your username (e.g. alex_dev)"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        autoComplete="username"
                        required
                      />
                      <Input
                        label="Gmail ID"
                        type="email"
                        placeholder="you@gmail.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        autoComplete="email"
                        required
                      />
                      <PasswordInput
                        label="Set Password (min 6 characters)"
                        placeholder="Create a password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="new-password"
                        required
                      />
                      <PasswordInput
                        label="Confirm Password"
                        placeholder="Re-enter your password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        autoComplete="new-password"
                        required
                      />

                      <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                        <span>Already registered?</span>
                        <button
                          type="button"
                          onClick={() => {
                            setAuthError(null);
                            setAuthTab('login');
                          }}
                          className="text-[var(--accent)] hover:underline font-medium cursor-pointer"
                        >
                          Sign In instead
                        </button>
                      </div>

                      <Button
                        type="submit"
                        loading={submitting}
                        disabled={Boolean(slotInfo && slotInfo.userCount >= slotInfo.maxUsers)}
                        iconLeft={<UserPlus className="w-4 h-4" />}
                        className="w-full"
                      >
                        Create User Account
                      </Button>
                    </form>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
