import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.set('trust proxy', 1);
app.use('/api/search/smart-match', express.json({ limit: '7mb' }));
app.use('/api/projects', express.json({ limit: '2mb' }));
app.use('/api/team', express.json({ limit: '2mb' }));
app.use(express.json({ limit: '512kb' }));

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

interface SearchCitationSource {
  title: string;
  url: string;
}

function extractUrlCitations(steps: unknown): SearchCitationSource[] {
  const seen = new Map<string, SearchCitationSource>();
  if (!Array.isArray(steps)) return [];

  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const typedStep = step as { type?: string; content?: unknown[] };
    if (typedStep.type !== 'model_output' || !Array.isArray(typedStep.content)) continue;

    for (const block of typedStep.content) {
      if (!block || typeof block !== 'object') continue;
      const typedBlock = block as { type?: string; annotations?: unknown[] };
      if (typedBlock.type !== 'text' || !Array.isArray(typedBlock.annotations)) continue;

      for (const ann of typedBlock.annotations) {
        if (!ann || typeof ann !== 'object') continue;
        const typedAnn = ann as { type?: string; url?: string; title?: string };
        if (typedAnn.type === 'url_citation' && typeof typedAnn.url === 'string') {
          const url = typedAnn.url.trim();
          if (/^https?:\/\//i.test(url) && !seen.has(url)) {
            seen.set(url, {
              url,
              title: typeof typedAnn.title === 'string' && typedAnn.title.trim() ? typedAnn.title.trim() : url,
            });
          }
        }
      }
    }
  }
  return Array.from(seen.values()).slice(0, 12);
}

function formatGeminiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message: 'Gemini API access was denied. Check your API key in Settings > Secrets and try again.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return {
      status: 429,
      message: 'Gemini API rate or quota limit reached. Please wait a moment or check Settings > Secrets.',
    };
  }
  return {
    status: 502,
    message: raw || 'Gemini search request failed.',
  };
}

const PRIMARY_OWNER_EMAILS = [
  'arghabhowmik009@gmail.com',
  'oxygenislife02@gmail.com',
];

const STORE_DIR = process.env.NOVA_STORE_DIR?.trim()
  ? path.resolve(process.env.NOVA_STORE_DIR.trim())
  : process.cwd();
const STORE_PATH = path.resolve(STORE_DIR, '.nova-owner-store.json');
const DB_STORE_PATH = path.resolve(STORE_DIR, '.nova-db-store.json');
const SESSION_COOKIE_NAME = 'nova_session';
const SESSION_MAX_AGE_SEC = 12 * 60 * 60;
const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_SEC * 1000;
const MAX_USERS = 10;

interface ClaimedCredential {
  salt: string;
  hash: string;
}

type AccountRole = 'owner' | 'member' | 'user';

interface StoredUserAccount {
  uid: string;
  email: string;
  username: string;
  credential: ClaimedCredential;
  role: AccountRole;
  bio: string;
  githubUrl: string;
  gitUrl: string;
  websiteUrl: string;
  avatarUrl: string;
  createdAt: string;
  updatedAt: string;
}

interface PersistedOwnerConfig {
  credential: ClaimedCredential | null;
  extraOwners: string[];
  users: Record<string, StoredUserAccount>;
  sessionSecret?: string;
  tokenVersion?: number;
  updatedAt: string;
}

function sanitizeSafeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 1024);
  if (!trimmed) return '';
  return /^https?:\/\/[^\s<>"]+$/i.test(trimmed) ? trimmed : '';
}

function makeUserUid(email: string): string {
  return `usr_${crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 14)}`;
}

function loadPersistedConfig(): PersistedOwnerConfig {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedOwnerConfig>;
      const usersMap: Record<string, StoredUserAccount> = {};
      if (parsed.users && typeof parsed.users === 'object') {
        for (const [k, v] of Object.entries(parsed.users)) {
          if (!v || typeof v !== 'object') continue;
          const acc = v as Partial<StoredUserAccount>;
          const cleanEmail = String(acc.email ?? k).trim().toLowerCase();
          if (
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) &&
            acc.credential &&
            typeof acc.credential.salt === 'string' &&
            typeof acc.credential.hash === 'string'
          ) {
            usersMap[cleanEmail] = {
              uid: typeof acc.uid === 'string' && acc.uid ? acc.uid : makeUserUid(cleanEmail),
              email: cleanEmail,
              username: String(acc.username ?? cleanEmail.split('@')[0]).slice(0, 60) || 'NOVA User',
              credential: { salt: acc.credential.salt, hash: acc.credential.hash },
              role: acc.role === 'owner' || acc.role === 'member' ? acc.role : 'user',
              bio: String(acc.bio ?? '').slice(0, 1200),
              githubUrl: sanitizeSafeHttpUrl(acc.githubUrl),
              gitUrl: sanitizeSafeHttpUrl(acc.gitUrl),
              websiteUrl: sanitizeSafeHttpUrl(acc.websiteUrl),
              avatarUrl: sanitizeSafeHttpUrl(acc.avatarUrl),
              createdAt: typeof acc.createdAt === 'string' ? acc.createdAt : new Date().toISOString(),
              updatedAt: typeof acc.updatedAt === 'string' ? acc.updatedAt : new Date().toISOString(),
            };
          }
        }
      }
      return {
        credential:
          parsed.credential &&
          typeof parsed.credential.salt === 'string' &&
          typeof parsed.credential.hash === 'string'
            ? parsed.credential
            : null,
        extraOwners: Array.isArray(parsed.extraOwners)
          ? parsed.extraOwners
              .map((e) => String(e).trim().toLowerCase())
              .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
          : [],
        users: usersMap,
        sessionSecret:
          typeof parsed.sessionSecret === 'string' && parsed.sessionSecret.trim().length >= 32
            ? parsed.sessionSecret.trim()
            : undefined,
        tokenVersion:
          typeof parsed.tokenVersion === 'number' &&
          Number.isInteger(parsed.tokenVersion) &&
          parsed.tokenVersion >= 1
            ? parsed.tokenVersion
            : 1,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    }
  } catch {
    // Ignore read errors and fall back to fresh in-memory config
  }
  return { credential: null, extraOwners: [], users: {}, tokenVersion: 1, updatedAt: new Date().toISOString() };
}

function persistConfig(config: PersistedOwnerConfig): void {
  const tmpPath = `${STORE_PATH}.${process.pid}.tmp`;
  try {
    fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
    fs.writeFileSync(tmpPath, JSON.stringify(config, null, 2), { mode: 0o600 });
    fs.renameSync(tmpPath, STORE_PATH);
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup failure
    }
    // Read-only filesystem fallback: keep config active in memory
  }
}

let ownerConfig: PersistedOwnerConfig = loadPersistedConfig();

function getEnvOwnerEmails(): string[] {
  return (process.env.OWNER_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
}

function getAllOwnerEmails(): Set<string> {
  return new Set([
    ...PRIMARY_OWNER_EMAILS,
    ...getEnvOwnerEmails(),
    ...ownerConfig.extraOwners,
  ]);
}

function isPrimaryOwner(email: string): boolean {
  return PRIMARY_OWNER_EMAILS.includes(email.trim().toLowerCase());
}

function resolveSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (ownerConfig.sessionSecret && ownerConfig.sessionSecret.length >= 32) {
    return ownerConfig.sessionSecret;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  ownerConfig = { ...ownerConfig, sessionSecret: generated };
  persistConfig(ownerConfig);
  return generated;
}

const SESSION_SECRET = resolveSessionSecret();

interface AuthSessionPayload {
  sub: string;
  email: string;
  username: string;
  role: AccountRole;
  exp: number;
  jti: string;
  ver: number;
}

// Bumping tokenVersion immediately revokes all earlier sessions after a passcode rotation
let tokenVersion = ownerConfig.tokenVersion ?? 1;
const revokedTokens = new Set<string>();
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxRequests = 12, windowMs = 5 * 60 * 1000): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(key);
  if (!entry || entry.resetAt <= now) {
    rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) {
    return false;
  }
  entry.count += 1;
  return true;
}

function hashPasscode(passcode: string, saltHex?: string): ClaimedCredential {
  const salt = saltHex ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 32).toString('hex');
  return { salt, hash: derived };
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, Buffer.alloc(bufA.length));
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function signSession(payload: AuthSessionPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySessionToken(token: string): AuthSessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  if (!safeEqualString(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as AuthSessionPayload;
    if (
      !parsed ||
      (parsed.role !== 'owner' && parsed.role !== 'member' && parsed.role !== 'user') ||
      parsed.exp < Date.now() ||
      parsed.ver !== tokenVersion ||
      revokedTokens.has(parsed.jti)
    ) {
      return null;
    }
    const normalizedEmail = typeof parsed.email === 'string' ? parsed.email.trim().toLowerCase() : '';
    const liveUser = normalizedEmail ? ownerConfig.users[normalizedEmail] : undefined;
    const isListedOwner = getAllOwnerEmails().has(normalizedEmail);
    if (!liveUser && !isListedOwner) {
      return null;
    }
    const liveRole: AccountRole = isListedOwner
      ? 'owner'
      : liveUser?.role === 'owner'
      ? 'owner'
      : liveUser?.role === 'member'
      ? 'member'
      : liveUser
      ? 'user'
      : parsed.role;
    return { ...parsed, email: normalizedEmail || parsed.email, role: liveRole };
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie ?? '';
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isSecureRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const encoded = encodeURIComponent(token);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encoded}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${SESSION_MAX_AGE_SEC}`,
  ];
  if (isSecureRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'Max-Age=0',
  ];
  if (isSecureRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function isMutatingMethod(method: string): boolean {
  return method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
}

function verifyCookieCsrf(req: Request): boolean {
  const requestedWith = String(req.headers['x-requested-with'] ?? '').trim();
  if (requestedWith === 'NOVA') return true;
  const origin = String(req.headers.origin ?? '').trim();
  if (!origin) return false;
  try {
    const parsedOrigin = new URL(origin);
    const forwardedHost = String(req.headers['x-forwarded-host'] ?? '').split(',')[0].trim();
    const host = (forwardedHost || String(req.headers.host ?? '')).trim();
    return Boolean(host) && parsedOrigin.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

function extractSessionToken(req: Request): { token: string; viaCookie: boolean } {
  const authHeader = req.headers.authorization ?? '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (bearer) {
    return { token: bearer, viaCookie: false };
  }
  const cookies = parseCookies(req);
  const cookieToken = (cookies[SESSION_COOKIE_NAME] ?? '').trim();
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }
  return { token: '', viaCookie: false };
}

function getOptionalSession(req: Request): AuthSessionPayload | null {
  const { token } = extractSessionToken(req);
  if (!token) return null;
  return verifySessionToken(token);
}

function requireSession(req: Request, res: Response): AuthSessionPayload | null {
  const { token, viaCookie } = extractSessionToken(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in first.' });
    return null;
  }
  if (viaCookie && isMutatingMethod(req.method) && !verifyCookieCsrf(req)) {
    res.status(403).json({ error: 'Request origin could not be verified. Please refresh and try again.' });
    return null;
  }
  const session = verifySessionToken(token);
  if (!session) {
    if (viaCookie) clearSessionCookie(req, res);
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return null;
  }
  return session;
}

function requireOwnerSession(req: Request, res: Response): AuthSessionPayload | null {
  const session = requireSession(req, res);
  if (!session) return null;
  if (session.role !== 'owner') {
    res.status(403).json({ error: 'Owner permissions are required for this action.' });
    return null;
  }
  return session;
}

// Server-side salted scrypt credential for initial shared owner passcode (replaced when rotated or overridden by OWNER_PASSCODE env)
const DEFAULT_OWNER_CREDENTIAL: ClaimedCredential = {
  salt: '7d10e1a8c2a5e31d4e73e93f6bd93d51',
  hash: 'cdd1350ef2c2a82dcd4cc5163463b0e6af84c18b79b597d07c2cf404266e3750',
};

function getEnvPasscode(): string {
  return (process.env.OWNER_PASSCODE ?? '').trim();
}

function isPasscodeConfigured(): boolean {
  return true;
}

function isGmailOrListedOwner(email: string): boolean {
  if (getAllOwnerEmails().has(email)) return true;
  return /^[^\s@]+@(gmail|googlemail)\.com$/i.test(email);
}

function verifyActivePasscode(candidate: string): boolean {
  // Configured environment secret always takes precedence over stored/fallback hashes
  const envPasscode = getEnvPasscode();
  if (envPasscode.length > 0) {
    return safeEqualString(candidate, envPasscode);
  }
  if (ownerConfig.credential) {
    const check = hashPasscode(candidate, ownerConfig.credential.salt);
    return safeEqualString(check.hash, ownerConfig.credential.hash);
  }
  const defaultCheck = hashPasscode(candidate, DEFAULT_OWNER_CREDENTIAL.salt);
  return safeEqualString(defaultCheck.hash, DEFAULT_OWNER_CREDENTIAL.hash);
}

function createAuthSession(email: string, username: string, role: AccountRole): AuthSessionPayload {
  const existingUser = ownerConfig.users[email];
  return {
    sub: existingUser?.uid ?? makeUserUid(email),
    email,
    username,
    role,
    exp: Date.now() + SESSION_MAX_AGE_MS,
    jti: crypto.randomBytes(12).toString('hex'),
    ver: tokenVersion,
  };
}

function buildPublicSessionResponse(session: AuthSessionPayload) {
  const profile = ownerConfig.users[session.email];
  return {
    uid: session.sub,
    email: session.email,
    username: profile?.username || session.username,
    role: session.role,
    expiresAt: session.exp,
    bio: profile?.bio ?? '',
    githubUrl: profile?.githubUrl ?? '',
    gitUrl: profile?.gitUrl ?? '',
    websiteUrl: profile?.websiteUrl ?? '',
    avatarUrl: profile?.avatarUrl ?? '',
  };
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    passcodeConfigured: isPasscodeConfigured(),
    needsInitialClaim: !isPasscodeConfigured(),
    ownerCount: getAllOwnerEmails().size,
    userCount: Object.keys(ownerConfig.users).length,
    maxUsers: MAX_USERS,
    timestamp: new Date().toISOString(),
  });
});

app.post('/api/auth/claim-owner', (req: Request, res: Response) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`claim:${ip}`, 8, 10 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many attempts. Please wait a few minutes and try again.' });
    return;
  }

  if (isPasscodeConfigured()) {
    res.status(409).json({ error: 'A shared owner passcode is already configured.' });
    return;
  }

  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const username = typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 60) : '';
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';

  if (!getAllOwnerEmails().has(email)) {
    res.status(403).json({ error: 'This Gmail address is not authorized to claim Owner access.' });
    return;
  }
  if (!username) {
    res.status(400).json({ error: 'Please enter a username.' });
    return;
  }
  if (passcode.length < 8 || passcode.length > 128) {
    res.status(400).json({ error: 'Choose a shared passcode between 8 and 128 characters.' });
    return;
  }

  ownerConfig = {
    ...ownerConfig,
    credential: hashPasscode(passcode),
    updatedAt: new Date().toISOString(),
  };
  persistConfig(ownerConfig);

  const session = createAuthSession(email, username, 'owner');
  const token = signSession(session);
  setSessionCookie(req, res, token);
  res.status(201).json({
    token,
    session: buildPublicSessionResponse(session),
  });
});

// Register with Gmail ID + Username + Password (if password matches Owner Passcode, registers as Owner too)
app.post('/api/auth/register', (req: Request, res: Response) => {
  const ip = req.ip || 'unknown';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!checkRateLimit(`register:${ip}:${email || 'anon'}`, 15, 10 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many sign-up attempts. Please wait a few minutes and try again.' });
    return;
  }

  const username = typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 60) : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid @gmail.com address.' });
    return;
  }
  if (!isGmailOrListedOwner(email)) {
    res.status(400).json({ error: 'Only @gmail.com email addresses are allowed.' });
    return;
  }
  if (username.length < 2) {
    res.status(400).json({ error: 'Please enter a username (at least 2 characters).' });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Choose a password between 6 and 128 characters.' });
    return;
  }

  const isOwnerPass = verifyActivePasscode(password);
  const existing = ownerConfig.users[email];
  if (existing) {
    res.status(409).json({ error: 'An account with this Gmail ID already exists. Switch to Sign In instead.' });
    return;
  }

  if (Object.keys(ownerConfig.users).length >= MAX_USERS) {
    res.status(403).json({
      error: `Maximum user limit reached (${MAX_USERS} people). Ask an Owner to remove an inactive account before registering.`,
    });
    return;
  }

  if (isOwnerPass && !getAllOwnerEmails().has(email)) {
    const nextExtra = ownerConfig.extraOwners.length >= MAX_USERS
      ? [...ownerConfig.extraOwners.slice(-(MAX_USERS - 1)), email]
      : [...ownerConfig.extraOwners, email];
    ownerConfig = { ...ownerConfig, extraOwners: nextExtra };
  }

  const resolvedRole: AccountRole =
    isOwnerPass || getAllOwnerEmails().has(email) ? 'owner' : 'user';
  const nowIso = new Date().toISOString();

  ownerConfig = {
    ...ownerConfig,
    users: {
      ...ownerConfig.users,
      [email]: {
        uid: makeUserUid(email),
        email,
        username,
        credential: hashPasscode(password),
        role: resolvedRole,
        bio: '',
        githubUrl: '',
        gitUrl: '',
        websiteUrl: '',
        avatarUrl: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    },
    updatedAt: nowIso,
  };
  persistConfig(ownerConfig);

  const session = createAuthSession(email, username, resolvedRole);
  const token = signSession(session);
  setSessionCookie(req, res, token);
  res.status(201).json({
    token,
    session: buildPublicSessionResponse(session),
  });
});

// Sign in with Gmail ID + Password (if password matches Owner Passcode, any Gmail signs in as Owner too)
app.post('/api/auth/login', (req: Request, res: Response) => {
  const ip = req.ip || 'unknown';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!checkRateLimit(`login:${ip}:${email || 'anon'}`, 20, 5 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many sign-in attempts. Please wait a few minutes and try again.' });
    return;
  }

  const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 60) : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) {
    res.status(400).json({ error: 'Please enter your @gmail.com ID and password.' });
    return;
  }
  if (!isGmailOrListedOwner(email)) {
    res.status(403).json({ error: 'Only @gmail.com email addresses are allowed.' });
    return;
  }

  const isOwnerPass = verifyActivePasscode(password);
  const existing = ownerConfig.users[email];

  if (isOwnerPass) {
    if (!existing && Object.keys(ownerConfig.users).length >= MAX_USERS) {
      res.status(403).json({
        error: `Maximum user limit reached (${MAX_USERS} people). Ask an Owner to remove an inactive account first.`,
      });
      return;
    }
    if (!getAllOwnerEmails().has(email)) {
      const nextExtra = ownerConfig.extraOwners.length >= MAX_USERS
        ? [...ownerConfig.extraOwners.slice(-(MAX_USERS - 1)), email]
        : [...ownerConfig.extraOwners, email];
      ownerConfig = { ...ownerConfig, extraOwners: nextExtra };
    }
    const resolvedUsername = rawUsername || existing?.username || email.split('@')[0] || 'NOVA Owner';
    const nowIso = new Date().toISOString();
    ownerConfig = {
      ...ownerConfig,
      users: {
        ...ownerConfig.users,
        [email]: {
          uid: existing?.uid ?? makeUserUid(email),
          email,
          username: resolvedUsername,
          credential: existing?.credential ?? hashPasscode(password),
          role: 'owner',
          bio: existing?.bio ?? '',
          githubUrl: existing?.githubUrl ?? '',
          gitUrl: existing?.gitUrl ?? '',
          websiteUrl: existing?.websiteUrl ?? '',
          avatarUrl: existing?.avatarUrl ?? '',
          createdAt: existing?.createdAt ?? nowIso,
          updatedAt: nowIso,
        },
      },
      updatedAt: nowIso,
    };
    persistConfig(ownerConfig);

    const session = createAuthSession(email, resolvedUsername, 'owner');
    const token = signSession(session);
    setSessionCookie(req, res, token);
    res.json({
      token,
      session: buildPublicSessionResponse(session),
    });
    return;
  }

  if (!existing) {
    res.status(401).json({ error: 'Account not found for this Gmail ID. Create an account first or check your password.' });
    return;
  }

  const check = hashPasscode(password, existing.credential.salt);
  if (!safeEqualString(check.hash, existing.credential.hash)) {
    res.status(401).json({ error: 'Incorrect Gmail ID or password.' });
    return;
  }

  const resolvedRole: AccountRole = getAllOwnerEmails().has(email) ? 'owner' : existing.role;
  const session = createAuthSession(email, existing.username, resolvedRole);
  const token = signSession(session);
  setSessionCookie(req, res, token);
  res.json({
    token,
    session: buildPublicSessionResponse(session),
  });
});

app.post('/api/auth/verify-owner', (req: Request, res: Response) => {
  const ip = req.ip || 'unknown';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!checkRateLimit(`verify:${ip}:${email || 'anon'}`, 20, 5 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many verification attempts. Please wait a few minutes and try again.' });
    return;
  }

  const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 60) : '';
  const username = rawUsername || ownerConfig.users[email]?.username || email.split('@')[0] || 'NOVA Owner';
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';

  if (!email || !passcode) {
    res.status(400).json({ error: 'Please enter your @gmail.com address and owner passcode.' });
    return;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid @gmail.com address.' });
    return;
  }

  if (!isGmailOrListedOwner(email)) {
    res.status(403).json({ error: 'Only @gmail.com email addresses are allowed.' });
    return;
  }

  if (!verifyActivePasscode(passcode)) {
    res.status(401).json({ error: 'Invalid owner passcode.' });
    return;
  }

  const existingUser = ownerConfig.users[email];
  if (!existingUser && Object.keys(ownerConfig.users).length >= MAX_USERS) {
    res.status(403).json({
      error: `Maximum user limit reached (${MAX_USERS} people). Ask an Owner to remove an inactive account first.`,
    });
    return;
  }

  const nowIso = new Date().toISOString();
  // Register verified Gmail in ownerConfig.extraOwners and ownerConfig.users so every owner counts toward the 10-user database
  let nextExtra = ownerConfig.extraOwners;
  if (!getAllOwnerEmails().has(email)) {
    nextExtra = ownerConfig.extraOwners.length >= MAX_USERS
      ? [...ownerConfig.extraOwners.slice(-(MAX_USERS - 1)), email]
      : [...ownerConfig.extraOwners, email];
  }
  ownerConfig = {
    ...ownerConfig,
    extraOwners: nextExtra,
    users: {
      ...ownerConfig.users,
      [email]: {
        uid: existingUser?.uid ?? makeUserUid(email),
        email,
        username,
        credential: existingUser?.credential ?? hashPasscode(crypto.randomBytes(24).toString('hex')),
        role: 'owner',
        bio: existingUser?.bio ?? '',
        githubUrl: existingUser?.githubUrl ?? '',
        gitUrl: existingUser?.gitUrl ?? '',
        websiteUrl: existingUser?.websiteUrl ?? '',
        avatarUrl: existingUser?.avatarUrl ?? '',
        createdAt: existingUser?.createdAt ?? nowIso,
        updatedAt: nowIso,
      },
    },
    updatedAt: nowIso,
  };
  persistConfig(ownerConfig);

  const session = createAuthSession(email, username, 'owner');
  const token = signSession(session);
  setSessionCookie(req, res, token);
  res.json({
    token,
    session: buildPublicSessionResponse(session),
  });
});

app.get('/api/auth/session', (req: Request, res: Response) => {
  const { token, viaCookie } = extractSessionToken(req);
  if (!token) {
    res.status(401).json({ error: 'No active session.' });
    return;
  }
  const session = verifySessionToken(token);
  if (!session) {
    if (viaCookie) clearSessionCookie(req, res);
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  res.json({
    token,
    session: buildPublicSessionResponse(session),
  });
});

app.get('/api/auth/profile', (req: Request, res: Response) => {
  const session = requireSession(req, res);
  if (!session) return;
  res.json({ profile: buildPublicSessionResponse(session) });
});

app.put('/api/auth/profile', (req: Request, res: Response) => {
  const session = requireSession(req, res);
  if (!session) return;

  const username = typeof req.body?.username === 'string' ? req.body.username.trim().slice(0, 60) : '';
  const bio = typeof req.body?.bio === 'string' ? req.body.bio.trim().slice(0, 1200) : '';
  const githubUrl = sanitizeSafeHttpUrl(req.body?.githubUrl);
  const gitUrl = sanitizeSafeHttpUrl(req.body?.gitUrl);
  const websiteUrl = sanitizeSafeHttpUrl(req.body?.websiteUrl);
  const avatarUrl = sanitizeSafeHttpUrl(req.body?.avatarUrl);

  const existing = ownerConfig.users[session.email];
  const nowIso = new Date().toISOString();
  const nextUsername = username || existing?.username || session.username;

  ownerConfig = {
    ...ownerConfig,
    users: {
      ...ownerConfig.users,
      [session.email]: {
        uid: existing?.uid ?? session.sub,
        email: session.email,
        username: nextUsername,
        credential: existing?.credential ?? hashPasscode(crypto.randomBytes(24).toString('hex')),
        role: session.role,
        bio,
        githubUrl,
        gitUrl,
        websiteUrl,
        avatarUrl,
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      },
    },
    updatedAt: nowIso,
  };
  persistConfig(ownerConfig);

  const refreshed = createAuthSession(session.email, nextUsername, session.role);
  const refreshedToken = signSession(refreshed);
  setSessionCookie(req, res, refreshedToken);
  res.json({
    token: refreshedToken,
    session: buildPublicSessionResponse(refreshed),
  });
});

app.get('/api/auth/users', (req: Request, res: Response) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;
  const users = Object.values(ownerConfig.users).map((u) => ({
    uid: u.uid,
    email: u.email,
    username: u.username,
    role: getAllOwnerEmails().has(u.email) ? 'owner' : u.role,
    isPrimaryOwner: isPrimaryOwner(u.email),
    createdAt: u.createdAt,
  }));
  res.json({ users, userCount: users.length, maxUsers: MAX_USERS });
});

app.delete('/api/auth/users/:email', (req: Request, res: Response) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;

  const email = decodeURIComponent(String(req.params.email ?? '')).trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Valid user email is required.' });
    return;
  }
  if (email === session.email.trim().toLowerCase()) {
    res.status(400).json({ error: 'You cannot remove your own active account.' });
    return;
  }
  if (isPrimaryOwner(email) || getEnvOwnerEmails().includes(email)) {
    res.status(403).json({ error: 'Primary co-owner accounts cannot be removed.' });
    return;
  }
  if (!ownerConfig.users[email]) {
    res.status(404).json({ error: 'User account not found.' });
    return;
  }

  const nextUsers = { ...ownerConfig.users };
  delete nextUsers[email];
  ownerConfig = {
    ...ownerConfig,
    users: nextUsers,
    extraOwners: ownerConfig.extraOwners.filter((e) => e !== email),
    updatedAt: new Date().toISOString(),
  };
  persistConfig(ownerConfig);

  res.json({
    ok: true,
    email,
    userCount: Object.keys(ownerConfig.users).length,
    maxUsers: MAX_USERS,
  });
});

app.put('/api/auth/users/role', (req: Request, res: Response) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;

  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const requestedRole = typeof req.body?.role === 'string' ? req.body.role.trim().toLowerCase() : '';
  const nextRole: AccountRole =
    requestedRole === 'owner'
      ? 'owner'
      : requestedRole === 'member'
      ? 'member'
      : requestedRole === 'user' || requestedRole === 'visitor'
      ? 'user'
      : 'user';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !isGmailOrListedOwner(email)) {
    res.status(400).json({ error: 'Valid @gmail.com address is required.' });
    return;
  }
  if (!['owner', 'member', 'user', 'visitor'].includes(requestedRole)) {
    res.status(400).json({ error: 'Invalid role specified.' });
    return;
  }
  if ((isPrimaryOwner(email) || getEnvOwnerEmails().includes(email)) && nextRole !== 'owner') {
    res.status(403).json({ error: 'Primary co-owner accounts cannot be demoted.' });
    return;
  }

  const existing = ownerConfig.users[email];
  let nextExtraOwners = [...ownerConfig.extraOwners];
  if (nextRole === 'owner') {
    if (!getAllOwnerEmails().has(email)) {
      nextExtraOwners =
        nextExtraOwners.length >= 100
          ? [...nextExtraOwners.slice(-99), email]
          : [...nextExtraOwners, email];
    }
  } else {
    nextExtraOwners = nextExtraOwners.filter((e) => e !== email);
  }

  const nowIso = new Date().toISOString();
  const nextUsers = { ...ownerConfig.users };
  if (existing) {
    nextUsers[email] = {
      ...existing,
      role: nextRole,
      updatedAt: nowIso,
    };
  }

  ownerConfig = {
    ...ownerConfig,
    extraOwners: nextExtraOwners,
    users: nextUsers,
    updatedAt: nowIso,
  };
  persistConfig(ownerConfig);

  res.json({ ok: true, email, role: nextRole });
});

app.get('/api/auth/owners', (req: Request, res: Response) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;

  const owners = Array.from(getAllOwnerEmails()).map((email) => ({
    email,
    primary: isPrimaryOwner(email),
    removable: !isPrimaryOwner(email) && !getEnvOwnerEmails().includes(email),
  }));

  res.json({
    owners,
    passcodeConfigured: isPasscodeConfigured(),
    passcodeUpdatedAt: ownerConfig.updatedAt,
    usingCustomPasscode: ownerConfig.credential !== null && getEnvPasscode().length === 0,
    usingEnvPasscode: getEnvPasscode().length > 0,
  });
});

app.post('/api/auth/owners', (req: Request, res: Response) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;

  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !isGmailOrListedOwner(email)) {
    res.status(400).json({ error: 'Enter a valid @gmail.com address.' });
    return;
  }
  if (getAllOwnerEmails().has(email)) {
    res.status(409).json({ error: 'That email already has Owner access.' });
    return;
  }
  const distinctEmails = new Set([...Object.keys(ownerConfig.users), ...ownerConfig.extraOwners]);
  if (!distinctEmails.has(email) && distinctEmails.size >= MAX_USERS) {
    res.status(403).json({
      error: `Maximum user limit reached (${MAX_USERS} people). Remove an inactive user account first.`,
    });
    return;
  }

  const nowIso = new Date().toISOString();
  const nextUsers = { ...ownerConfig.users };
  if (nextUsers[email]) {
    nextUsers[email] = { ...nextUsers[email], role: 'owner', updatedAt: nowIso };
  }
  ownerConfig = {
    ...ownerConfig,
    extraOwners: [...ownerConfig.extraOwners, email],
    users: nextUsers,
    updatedAt: nowIso,
  };
  persistConfig(ownerConfig);

  res.status(201).json({ ok: true, email });
});

app.delete('/api/auth/owners', (req: Request, res: Response) => {
  const session = requireOwnerSession(req, res);
  if (!session) return;

  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!email) {
    res.status(400).json({ error: 'Specify the owner email to remove.' });
    return;
  }
  if (isPrimaryOwner(email) || getEnvOwnerEmails().includes(email)) {
    res.status(403).json({ error: 'Primary co-owner accounts cannot be removed.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const nextUsers = { ...ownerConfig.users };
  if (nextUsers[email] && nextUsers[email].role === 'owner') {
    nextUsers[email] = { ...nextUsers[email], role: 'user', updatedAt: nowIso };
  }
  ownerConfig = {
    ...ownerConfig,
    extraOwners: ownerConfig.extraOwners.filter((e) => e !== email),
    users: nextUsers,
    updatedAt: nowIso,
  };
  persistConfig(ownerConfig);

  res.json({ ok: true, email });
});

app.post('/api/auth/update-passcode', (req: Request, res: Response) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`rotate:${ip}`, 8, 10 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many passcode changes. Please wait a few minutes.' });
    return;
  }

  const session = requireOwnerSession(req, res);
  if (!session) return;

  if (getEnvPasscode().length > 0) {
    res.status(409).json({
      error: 'The shared passcode is locked by the OWNER_PASSCODE environment secret. Update it in Settings → Secrets.',
    });
    return;
  }

  const currentPasscode = typeof req.body?.currentPasscode === 'string' ? req.body.currentPasscode : '';
  const newPasscode = typeof req.body?.newPasscode === 'string' ? req.body.newPasscode : '';

  if (isPasscodeConfigured() && !verifyActivePasscode(currentPasscode)) {
    res.status(401).json({ error: 'Current shared passcode is incorrect.' });
    return;
  }
  if (newPasscode.length < 8 || newPasscode.length > 128) {
    res.status(400).json({ error: 'New shared passcode must be between 8 and 128 characters.' });
    return;
  }

  // Rotate and persist tokenVersion so prior owner tokens remain revoked across restarts
  tokenVersion += 1;
  ownerConfig = {
    ...ownerConfig,
    credential: hashPasscode(newPasscode),
    tokenVersion,
    updatedAt: new Date().toISOString(),
  };
  persistConfig(ownerConfig);
  revokedTokens.clear();

  const refreshed = createAuthSession(session.email, session.username, 'owner');
  const refreshedToken = signSession(refreshed);
  setSessionCookie(req, res, refreshedToken);
  res.json({
    ok: true,
    updatedAt: ownerConfig.updatedAt,
    token: refreshedToken,
    session: buildPublicSessionResponse(refreshed),
  });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const { token, viaCookie } = extractSessionToken(req);
  if (viaCookie && !verifyCookieCsrf(req)) {
    res.status(403).json({ error: 'Request origin could not be verified.' });
    return;
  }
  if (token) {
    const session = verifySessionToken(token);
    if (session) {
      revokedTokens.add(session.jti);
    }
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// ---------- SERVER-SIDE SQL DATASETS & SAVED RESEARCH REPORTS ----------
interface ServerSqlColumn {
  key: string;
  label: string;
  type: 'text' | 'number' | 'boolean' | 'url';
}

interface ServerSqlTable {
  id: string;
  name: string;
  description: string;
  columns: ServerSqlColumn[];
  visibility: 'public' | 'team' | 'private';
  ownerUid: string;
  ownerName: string;
  rowCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

interface ServerSqlRow {
  id: string;
  cells: Record<string, string | number | boolean>;
  authorUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

interface ServerResearchReport {
  id: string;
  mode: 'smart' | 'google' | 'deep';
  query: string;
  summary: string;
  sources: Array<{ title: string; url: string }>;
  visibility: 'public' | 'team' | 'private';
  ownerUid: string;
  ownerName: string;
  createdAtMs: number;
}

interface ServerProjectCodeFile {
  name: string;
  language: string;
  code: string;
}

interface ServerProjectItem {
  id: string;
  name: string;
  summary: string;
  description: string;
  category: 'Hardware' | 'Software' | 'Robotics' | 'Research';
  status: 'Live' | 'Prototype' | 'In Progress' | 'Draft';
  technologies: string[];
  coverImage: string;
  githubUrl: string;
  demoUrl: string;
  docsUrl: string;
  codeSnippet: string;
  codeLanguage: string;
  codeFiles: ServerProjectCodeFile[];
  published: boolean;
  authorUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

interface ServerTeamMember {
  id: string;
  name: string;
  username: string;
  title: string;
  bio: string;
  skills: string[];
  githubUrl: string;
  gitUrl: string;
  websiteUrl: string;
  contactEmail: string;
  avatarUrl: string;
  role: 'owner' | 'member';
  linkedEmail: string;
  visible: boolean;
  order: number;
  createdAtMs: number;
  updatedAtMs: number;
}

interface ServerReleaseEntry {
  id: string;
  version: string;
  title: string;
  summary: string;
  category: 'Release' | 'Hardware' | 'Firmware' | 'Fix' | 'Announcement';
  projectId: string;
  projectName: string;
  published: boolean;
  authorUid: string;
  authorName: string;
  createdAtMs: number;
  updatedAtMs: number;
}

interface ServerSiteSettings {
  siteName: string;
  tagline: string;
  githubUrl: string;
  contactEmail: string;
  accentPreset: 'teal' | 'cobalt' | 'cyan' | 'emerald' | 'amber' | 'rose' | 'violet';
  updatedByUid: string;
  updatedAtMs: number;
}

interface ServerAuditEntry {
  id: string;
  actorUid: string;
  actorName: string;
  action: string;
  target: string;
  createdAtMs: number;
}

interface ServerDbStore {
  sqlTables: ServerSqlTable[];
  sqlRows: Record<string, ServerSqlRow[]>;
  reports: ServerResearchReport[];
  projects: ServerProjectItem[];
  teamMembers: ServerTeamMember[];
  releases: ServerReleaseEntry[];
  siteSettings: ServerSiteSettings | null;
  auditLog: ServerAuditEntry[];
}

function loadDbStore(): ServerDbStore {
  try {
    if (fs.existsSync(DB_STORE_PATH)) {
      const raw = fs.readFileSync(DB_STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<ServerDbStore>;
      return {
        sqlTables: Array.isArray(parsed.sqlTables) ? parsed.sqlTables : [],
        sqlRows: parsed.sqlRows && typeof parsed.sqlRows === 'object' ? parsed.sqlRows : {},
        reports: Array.isArray(parsed.reports) ? parsed.reports : [],
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        teamMembers: Array.isArray(parsed.teamMembers) ? parsed.teamMembers : [],
        releases: Array.isArray(parsed.releases) ? parsed.releases : [],
        siteSettings:
          parsed.siteSettings && typeof parsed.siteSettings === 'object'
            ? (parsed.siteSettings as ServerSiteSettings)
            : null,
        auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
      };
    }
  } catch {
    // Ignore read errors
  }
  return {
    sqlTables: [],
    sqlRows: {},
    reports: [],
    projects: [],
    teamMembers: [],
    releases: [],
    siteSettings: null,
    auditLog: [],
  };
}

function persistDbStore(store: ServerDbStore): void {
  try {
    fs.writeFileSync(DB_STORE_PATH, JSON.stringify(store, null, 2), { mode: 0o600 });
  } catch {
    // Read-only fallback
  }
}

let dbStore: ServerDbStore = loadDbStore();

const VALID_PROJECT_CATEGORIES = new Set(['Hardware', 'Software', 'Robotics', 'Research']);
const VALID_PROJECT_STATUSES = new Set(['Live', 'Prototype', 'In Progress', 'Draft']);
const VALID_RELEASE_CATEGORIES = new Set(['Release', 'Hardware', 'Firmware', 'Fix', 'Announcement']);
const VALID_ACCENT_PRESETS = new Set(['teal', 'cobalt', 'cyan', 'emerald', 'amber', 'rose', 'violet']);

function requireStaffSession(req: Request, res: Response): AuthSessionPayload | null {
  const session = requireSession(req, res);
  if (!session) return null;
  if (session.role !== 'owner' && session.role !== 'member') {
    res.status(403).json({ error: 'Owner or Team Member access is required for this action.' });
    return null;
  }
  return session;
}

function sanitizeEntityId(raw: unknown, prefix: string): string {
  const clean = typeof raw === 'string' ? raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) : '';
  return clean || `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

function sanitizeSafeImageSource(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 1024 && /^https?:\/\/[^\s<>"]+$/i.test(trimmed)) return trimmed;
  if (
    trimmed.length <= 256 &&
    /^\/(?:src\/)?assets\/[A-Za-z0-9_./-]+\.(?:png|jpe?g|webp)$/i.test(trimmed) &&
    !trimmed.includes('..')
  ) {
    return trimmed;
  }
  if (
    trimmed.length <= 550000 &&
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
  ) {
    return trimmed;
  }
  return '';
}

function sanitizeCodeFiles(raw: unknown): ServerProjectCodeFile[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
    .slice(0, 8)
    .map((f, i) => ({
      name: String(f.name ?? `file_${i + 1}.ts`).trim().slice(0, 80) || `file_${i + 1}.ts`,
      language: String(f.language ?? 'typescript').trim().slice(0, 40) || 'typescript',
      code: String(f.code ?? '').slice(0, 20000),
    }))
    .filter((f) => f.name.length > 0 || f.code.length > 0);
}

function sanitizeStringList(raw: unknown, maxItems = 12, maxLen = 40): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((v) => String(v ?? '').trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function appendServerAudit(session: AuthSessionPayload, action: string, target: string): void {
  const entry: ServerAuditEntry = {
    id: `aud_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    actorUid: session.sub,
    actorName: (session.username || session.email || 'Team Member').slice(0, 100),
    action: action.slice(0, 160),
    target: target.slice(0, 160),
    createdAtMs: Date.now(),
  };
  dbStore = {
    ...dbStore,
    auditLog: [entry, ...dbStore.auditLog].slice(0, 120),
  };
}

function canReadServerRecord(
  visibility: 'public' | 'team' | 'private',
  ownerUid: string,
  session: AuthSessionPayload | null
): boolean {
  if (visibility === 'public') return true;
  if (!session) return false;
  if (session.role === 'owner' || ownerUid === session.sub) return true;
  if (visibility === 'team' && session.role === 'member') return true;
  return false;
}

function canWriteServerTable(table: ServerSqlTable, session: AuthSessionPayload): boolean {
  if (session.role === 'owner' || table.ownerUid === session.sub) return true;
  if (table.visibility === 'team' && session.role === 'member') return true;
  return false;
}

app.get('/api/db/sql-tables', (req: Request, res: Response) => {
  const session = getOptionalSession(req);
  const tables = dbStore.sqlTables
    .filter((t: ServerSqlTable) => canReadServerRecord(t.visibility, t.ownerUid, session))
    .sort((a: ServerSqlTable, b: ServerSqlTable) => b.updatedAtMs - a.updatedAtMs);
  res.json({ tables });
});

app.post('/api/db/sql-tables', (req: Request, res: Response) => {
  const session = requireSession(req, res);
  if (!session) return;

  const rawName = typeof req.body?.name === 'string' ? req.body.name : '';
  const cleanName = rawName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^[^a-z]+/, '')
    .slice(0, 60) || 'custom_dataset';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 300) : '';
  const visRaw = req.body?.visibility;
  const visibility: 'public' | 'team' | 'private' =
    visRaw === 'team' && (session.role === 'owner' || session.role === 'member')
      ? 'team'
      : visRaw === 'private'
      ? 'private'
      : 'public';

  const rawCols = Array.isArray(req.body?.columns) ? req.body.columns.slice(0, 15) : [];
  const columns: ServerSqlColumn[] = rawCols
    .filter((c: unknown): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .map((c: Record<string, unknown>): ServerSqlColumn => {
      const key = String(c.key ?? 'col').replace(/[^a-zA-Z0-9_]/g, '_').replace(/^[^a-zA-Z]+/, 'col_').slice(0, 24) || 'field';
      const type: ServerSqlColumn['type'] =
        c.type === 'number' || c.type === 'boolean' || c.type === 'url' ? c.type : 'text';
      const label = String(c.label ?? key).trim().slice(0, 24) || key;
      return { key, label, type };
    });

  if (columns.length === 0) {
    res.status(400).json({ error: 'Define at least one valid column.' });
    return;
  }

  const nowMs = Date.now();
  const table: ServerSqlTable = {
    id: `srv_tbl_${nowMs.toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    name: cleanName,
    description,
    columns,
    visibility,
    ownerUid: session.sub,
    ownerName: session.username,
    rowCount: 0,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };

  dbStore = {
    ...dbStore,
    sqlTables: [table, ...dbStore.sqlTables],
    sqlRows: { ...dbStore.sqlRows, [table.id]: [] },
  };
  persistDbStore(dbStore);
  res.status(201).json({ table });
});

app.delete('/api/db/sql-tables/:tableId', (req: Request, res: Response) => {
  const session = requireSession(req, res);
  if (!session) return;
  const tableId = String(req.params.tableId ?? '').slice(0, 128);
  const table = dbStore.sqlTables.find((t: ServerSqlTable) => t.id === tableId);
  if (!table) {
    res.status(404).json({ error: 'SQL table not found.' });
    return;
  }
  if (!canWriteServerTable(table, session)) {
    res.status(403).json({ error: 'You do not have permission to delete this SQL table.' });
    return;
  }
  const nextRows = { ...dbStore.sqlRows };
  delete nextRows[tableId];
  dbStore = {
    ...dbStore,
    sqlTables: dbStore.sqlTables.filter((t: ServerSqlTable) => t.id !== tableId),
    sqlRows: nextRows,
  };
  persistDbStore(dbStore);
  res.json({ ok: true });
});

app.get('/api/db/sql-tables/:tableId/rows', (req: Request, res: Response) => {
  const session = getOptionalSession(req);
  const tableId = String(req.params.tableId ?? '').slice(0, 128);
  const table = dbStore.sqlTables.find((t: ServerSqlTable) => t.id === tableId);
  if (!table || !canReadServerRecord(table.visibility, table.ownerUid, session)) {
    res.status(404).json({ error: 'SQL table not found or inaccessible.' });
    return;
  }
  const rows = (dbStore.sqlRows[tableId] ?? []).slice().sort((a: ServerSqlRow, b: ServerSqlRow) => b.createdAtMs - a.createdAtMs);
  res.json({ rows });
});

app.post('/api/db/sql-tables/:tableId/rows', (req: Request, res: Response) => {
  const session = requireSession(req, res);
  if (!session) return;
  const tableId = String(req.params.tableId ?? '').slice(0, 128);
  const table = dbStore.sqlTables.find((t: ServerSqlTable) => t.id === tableId);
  if (!table) {
    res.status(404).json({ error: 'SQL table not found.' });
    return;
  }
  if (!canWriteServerTable(table, session)) {
    res.status(403).json({ error: 'You do not have permission to insert rows into this SQL table.' });
    return;
  }

  const rawBatch = Array.isArray(req.body?.rows) ? req.body.rows.slice(0, 50) : [];
  const nowMs = Date.now();
  const createdRows: ServerSqlRow[] = rawBatch
    .filter((r: unknown): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    .map((rawCells: Record<string, unknown>): ServerSqlRow => {
      const cells: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(rawCells).slice(0, 15)) {
        const safeKey = k.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 40);
        if (!safeKey) continue;
        if (typeof v === 'number' && Number.isFinite(v)) cells[safeKey] = v;
        else if (typeof v === 'boolean') cells[safeKey] = v;
        else cells[safeKey] = String(v ?? '').slice(0, 1200);
      }
      return {
        id: `srv_row_${nowMs.toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
        cells,
        authorUid: session.sub,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      };
    });

  const existingRows = dbStore.sqlRows[tableId] ?? [];
  const nextRows = [...createdRows, ...existingRows].slice(0, 500);
  dbStore = {
    ...dbStore,
    sqlRows: { ...dbStore.sqlRows, [tableId]: nextRows },
    sqlTables: dbStore.sqlTables.map((t: ServerSqlTable) =>
      t.id === tableId ? { ...t, rowCount: nextRows.length, updatedAtMs: nowMs } : t
    ),
  };
  persistDbStore(dbStore);
  res.status(201).json({ rows: createdRows });
});

app.delete('/api/db/sql-tables/:tableId/rows/:rowId', (req: Request, res: Response) => {
  const session = requireSession(req, res);
  if (!session) return;
  const tableId = String(req.params.tableId ?? '').slice(0, 128);
  const rowId = String(req.params.rowId ?? '').slice(0, 128);
  const table = dbStore.sqlTables.find((t: ServerSqlTable) => t.id === tableId);
  if (!table) {
    res.status(404).json({ error: 'SQL table not found.' });
    return;
  }
  if (!canWriteServerTable(table, session)) {
    res.status(403).json({ error: 'You do not have permission to delete rows from this SQL table.' });
    return;
  }
  const existingRows = dbStore.sqlRows[tableId] ?? [];
  const nextRows = existingRows.filter((r: ServerSqlRow) => r.id !== rowId);
  dbStore = {
    ...dbStore,
    sqlRows: { ...dbStore.sqlRows, [tableId]: nextRows },
    sqlTables: dbStore.sqlTables.map((t: ServerSqlTable) =>
      t.id === tableId ? { ...t, rowCount: nextRows.length, updatedAtMs: Date.now() } : t
    ),
  };
  persistDbStore(dbStore);
  res.json({ ok: true });
});

app.get('/api/db/reports', (req: Request, res: Response) => {
  const session = getOptionalSession(req);
  const reports = dbStore.reports
    .filter((r: ServerResearchReport) => canReadServerRecord(r.visibility, r.ownerUid, session))
    .sort((a: ServerResearchReport, b: ServerResearchReport) => b.createdAtMs - a.createdAtMs);
  res.json({ reports });
});

app.post('/api/db/reports', (req: Request, res: Response) => {
  const session = requireSession(req, res);
  if (!session) return;

  const mode = req.body?.mode === 'smart' || req.body?.mode === 'deep' ? req.body.mode : 'google';
  const queryText = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 400) : '';
  const summary = typeof req.body?.summary === 'string' ? req.body.summary.trim().slice(0, 20000) : '';
  if (!queryText) {
    res.status(400).json({ error: 'Report query is required.' });
    return;
  }
  const visRaw = req.body?.visibility;
  const visibility: 'public' | 'team' | 'private' =
    visRaw === 'team' && (session.role === 'owner' || session.role === 'member')
      ? 'team'
      : visRaw === 'private'
      ? 'private'
      : 'public';

  const rawSources = Array.isArray(req.body?.sources) ? req.body.sources.slice(0, 12) : [];
  const sources = rawSources
    .filter((s: unknown): s is { title?: unknown; url?: unknown } => Boolean(s && typeof s === 'object'))
    .map((s: { title?: unknown; url?: unknown }) => ({
      title: String(s.title ?? s.url ?? '').slice(0, 200),
      url: sanitizeSafeHttpUrl(s.url),
    }))
    .filter((s: { title: string; url: string }) => Boolean(s.url));

  const report: ServerResearchReport = {
    id: `srv_rep_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    mode,
    query: queryText,
    summary,
    sources,
    visibility,
    ownerUid: session.sub,
    ownerName: session.username,
    createdAtMs: Date.now(),
  };

  dbStore = {
    ...dbStore,
    reports: [report, ...dbStore.reports].slice(0, 100),
  };
  persistDbStore(dbStore);
  res.status(201).json({ report });
});

app.delete('/api/db/reports/:reportId', (req: Request, res: Response) => {
  const session = requireSession(req, res);
  if (!session) return;
  const reportId = String(req.params.reportId ?? '').slice(0, 128);
  const existing = dbStore.reports.find((r: ServerResearchReport) => r.id === reportId);
  if (!existing) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }
  if (existing.ownerUid !== session.sub && session.role !== 'owner') {
    res.status(403).json({ error: 'You do not have permission to delete this report.' });
    return;
  }
  dbStore = {
    ...dbStore,
    reports: dbStore.reports.filter((r: ServerResearchReport) => r.id !== reportId),
  };
  persistDbStore(dbStore);
  res.json({ ok: true });
});

// ---------- SERVER-BACKED PROJECTS, TEAM, RELEASES, SETTINGS & AUDIT APIs ----------
function buildProjectPayload(
  body: Record<string, unknown>,
  id: string,
  session: AuthSessionPayload,
  existingCreatedAtMs?: number
): ServerProjectItem {
  const codeFiles = sanitizeCodeFiles(body.codeFiles);
  const rawSnippet = typeof body.codeSnippet === 'string' ? body.codeSnippet.slice(0, 20000) : '';
  const rawLang = typeof body.codeLanguage === 'string' ? body.codeLanguage.trim().slice(0, 40) : 'typescript';
  const primaryCode = codeFiles[0]?.code ?? rawSnippet;
  const primaryLang = codeFiles[0]?.language ?? (rawLang || 'typescript');
  const rawCategory = String(body.category ?? 'Hardware');
  const rawStatus = String(body.status ?? 'Prototype');
  const now = Date.now();

  return {
    id,
    name: String(body.name ?? '').trim().slice(0, 120) || 'Untitled Project',
    summary: String(body.summary ?? '').trim().slice(0, 320),
    description: String(body.description ?? '').trim().slice(0, 12000),
    category: (VALID_PROJECT_CATEGORIES.has(rawCategory) ? rawCategory : 'Hardware') as ServerProjectItem['category'],
    status: (VALID_PROJECT_STATUSES.has(rawStatus) ? rawStatus : 'Prototype') as ServerProjectItem['status'],
    technologies: sanitizeStringList(body.technologies, 12, 40),
    coverImage: sanitizeSafeImageSource(body.coverImage),
    githubUrl: sanitizeSafeHttpUrl(body.githubUrl),
    demoUrl: sanitizeSafeHttpUrl(body.demoUrl),
    docsUrl: sanitizeSafeHttpUrl(body.docsUrl),
    codeSnippet: primaryCode.slice(0, 20000),
    codeLanguage: primaryLang.slice(0, 40),
    codeFiles,
    published: body.published !== false,
    authorUid: session.sub,
    createdAtMs: existingCreatedAtMs ?? now,
    updatedAtMs: now,
  };
}

app.get('/api/projects', (req: Request, res: Response) => {
  const session = getOptionalSession(req);
  const isStaff = session?.role === 'owner' || session?.role === 'member';
  const includeDrafts = req.query.includeDrafts === 'true' && isStaff;
  const projects = dbStore.projects
    .filter((p: ServerProjectItem) => includeDrafts || p.published)
    .sort((a: ServerProjectItem, b: ServerProjectItem) => b.updatedAtMs - a.updatedAtMs);
  res.json({ projects });
});

app.post('/api/projects', (req: Request, res: Response) => {
  const session = requireStaffSession(req, res);
  if (!session) return;

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const name = String(body.name ?? '').trim();
  if (!name) {
    res.status(400).json({ error: 'Project name is required.' });
    return;
  }

  const id = sanitizeEntityId(body.id, 'proj');
  const existing = dbStore.projects.find((p: ServerProjectItem) => p.id === id);
  const record = buildProjectPayload(body, id, session, existing?.createdAtMs);

  if (existing) {
    dbStore = {
      ...dbStore,
      projects: dbStore.projects.map((p: ServerProjectItem) => (p.id === id ? record : p)),
    };
    appendServerAudit(session, 'Updated project', record.name);
  } else {
    dbStore = {
      ...dbStore,
      projects: [record, ...dbStore.projects].slice(0, 120),
    };
    appendServerAudit(session, 'Created project', record.name);
  }
  persistDbStore(dbStore);
  res.status(existing ? 200 : 201).json({ project: record });
});

app.put('/api/projects/:id', (req: Request, res: Response) => {
  const session = requireStaffSession(req, res);
  if (!session) return;

  const id = sanitizeEntityId(req.params.id, 'proj');
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const name = String(body.name ?? '').trim();
  if (!name) {
    res.status(400).json({ error: 'Project name is required.' });
    return;
  }

  const existing = dbStore.projects.find((p: ServerProjectItem) => p.id === id);
  const record = buildProjectPayload(body, id, session, existing?.createdAtMs);

  if (existing) {
    dbStore = {
      ...dbStore,
      projects: dbStore.projects.map((p: ServerProjectItem) => (p.id === id ? record : p)),
    };
    appendServerAudit(session, 'Updated project', record.name);
  } else {
    dbStore = {
      ...dbStore,
      projects: [record, ...dbStore.projects].slice(0, 120),
    };
    appendServerAudit(session, 'Created project', record.name);
  }
  persistDbStore(dbStore);
  res.json({ project: record });
});

app.delete('/api/projects/:id', (req: Request, res: Response) => {
  const session = requireStaffSession(req, res);
  if (!session) return;

  const id = sanitizeEntityId(req.params.id, 'proj');
  const existing = dbStore.projects.find((p: ServerProjectItem) => p.id === id);
  if (!existing) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  dbStore = {
    ...dbStore,
    projects: dbStore.projects.filter((p: ServerProjectItem) => p.id !== id),
  };
  appendServerAudit(session, 'Deleted project', existing.name);
  persistDbStore(dbStore);
  res.json({ ok: true });
});

function buildTeamMemberPayload(
  body: Record<string, unknown>,
  id: string,
  session: AuthSessionPayload,
  existing?: ServerTeamMember
): ServerTeamMember {
  const now = Date.now();
  const requestedRole: 'owner' | 'member' = body.role === 'owner' ? 'owner' : 'member';
  const role: 'owner' | 'member' =
    session.role === 'owner'
      ? requestedRole
      : existing?.role === 'owner'
      ? 'owner'
      : 'member';

  return {
    id,
    name: String(body.name ?? '').trim().slice(0, 100) || 'Team Member',
    username: String(body.username ?? '').trim().slice(0, 60),
    title: String(body.title ?? '').trim().slice(0, 100),
    bio: String(body.bio ?? '').trim().slice(0, 1200),
    skills: sanitizeStringList(body.skills, 12, 40),
    githubUrl: sanitizeSafeHttpUrl(body.githubUrl),
    gitUrl: sanitizeSafeHttpUrl(body.gitUrl),
    websiteUrl: sanitizeSafeHttpUrl(body.websiteUrl),
    contactEmail: String(body.contactEmail ?? '').trim().slice(0, 160),
    avatarUrl: sanitizeSafeImageSource(body.avatarUrl),
    role,
    linkedEmail: String(body.linkedEmail ?? '').trim().toLowerCase().slice(0, 160),
    visible: body.visible !== false,
    order: typeof body.order === 'number' && Number.isFinite(body.order) ? Math.max(-1000, Math.min(10000, body.order)) : (existing?.order ?? dbStore.teamMembers.length),
    createdAtMs: existing?.createdAtMs ?? now,
    updatedAtMs: now,
  };
}

app.get('/api/team', (req: Request, res: Response) => {
  const session = getOptionalSession(req);
  const isStaff = session?.role === 'owner' || session?.role === 'member';
  const includeHidden = req.query.includeHidden === 'true' && isStaff;
  const members = dbStore.teamMembers
    .filter((m: ServerTeamMember) => includeHidden || m.visible)
    .sort((a: ServerTeamMember, b: ServerTeamMember) => a.order - b.order);
  res.json({ members });
});

app.post('/api/team', (req: Request, res: Response) => {
  const session = requireStaffSession(req, res);
  if (!session) return;

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  if (!String(body.name ?? '').trim()) {
    res.status(400).json({ error: 'Team member name is required.' });
    return;
  }

  const id = sanitizeEntityId(body.id, 'mem');
  const existing = dbStore.teamMembers.find((m: ServerTeamMember) => m.id === id);
  if (session.role !== 'owner') {
    if (!existing) {
      res.status(403).json({ error: 'Only Owners can add new team profiles.' });
      return;
    }
    if (existing.role === 'owner' || existing.linkedEmail.trim().toLowerCase() !== session.email.trim().toLowerCase()) {
      res.status(403).json({ error: 'You can only update your own linked team profile.' });
      return;
    }
  }
  const record = buildTeamMemberPayload(body, id, session, existing);

  if (existing) {
    dbStore = {
      ...dbStore,
      teamMembers: dbStore.teamMembers.map((m: ServerTeamMember) => (m.id === id ? record : m)),
    };
    appendServerAudit(session, 'Updated team member', record.name);
  } else {
    dbStore = {
      ...dbStore,
      teamMembers: [...dbStore.teamMembers, record].slice(0, 60),
    };
    appendServerAudit(session, 'Saved team member', record.name);
  }
  persistDbStore(dbStore);
  res.status(existing ? 200 : 201).json({ member: record });
});

app.put('/api/team/:id', (req: Request, res: Response) => {
  const session = requireStaffSession(req, res);
  if (!session) return;

  const id = sanitizeEntityId(req.params.id, 'mem');
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  if (!String(body.name ?? '').trim()) {
    res.status(400).json({ error: 'Team member name is required.' });
    return;
  }

  const existing = dbStore.teamMembers.find((m: ServerTeamMember) => m.id === id);
  if (session.role !== 'owner') {
    if (
      existing &&
      (existing.role === 'owner' ||
        existing.linkedEmail.trim().toLowerCase() !== session.email.trim().toLowerCase())
    ) {
      res.status(403).json({ error: 'You can only update your own linked team profile.' });
      return;
    }
    if (!existing && String(body.linkedEmail ?? '').trim().toLowerCase() !== session.email.trim().toLowerCase()) {
      res.status(403).json({ error: 'Only Owners can create profiles for other members.' });
      return;
    }
  }
  const ownerCount = dbStore.teamMembers.filter((m: ServerTeamMember) => m.role === 'owner').length;
  if (existing?.role === 'owner' && body.role !== 'owner' && ownerCount <= 1) {
    res.status(400).json({ error: 'At least one Owner account must remain active.' });
    return;
  }

  const record = buildTeamMemberPayload(body, id, session, existing);
  if (existing) {
    dbStore = {
      ...dbStore,
      teamMembers: dbStore.teamMembers.map((m: ServerTeamMember) => (m.id === id ? record : m)),
    };
    appendServerAudit(session, 'Updated team member', record.name);
  } else {
    dbStore = {
      ...dbStore,
      teamMembers: [...dbStore.teamMembers, record].slice(0, 60),
    };
    appendServerAudit(session, 'Saved team member', record.name);
  }
  persistDbStore(dbStore);
  res.json({ member: record });
});

app.delete('/api/team/:id', (req: Request, res: Response) => {
  const session = requireStaffSession(req, res);
  if (!session) return;

  if (session.role !== 'owner') {
    res.status(403).json({ error: 'Only Owners can remove team profiles.' });
    return;
  }

  const id = sanitizeEntityId(req.params.id, 'mem');
  const existing = dbStore.teamMembers.find((m: ServerTeamMember) => m.id === id);
  if (!existing) {
    res.status(404).json({ error: 'Team member not found.' });
    return;
  }
  if (existing.role === 'owner') {
    res.status(403).json({ error: 'Owner profiles cannot be deleted.' });
    return;
  }
  dbStore = {
    ...dbStore,
    teamMembers: dbStore.teamMembers.filter((m: ServerTeamMember) => m.id !== id),
  };
  appendServerAudit(session, 'Removed team member', existing.name);
  persistDbStore(dbStore);
  res.json({ ok: true });
});

function buildReleasePayload(
  body: Record<string, unknown>,
  id: string,
  session: AuthSessionPayload,
  existingCreatedAtMs?: number
): ServerReleaseEntry {
  const rawCat = String(body.category ?? 'Release');
  const now = Date.now();
  return {
    id,
    version: String(body.version ?? 'v1.0.0').trim().slice(0, 40) || 'v1.0.0',
    title: String(body.title ?? '').trim().slice(0, 140) || 'Engineering Update',
    summary: String(body.summary ?? '').trim().slice(0, 2000) || 'Updated release notes.',
    category: (VALID_RELEASE_CATEGORIES.has(rawCat) ? rawCat : 'Release') as ServerReleaseEntry['category'],
    projectId: String(body.projectId ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128),
    projectName: String(body.projectName ?? '').trim().slice(0, 120),
    published: body.published !== false,
    authorUid: session.sub,
    authorName: (session.username || session.email || 'NOVA Team').slice(0, 100),
    createdAtMs: existingCreatedAtMs ?? now,
    updatedAtMs: now,
  };
}

app.get('/api/releases', (req: Request, res: Response) => {
  const session = getOptionalSession(req);
  const isStaff = session?.role === 'owner' || session?.role === 'member';
  const includeDrafts = req.query.includeDrafts === 'true' && isStaff;
  const releases = dbStore.releases
    .filter((r: ServerReleaseEntry) => includeDrafts || r.published)
    .sort((a: ServerReleaseEntry, b: ServerReleaseEntry) => b.createdAtMs - a.createdAtMs);
  res.json({ releases });
});

app.post('/api/releases', (req: Request, res: Response) => {
  const session = requireStaffSession(req, res);
  if (!session) return;

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  if (!String(body.title ?? '').trim()) {
    res.status(400).json({ error: 'Release headline is required.' });
    return;
  }

  const id = sanitizeEntityId(body.id, 'rel');
  const existing = dbStore.releases.find((r: ServerReleaseEntry) => r.id === id);
  const record = buildReleasePayload(body, id, session, existing?.createdAtMs);

  if (existing) {
    dbStore = {
      ...dbStore,
      releases: dbStore.releases.map((r: ServerReleaseEntry) => (r.id === id ? record : r)),
    };
    appendServerAudit(session, `Updated release ${record.version}`, record.title);
  } else {
    dbStore = {
      ...dbStore,
      releases: [record, ...dbStore.releases].slice(0, 120),
    };
    appendServerAudit(session, `Published release ${record.version}`, record.title);
  }
  persistDbStore(dbStore);
  res.status(existing ? 200 : 201).json({ release: record });
});

app.put('/api/releases/:id', (req: Request, res: Response) => {
  const session = requireStaffSession(req, res);
  if (!session) return;

  const id = sanitizeEntityId(req.params.id, 'rel');
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  if (!String(body.title ?? '').trim()) {
    res.status(400).json({ error: 'Release headline is required.' });
    return;
  }

  const existing = dbStore.releases.find((r: ServerReleaseEntry) => r.id === id);
  const record = buildReleasePayload(body, id, session, existing?.createdAtMs);

  if (existing) {
    dbStore = {
      ...dbStore,
      releases: dbStore.releases.map((r: ServerReleaseEntry) => (r.id === id ? record : r)),
    };
    appendServerAudit(session, `Updated release ${record.version}`, record.title);
  } else {
    dbStore = {
      ...dbStore,
      releases: [record, ...dbStore.releases].slice(0, 120),
    };
    appendServerAudit(session, `Published release ${record.version}`, record.title);
  }
  persistDbStore(dbStore);
  res.json({ release: record });
});

app.delete('/api/releases/:id', (req: Request, res: Response) => {
  const session = requireStaffSession(req, res);
  if (!session) return;

  const id = sanitizeEntityId(req.params.id, 'rel');
  const existing = dbStore.releases.find((r: ServerReleaseEntry) => r.id === id);
  if (!existing) {
    res.status(404).json({ error: 'Release note not found.' });
    return;
  }
  dbStore = {
    ...dbStore,
    releases: dbStore.releases.filter((r: ServerReleaseEntry) => r.id !== id),
  };
  appendServerAudit(session, 'Deleted release', existing.title);
  persistDbStore(dbStore);
  res.json({ ok: true });
});

app.get('/api/settings', (_req: Request, res: Response) => {
  res.json({ settings: dbStore.siteSettings });
});

app.put('/api/settings', (req: Request, res: Response) => {
  const session = requireStaffSession(req, res);
  if (!session) return;

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const existingAccent = dbStore.siteSettings?.accentPreset ?? 'teal';
  const requestedAccent = typeof body.accentPreset === 'string' ? body.accentPreset : '';
  const nextAccent =
    session.role === 'owner' && VALID_ACCENT_PRESETS.has(requestedAccent)
      ? (requestedAccent as ServerSiteSettings['accentPreset'])
      : existingAccent;

  const record: ServerSiteSettings = {
    siteName: String(body.siteName ?? '').trim().slice(0, 60) || 'NOVA',
    tagline: String(body.tagline ?? '').trim().slice(0, 240),
    githubUrl: sanitizeSafeHttpUrl(body.githubUrl),
    contactEmail: String(body.contactEmail ?? '').trim().slice(0, 160),
    accentPreset: nextAccent,
    updatedByUid: session.sub,
    updatedAtMs: Date.now(),
  };

  dbStore = { ...dbStore, siteSettings: record };
  appendServerAudit(session, 'Updated site settings', record.siteName);
  persistDbStore(dbStore);
  res.json({ settings: record });
});

app.get('/api/audit', (req: Request, res: Response) => {
  const session = requireStaffSession(req, res);
  if (!session) return;
  res.json({ entries: dbStore.auditLog.slice(0, 60) });
});

// ---------- GEMINI SMART SEARCH (gemini-embedding-2 + COSINE SIMILARITY), GOOGLE SEARCH GROUNDING & DEEP SEARCH ----------
const ALLOWED_EMBED_MEDIA_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
  'audio/mp4',
  'audio/aac',
]);

const embeddingCache = new Map<string, number[]>();

function cacheEmbedding(key: string, vec: number[]): void {
  if (embeddingCache.size >= 400) {
    const oldestKey = embeddingCache.keys().next().value;
    if (typeof oldestKey === 'string') embeddingCache.delete(oldestKey);
  }
  embeddingCache.set(key, vec);
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

function extractMatchedTokens(query: string, itemText: string, tags: string[]): string[] {
  const queryTokens = query
    .toLowerCase()
    .split(/[^a-z0-9_+#.-]+/)
    .filter((t) => t.length >= 2);
  const hay = itemText.toLowerCase();
  const hits: string[] = [];
  for (const tok of queryTokens) {
    if (hay.includes(tok) && !hits.includes(tok)) {
      hits.push(tok);
    }
  }
  for (const tag of tags) {
    if (hits.length >= 5) break;
    if (!hits.includes(tag) && (queryTokens.length === 0 || queryTokens.some((q) => tag.toLowerCase().includes(q)))) {
      hits.push(tag);
    }
  }
  return hits.slice(0, 5);
}

app.post('/api/search/smart-match', async (req: Request, res: Response) => {
  const query = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 600) : '';
  const rawMedia = req.body?.media as { data?: unknown; mimeType?: unknown; name?: unknown } | undefined;
  const rawItems = Array.isArray(req.body?.items) ? req.body.items.slice(0, 80) : [];

  let validatedMedia: { data: string; mimeType: string; name: string } | null = null;
  if (rawMedia && typeof rawMedia === 'object') {
    const mimeType = typeof rawMedia.mimeType === 'string' ? rawMedia.mimeType.trim().toLowerCase() : '';
    const data = typeof rawMedia.data === 'string' ? rawMedia.data.trim() : '';
    const name = typeof rawMedia.name === 'string' ? rawMedia.name.trim().slice(0, 120) : 'attachment';
    if (data) {
      if (!ALLOWED_EMBED_MEDIA_MIME.has(mimeType)) {
        res.status(400).json({ error: 'Unsupported media format. Upload a PNG, JPEG, WebP image or MP3, WAV, OGG, WebM audio file.' });
        return;
      }
      if (data.length > 6_000_000) {
        res.status(400).json({ error: 'Attachment is too large. Please keep images/audio under 4 MB.' });
        return;
      }
      validatedMedia = { data, mimeType, name };
    }
  }

  if (!query && !validatedMedia) {
    res.status(400).json({ error: 'Enter a search query or attach an image/audio file to run Smart Search & Match.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured in Settings > Secrets on the server.',
    });
    return;
  }

  interface SmartCatalogItem {
    id: string;
    kind: string;
    title: string;
    subtitle: string;
    tags: string[];
    body: string;
  }

  interface SmartCatalogEntry {
    item: SmartCatalogItem;
    textRep: string;
    cacheKey: string;
  }

  interface SmartRankedHit {
    id: string;
    kind: string;
    title: string;
    score: number;
    reason: string;
    matchedKeywords: string[];
  }

  const catalog: SmartCatalogItem[] = rawItems
    .filter((item: unknown): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item: Record<string, unknown>): SmartCatalogItem => ({
      id: String(item.id ?? '').slice(0, 100),
      kind: String(item.kind ?? 'record').slice(0, 40),
      title: String(item.title ?? '').slice(0, 160),
      subtitle: String(item.subtitle ?? '').slice(0, 240),
      tags: Array.isArray(item.tags) ? item.tags.map((t: unknown) => String(t).slice(0, 40)).slice(0, 10) : [],
      body: String(item.body ?? '').slice(0, 360),
    }))
    .filter((item: SmartCatalogItem) => Boolean(item.id && item.title));

  if (catalog.length === 0) {
    res.json({
      intentSummary: 'No searchable catalog items were available yet.',
      suggestedSqlHint: 'SELECT name, category, status, technologies FROM projects LIMIT 10',
      matches: [],
    });
    return;
  }

  try {
    // 1) Compute multimodal query embedding via gemini-embedding-2
    const queryParts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [];
    if (query) {
      queryParts.push({ text: query });
    }
    if (validatedMedia) {
      queryParts.push({
        inlineData: {
          data: validatedMedia.data,
          mimeType: validatedMedia.mimeType,
        },
      });
    }

    const queryEmbedRes = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: [{ role: 'user', parts: queryParts }],
    });

    const queryVector = queryEmbedRes.embeddings?.[0]?.values;
    if (!Array.isArray(queryVector) || queryVector.length === 0) {
      throw new Error('gemini-embedding-2 did not return a query embedding vector.');
    }

    // 2) Compute or retrieve cached embeddings for catalog records
    const itemEntries: SmartCatalogEntry[] = catalog.map((item: SmartCatalogItem) => {
      const textRep = `[${item.kind}] ${item.title}. ${item.subtitle}. Tags: ${item.tags.join(', ')}. ${item.body}`;
      const cacheKey = crypto.createHash('sha256').update(textRep).digest('hex');
      return { item, textRep, cacheKey };
    });

    const missing: SmartCatalogEntry[] = itemEntries.filter((entry: SmartCatalogEntry) => !embeddingCache.has(entry.cacheKey));
    for (let i = 0; i < missing.length; i += 25) {
      const chunk = missing.slice(i, i + 25);
      const batchRes = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: chunk.map((c: SmartCatalogEntry) => ({ role: 'user', parts: [{ text: c.textRep }] })),
      });
      const embeddings = batchRes.embeddings ?? [];
      chunk.forEach((entry: SmartCatalogEntry, idx: number) => {
        const vec = embeddings[idx]?.values;
        if (Array.isArray(vec) && vec.length > 0) {
          cacheEmbedding(entry.cacheKey, vec);
        }
      });
    }

    // 3) Rank catalog by cosine similarity
    const modalityLabel = validatedMedia
      ? validatedMedia.mimeType.startsWith('audio/')
        ? `audio (${validatedMedia.name})`
        : `image (${validatedMedia.name})`
      : 'text';

    const ranked: SmartRankedHit[] = itemEntries
      .map(({ item, textRep, cacheKey }: SmartCatalogEntry): SmartRankedHit => {
        const vec = embeddingCache.get(cacheKey);
        const sim = vec ? cosineSimilarity(queryVector, vec) : 0;
        const score = Math.max(0, Math.min(100, Math.round(sim * 100)));
        const matchedKeywords = extractMatchedTokens(query, textRep, item.tags);
        const reasonParts = [`Cosine similarity ${score}% via gemini-embedding-2 (${modalityLabel})`];
        if (item.subtitle) reasonParts.push(item.subtitle);
        return {
          id: item.id,
          kind: item.kind,
          title: item.title,
          score,
          reason: reasonParts.join(' · '),
          matchedKeywords,
        };
      })
      .sort((a: SmartRankedHit, b: SmartRankedHit) => b.score - a.score)
      .slice(0, 12);

    const topKind = ranked[0]?.kind ?? 'project';
    const suggestedSqlHint =
      topKind === 'team'
        ? 'SELECT name, username, title, role, githubUrl FROM team_members LIMIT 12'
        : topKind === 'release'
        ? 'SELECT version, title, category, date, authorName FROM releases LIMIT 12'
        : topKind === 'sql_table'
        ? 'SELECT id, mode, query, visibility, ownerName FROM research_reports LIMIT 12'
        : 'SELECT name, category, status, technologies FROM projects ORDER BY name ASC LIMIT 12';

    const intentSummary = validatedMedia
      ? query
        ? `Ranked ${catalog.length} records by gemini-embedding-2 cosine similarity for "${query}" + ${modalityLabel}.`
        : `Ranked ${catalog.length} records by gemini-embedding-2 cosine similarity for ${modalityLabel}.`
      : `Ranked ${catalog.length} records by gemini-embedding-2 cosine similarity for "${query}".`;

    res.json({
      intentSummary,
      suggestedSqlHint,
      matches: ranked,
    });
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/search/google', async (req: Request, res: Response) => {
  const query = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 400) : '';
  if (!query) {
    res.status(400).json({ error: 'Enter a query to search Google Search data.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured in Settings > Secrets on the server.',
    });
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      tools: [{ type: 'google_search' }],
      system_instruction:
        'You are NOVA Google Search Data assistant. Use Google Search grounding to answer with up-to-date facts, concrete figures, and concise engineering bullet points. Cite sources naturally.',
      input: query,
    });

    const answer = interaction.output_text?.trim() || '';
    const sources = extractUrlCitations(interaction.steps);
    const searchQueries: string[] = [];
    for (const step of interaction.steps ?? []) {
      if (step && typeof step === 'object' && (step as { type?: string }).type === 'google_search_call') {
        const args = (step as { arguments?: { queries?: unknown[] } }).arguments;
        if (Array.isArray(args?.queries)) {
          for (const q of args.queries) {
            if (typeof q === 'string' && q.trim()) searchQueries.push(q.trim());
          }
        }
      }
    }

    res.json({
      answer,
      sources,
      searchQueries: Array.from(new Set(searchQueries)).slice(0, 6),
    });
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/search/deep', async (req: Request, res: Response) => {
  const query = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 400) : '';
  const rawUrls = Array.isArray(req.body?.focusUrls) ? req.body.focusUrls : [];
  const focusUrls = rawUrls
    .filter((u: unknown): u is string => typeof u === 'string' && /^https?:\/\/[^\s<>"]+$/i.test(u.trim()))
    .map((u: string) => u.trim())
    .slice(0, 5);

  if (!query) {
    res.status(400).json({ error: 'Enter a research topic to run Deep Search.' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured in Settings > Secrets on the server.',
    });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const sendEvent = (eventName: string, payload: unknown) => {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const tools =
      focusUrls.length > 0
        ? [{ type: 'google_search' as const }, { type: 'url_context' as const }]
        : [{ type: 'google_search' as const }];

    const urlPromptSuffix =
      focusUrls.length > 0 ? `\n\nInclude insights from these URLs if relevant:\n${focusUrls.join('\n')}` : '';

    const stream = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      stream: true,
      tools,
      generation_config: { thinking_level: 'high' },
      system_instruction:
        'You are NOVA Deep Search, a thorough engineering and market research analyst. Use Google Search to cross-verify multiple sources and produce a structured report with: 1) Executive Summary, 2) Key Technical & Market Findings, 3) Comparative Benchmarks / Specs, and 4) Recommended Next Actions.',
      input: `${query}${urlPromptSuffix}`,
    });

    let fullText = '';
    let completedSteps: unknown = [];

    for await (const event of stream) {
      if (event.event_type === 'step.delta') {
        if (event.delta?.type === 'text' && event.delta.text) {
          fullText += event.delta.text;
          sendEvent('delta', { text: event.delta.text });
        } else if (event.delta?.type === 'thought_summary') {
          const content = (event.delta as { content?: { type?: string; text?: string } }).content;
          if (content?.type === 'text' && content.text) {
            sendEvent('thought', { text: content.text });
          }
        }
      } else if (event.event_type === 'interaction.completed') {
        const completed = event.interaction as { output_text?: string; steps?: unknown } | undefined;
        if (completed?.steps) {
          completedSteps = completed.steps;
        }
        if (!fullText && completed?.output_text) {
          fullText = completed.output_text;
          sendEvent('delta', { text: fullText });
        }
      }
    }

    const sources = extractUrlCitations(completedSteps);

    // Extract SQL-ready structured rows from the completed Deep Search synthesis
    let extractedRows: Array<{ topic: string; metric: string; value: string; source_url: string }> = [];
    if (fullText.trim()) {
      try {
        const extract = await ai.interactions.create({
          model: 'gemini-helium',
          store: false,
          system_instruction:
            'Extract 3 to 6 concise, factual data rows from this research report so they can be stored in a SQL table.',
          input: JSON.stringify({ query, report: fullText.slice(0, 6000), sources }),
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                rows: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      topic: { type: 'string' },
                      metric: { type: 'string' },
                      value: { type: 'string' },
                      source_url: { type: 'string' },
                    },
                    required: ['topic', 'metric', 'value', 'source_url'],
                  },
                },
              },
              required: ['rows'],
            },
          },
        });
        const parsed = JSON.parse(extract.output_text?.trim() || '{}') as {
          rows?: Array<{ topic: string; metric: string; value: string; source_url: string }>;
        };
        extractedRows = Array.isArray(parsed.rows) ? parsed.rows.slice(0, 8) : [];
      } catch {
        // Non-fatal: report still completes even if structured row extraction skips
      }
    }

    sendEvent('complete', {
      answer: fullText,
      sources,
      extractedRows,
    });
    res.end();
  } catch (error) {
    const formatted = formatGeminiError(error);
    sendEvent('error', { error: formatted.message });
    res.end();
  }
});

app.all('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API route not found.' });
});

app.use((err: unknown, req: Request, res: Response, next: express.NextFunction) => {
  if (req.path.startsWith('/api/')) {
    const msg =
      err instanceof SyntaxError
        ? 'Invalid JSON request payload.'
        : 'Unexpected server error. Please try again.';
    res.status(err instanceof SyntaxError ? 400 : 500).json({ error: msg });
    return;
  }
  next(err);
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, watch: null },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NOVA server listening on http://localhost:${PORT}`);
  });
}

void startServer();
