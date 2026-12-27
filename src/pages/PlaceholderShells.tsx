export function LegalPage({ type }: { type: 'privacy' | 'terms' }) {
  const isPrivacy = type === 'privacy';
  return (
    <div className="max-w-3xl mx-auto px-5 sm:px-8 py-14 sm:py-20">
      <p className="text-xs font-medium text-[var(--text-muted)] mb-2">
        Legal · Updated December 2026
      </p>
      <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[var(--text-primary)]">
        {isPrivacy ? 'Privacy Policy' : 'Terms of Service'}
      </h1>
      <div className="mt-8 space-y-6 text-[15px] leading-relaxed text-[var(--text-secondary)]">
        {isPrivacy ? (
          <>
            <p>
              NOVA uses Google sign-in strictly to verify user identity and, when authorized by the user, to access Gmail for reading recent messages and sending explicitly confirmed emails.
            </p>
            <p>
              Sessions are kept signed in using a signed HttpOnly browser cookie paired with in-memory tokens, and cleared immediately on sign-out. Authentication tokens are never stored in localStorage, sessionStorage, or public repositories.
            </p>
            <p>
              Private team workspace records, draft projects, team chat messages, analytics, and uploaded files are never exposed to unauthenticated or public visitors.
            </p>
          </>
        ) : (
          <>
            <p>
              Public visitors may browse NOVA documentation, published projects, and public source code for learning and evaluation under each project’s listed license.
            </p>
            <p>
              Community replies, feedback, bug reports, and improvement suggestions must remain respectful, accurate, and free of harmful content or unauthorized credentials.
            </p>
            <p>
              Unauthorized attempts to modify projects, escalate roles, bypass security rules, or probe private team endpoints are strictly prohibited.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
