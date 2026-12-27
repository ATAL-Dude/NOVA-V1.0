const GMAIL_REGEX = /^[^\s@]+@(gmail|googlemail)\.com$/i;

export function isValidGmailAddress(email: string): boolean {
  return GMAIL_REGEX.test(email.trim());
}

export interface ApiJsonResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
}

export async function safeFetchJson<T>(
  input: RequestInfo | URL,
  init: RequestInit = {},
  authToken?: string | null
): Promise<ApiJsonResult<T>> {
  const headers = new Headers(init.headers);
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'NOVA');
  }
  if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  let res: Response;
  try {
    res = await fetch(input, {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      error: 'Could not reach the server. Check your internet connection and try again.',
    };
  }

  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return {
      ok: false,
      status: res.status,
      data: null,
      error:
        res.status === 404
          ? 'Authentication service route was not found on this deployment (HTTP 404). Make sure the server backend is running.'
          : `Server returned an unexpected response (HTTP ${res.status}). Please redeploy or try again.`,
    };
  }

  try {
    const parsed = (await res.json()) as T & { error?: string };
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: parsed,
        error:
          parsed && typeof parsed.error === 'string' && parsed.error.trim()
            ? parsed.error
            : `Request failed (HTTP ${res.status}).`,
      };
    }
    return { ok: true, status: res.status, data: parsed, error: null };
  } catch {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: `Could not read server response (HTTP ${res.status}).`,
    };
  }
}
