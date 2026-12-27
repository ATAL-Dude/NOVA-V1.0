import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import type { OwnerPassSession } from './AuthGmailModal';
import { isValidGmailAddress, safeFetchJson } from '../lib/apiClient';
import { Button, ErrorBanner, PasswordInput } from './ui';

interface OwnerEntry {
  email: string;
  primary: boolean;
  removable: boolean;
}

export interface OwnerAccessCardProps {
  ownerPassToken: string | null;
  onOwnerPassTokenUpdated: (token: string, session: OwnerPassSession) => void;
  onSessionExpired?: () => void;
  onOpenAccount: () => void;
  onNotify: (tone: 'info' | 'success' | 'error', message: string) => void;
}

export function OwnerAccessCard({
  ownerPassToken,
  onOwnerPassTokenUpdated,
  onSessionExpired,
  onOpenAccount,
  onNotify,
}: OwnerAccessCardProps) {
  const [owners, setOwners] = useState<OwnerEntry[]>([]);
  const [passcodeConfigured, setPasscodeConfigured] = useState(true);
  const [usingCustomPasscode, setUsingCustomPasscode] = useState(false);
  const [usingEnvPasscode, setUsingEnvPasscode] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newOwnerEmail, setNewOwnerEmail] = useState('');
  const [addingOwner, setAddingOwner] = useState(false);

  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmNewPasscode, setConfirmNewPasscode] = useState('');
  const [rotating, setRotating] = useState(false);

  const fetchOwners = useCallback(async () => {
    if (!ownerPassToken) return;
    setLoading(true);
    setError(null);
    try {
      const result = await safeFetchJson<{
        owners: OwnerEntry[];
        passcodeConfigured: boolean;
        usingCustomPasscode: boolean;
        usingEnvPasscode?: boolean;
        passcodeUpdatedAt?: string;
      }>('/api/auth/owners', {}, ownerPassToken);
      if (!result.ok || !result.data) {
        if (result.status === 401) {
          onSessionExpired?.();
        }
        setError(result.error || 'Could not load owner access settings.');
        return;
      }
      setOwners(result.data.owners);
      setPasscodeConfigured(result.data.passcodeConfigured);
      setUsingCustomPasscode(result.data.usingCustomPasscode);
      setUsingEnvPasscode(Boolean(result.data.usingEnvPasscode));
      setUpdatedAt(result.data.passcodeUpdatedAt ?? null);
    } finally {
      setLoading(false);
    }
  }, [onSessionExpired, ownerPassToken]);

  useEffect(() => {
    void fetchOwners();
  }, [fetchOwners]);

  const handleAddOwner = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!ownerPassToken) return;
    const trimmed = newOwnerEmail.trim().toLowerCase();
    if (!isValidGmailAddress(trimmed)) {
      setError('Only @gmail.com email addresses are allowed.');
      return;
    }
    setAddingOwner(true);
    setError(null);
    try {
      const result = await safeFetchJson<{ error?: string }>(
        '/api/auth/owners',
        {
          method: 'POST',
          body: JSON.stringify({ email: trimmed }),
        },
        ownerPassToken
      );
      if (!result.ok) {
        if (result.status === 401) onSessionExpired?.();
        setError(result.error || 'Could not add owner email.');
        return;
      }
      setNewOwnerEmail('');
      await fetchOwners();
      onNotify('success', `Added ${trimmed} as an authorized owner.`);
    } finally {
      setAddingOwner(false);
    }
  };

  const handleRemoveOwner = async (email: string) => {
    if (!ownerPassToken) return;
    setError(null);
    const result = await safeFetchJson<{ error?: string }>(
      '/api/auth/owners',
      {
        method: 'DELETE',
        body: JSON.stringify({ email }),
      },
      ownerPassToken
    );
    if (!result.ok) {
      if (result.status === 401) onSessionExpired?.();
      setError(result.error || 'Could not remove owner email.');
      return;
    }
    await fetchOwners();
    onNotify('info', `Removed ${email} from authorized owners.`);
  };

  const handleUpdatePasscode = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!ownerPassToken) return;
    setError(null);

    if (usingEnvPasscode) {
      setError('The shared passcode is managed by the OWNER_PASSCODE secret in Settings → Secrets.');
      return;
    }
    if (newPasscode.length < 8) {
      setError('New shared passcode must be at least 8 characters long.');
      return;
    }
    if (newPasscode !== confirmNewPasscode) {
      setError('New passcode confirmation does not match.');
      return;
    }

    setRotating(true);
    try {
      const result = await safeFetchJson<{
        error?: string;
        token?: string;
        session?: OwnerPassSession;
        updatedAt?: string;
      }>(
        '/api/auth/update-passcode',
        {
          method: 'POST',
          body: JSON.stringify({
            currentPasscode,
            newPasscode,
          }),
        },
        ownerPassToken
      );
      if (!result.ok || !result.data) {
        if (result.status === 401) onSessionExpired?.();
        setError(result.error || 'Could not update shared passcode.');
        return;
      }
      setCurrentPasscode('');
      setNewPasscode('');
      setConfirmNewPasscode('');
      if (result.data.updatedAt) setUpdatedAt(result.data.updatedAt);
      setUsingCustomPasscode(true);
      if (result.data.token && result.data.session) {
        onOwnerPassTokenUpdated(result.data.token, result.data.session);
      }
      onNotify('success', 'Shared owner passcode updated securely for all owners.');
    } finally {
      setRotating(false);
    }
  };

  if (!ownerPassToken) {
    return (
      <div className="max-w-xl p-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[var(--accent)] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Multi-Owner Access & Shared Passcode
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
              Verify your Owner Passcode session in the Sign-In modal to add or remove co-owner Gmail
              accounts and customize the single shared owner passcode.
            </p>
          </div>
        </div>
        <div>
          <Button variant="secondary" size="sm" iconLeft={<KeyRound className="w-3.5 h-3.5" />} onClick={onOpenAccount}>
            Verify Owner Passcode
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl flex flex-col gap-6">
      {error && (
        <div className="flex flex-col gap-2">
          <ErrorBanner title="Owner access notice" message={error} />
          {error.toLowerCase().includes('session expired') && (
            <div>
              <Button
                variant="secondary"
                size="sm"
                iconLeft={<KeyRound className="w-3.5 h-3.5" />}
                onClick={onOpenAccount}
              >
                Sign in again
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Authorized Owner Gmail List */}
      <div className="p-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] flex flex-col gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
            Authorized Owner Gmails
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            All listed owner emails share one customizable server-verified passcode. Primary co-owners are protected from removal.
          </p>
        </div>

        <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] overflow-hidden">
          {loading && owners.length === 0 ? (
            <p className="p-3.5 text-xs text-[var(--text-muted)]">Loading authorized owners…</p>
          ) : (
            owners.map((owner) => (
              <div key={owner.email} className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-mono text-xs text-[var(--text-primary)] truncate">{owner.email}</p>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    {owner.primary ? 'Primary Co-Owner' : 'Additional Owner'}
                  </p>
                </div>
                {owner.removable && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveOwner(owner.email)}
                    aria-label={`Remove ${owner.email}`}
                    className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        <form onSubmit={(e) => void handleAddOwner(e)} className="flex flex-col sm:flex-row gap-2">
          <input
            type="email"
            value={newOwnerEmail}
            onChange={(e) => setNewOwnerEmail(e.target.value)}
            placeholder="co-owner@gmail.com"
            aria-label="New owner Gmail address"
            className="flex-1 h-9 px-3 rounded-lg bg-[var(--canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
          />
          <Button type="submit" size="sm" variant="secondary" loading={addingOwner} iconLeft={<Plus className="w-3.5 h-3.5" />}>
            Add Owner
          </Button>
        </form>
      </div>

      {/* Customize Shared Owner Passcode */}
      <form
        onSubmit={(e) => void handleUpdatePasscode(e)}
        className="p-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] flex flex-col gap-4"
      >
        <div>
          <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
            Customize Shared Owner Passcode
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
            {usingEnvPasscode
              ? 'Managed by the OWNER_PASSCODE environment secret. Update it in Settings → Secrets to change it.'
              : usingCustomPasscode
              ? 'Using your custom server-hashed passcode.'
              : passcodeConfigured
              ? 'Using the configured server passcode.'
              : 'No passcode set yet.'}
            {!usingEnvPasscode && updatedAt ? ` Last updated ${new Date(updatedAt).toLocaleString()}.` : ''}
          </p>
        </div>

        {passcodeConfigured && (
          <PasswordInput
            label="Current shared passcode"
            value={currentPasscode}
            onChange={(e) => setCurrentPasscode(e.target.value)}
            placeholder="Enter current passcode"
            autoComplete="current-password"
            required
          />
        )}

        <PasswordInput
          label="New shared passcode (min 8 chars)"
          value={newPasscode}
          onChange={(e) => setNewPasscode(e.target.value)}
          placeholder="Choose a new shared passcode"
          autoComplete="new-password"
          required
        />

        <PasswordInput
          label="Confirm new passcode"
          value={confirmNewPasscode}
          onChange={(e) => setConfirmNewPasscode(e.target.value)}
          placeholder="Re-enter new passcode"
          autoComplete="new-password"
          required
        />

        <div className="pt-1 flex justify-end">
          <Button
            type="submit"
            size="sm"
            loading={rotating}
            disabled={usingEnvPasscode}
            iconLeft={<KeyRound className="w-3.5 h-3.5" />}
          >
            Save Shared Passcode
          </Button>
        </div>
      </form>
    </div>
  );
}
