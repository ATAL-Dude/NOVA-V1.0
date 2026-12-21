export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

interface GmailListResponse {
  messages?: Array<{ id: string; threadId: string }>;
  resultSizeEstimate?: number;
}

interface GmailHeader {
  name: string;
  value: string;
}

interface GmailMessageResponse {
  id: string;
  threadId: string;
  snippet?: string;
  payload?: {
    headers?: GmailHeader[];
  };
}

function getHeader(headers: GmailHeader[] | undefined, name: string): string {
  if (!headers) return '';
  const match = headers.find((h) => h.name.toLowerCase() === name.toLowerCase());
  return match?.value ?? '';
}

export class GmailAuthError extends Error {
  constructor(message = 'Your Gmail session has expired. Please sign in again.') {
    super(message);
    this.name = 'GmailAuthError';
  }
}

export async function listRecentGmailMessages(
  accessToken: string,
  maxResults = 5
): Promise<GmailMessageSummary[]> {
  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${encodeURIComponent(
      String(maxResults)
    )}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (listRes.status === 401) {
    throw new GmailAuthError();
  }
  if (!listRes.ok) {
    throw new Error(`Unable to read Gmail messages (HTTP ${listRes.status}).`);
  }

  const listData = (await listRes.json()) as GmailListResponse;
  const refs = listData.messages ?? [];
  if (refs.length === 0) {
    return [];
  }

  const details = await Promise.all(
    refs.map(async (ref) => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
          ref.id
        )}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (msgRes.status === 401) {
        throw new GmailAuthError();
      }
      if (!msgRes.ok) {
        return null;
      }
      const msg = (await msgRes.json()) as GmailMessageResponse;
      return {
        id: msg.id,
        threadId: msg.threadId,
        subject: getHeader(msg.payload?.headers, 'Subject') || '(No subject)',
        from: getHeader(msg.payload?.headers, 'From') || 'Unknown sender',
        date: getHeader(msg.payload?.headers, 'Date') || '',
        snippet: msg.snippet ?? '',
      } satisfies GmailMessageSummary;
    })
  );

  return details.filter((item): item is GmailMessageSummary => item !== null);
}

function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export async function sendGmailMessage(
  accessToken: string,
  params: { to: string; subject: string; body: string }
): Promise<{ id: string }> {
  const to = sanitizeHeaderValue(params.to);
  const subject = sanitizeHeaderValue(params.subject);
  const body = params.body.trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    throw new Error('Please enter a valid recipient email address.');
  }
  if (!subject) {
    throw new Error('Please provide a subject line.');
  }
  if (!body) {
    throw new Error('Please write a message before sending.');
  }

  const rawMime = [
    `To: ${to}`,
    `Subject: ${subject}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'MIME-Version: 1.0',
    '',
    body,
  ].join('\r\n');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: encodeBase64Url(rawMime) }),
  });

  if (res.status === 401) {
    throw new GmailAuthError();
  }
  if (!res.ok) {
    throw new Error(`Gmail could not send this message (HTTP ${res.status}).`);
  }

  return (await res.json()) as { id: string };
}
