import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  getOrCreatePersistentSecret,
  readVpsStore,
  writeVpsStore,
  type StoredClaimedAdmin,
} from './vpsStore.ts';

export interface AuthRequest extends IncomingMessage {
  body?: unknown;
}

export interface SessionPayload {
  sub: string;
  exp: number;
}

const DEFAULT_TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_BODY_BYTES = 16 * 1024;

// Per-process signing key fallback when running stateless/tests
const EPHEMERAL_SIGNING_KEY = crypto.randomBytes(32).toString('hex');

// In-memory claimed admin synchronized with persistent VPS store when enabled
let claimedAdmin: StoredClaimedAdmin | null = readVpsStore().claimedAdmin;

export function getSigningSecret(): string {
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv) return fromEnv;
  const envCreds = getEnvAdminCredentials();
  if (envCreds) {
    return crypto
      .createHmac('sha256', 'drivevault-env-session-key-v1')
      .update(`${envCreds.username}:${envCreds.password || envCreds.passwordHash}`)
      .digest('hex');
  }
  if (process.env.VERCEL !== '1' && !process.env.VERCEL_ENV && process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT) {
    return getOrCreatePersistentSecret();
  }
  return EPHEMERAL_SIGNING_KEY;
}

function parseDomainList(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].split(':')[0])
    .filter(Boolean);
}

export function extractRequestHostname(req?: IncomingMessage): string {
  if (!req) return '';
  const forwarded = req.headers['x-forwarded-host'];
  const rawHost =
    (typeof forwarded === 'string' ? forwarded.split(',')[0] : '') ||
    (typeof req.headers.host === 'string' ? req.headers.host : '');
  return rawHost.trim().toLowerCase().split(':')[0];
}

export function getAppModeFromEnv(): 'team' | 'student' {
  const mode = (process.env.APP_MODE || process.env.VITE_APP_MODE || '').trim().toLowerCase();
  return mode === 'student' ? 'student' : 'team';
}

export function getAppModeForRequest(req?: IncomingMessage): 'team' | 'student' {
  const hostname = extractRequestHostname(req);
  if (hostname) {
    const studentDomains = parseDomainList(process.env.STUDENT_DOMAINS);
    if (studentDomains.includes(hostname)) {
      return 'student';
    }
    const teamDomains = parseDomainList(process.env.TEAM_DOMAINS);
    if (teamDomains.includes(hostname)) {
      return 'team';
    }
  }
  return getAppModeFromEnv();
}

export function getEnvAdminCredentials(): {
  username: string;
  password: string;
  passwordHash: string;
} | null {
  const password = process.env.ADMIN_PASSWORD?.trim() || '';
  const passwordHash = process.env.ADMIN_PASSWORD_HASH?.trim() || '';
  const username = process.env.ADMIN_USERNAME?.trim() || '';

  if (!password && !passwordHash) {
    return null;
  }
  if (!username) {
    return null;
  }
  return { username, password, passwordHash };
}

export function hashPasswordScrypt(password: string, existingSaltHex?: string): {
  saltHex: string;
  hashHex: string;
} {
  const saltHex = existingSaltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, saltHex, 64);
  return {
    saltHex,
    hashHex: derived.toString('hex'),
  };
}

export function verifyPasswordScrypt(
  password: string,
  saltHex: string,
  expectedHashHex: string
): boolean {
  try {
    const derived = crypto.scryptSync(password, saltHex, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const aHash = crypto.createHash('sha256').update(a, 'utf8').digest();
  const bHash = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(aHash, bHash);
}

export function getAuthStatus(req?: IncomingMessage) {
  const envCreds = getEnvAdminCredentials();
  const isVercel = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
  const currentClaimed = claimedAdmin || readVpsStore().claimedAdmin;
  const needsEnvConfig = isVercel && !envCreds;
  const configured = Boolean(envCreds || (!isVercel && currentClaimed));
  const shortenerConfigured = Boolean(
    process.env.SHORTENER_BASE_URL?.trim() && process.env.SHORTENER_API_KEY?.trim()
  );
  const envStudentUrl = (
    process.env.STUDENT_APP_URL ||
    process.env.VITE_STUDENT_APP_URL ||
    ''
  ).trim();
  const studentDomains = parseDomainList(process.env.STUDENT_DOMAINS);
  const resolvedStudentUrl =
    envStudentUrl || (studentDomains[0] ? `https://${studentDomains[0]}` : '');

  return {
    appMode: getAppModeForRequest(req),
    configured,
    needsSetup: !configured && !needsEnvConfig,
    needsEnvConfig,
    shortenerConfigured,
    studentAppUrl: resolvedStudentUrl,
  };
}

export function claimFirstRunAdmin(
  usernameInput: string,
  passwordInput: string
): { ok: true; username: string } | { ok: false; status: number; error: string } {
  if (getEnvAdminCredentials()) {
    return {
      ok: false,
      status: 409,
      error: 'Team credentials are already configured via environment variables.',
    };
  }
  if (process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV)) {
    return {
      ok: false,
      status: 400,
      error:
        'Configure ADMIN_USERNAME and ADMIN_PASSWORD in Vercel Settings -> Environment Variables and redeploy.',
    };
  }
  if (claimedAdmin) {
    return {
      ok: false,
      status: 409,
      error: 'Team admin credentials have already been claimed. Please sign in.',
    };
  }

  const username = usernameInput.trim();
  const password = passwordInput;

  if (username.length < 3 || username.length > 64) {
    return {
      ok: false,
      status: 400,
      error: 'Team ID must be between 3 and 64 characters.',
    };
  }
  if (password.length < 6 || password.length > 128) {
    return {
      ok: false,
      status: 400,
      error: 'Password must be between 6 and 128 characters.',
    };
  }

  const { saltHex, hashHex } = hashPasswordScrypt(password);
  claimedAdmin = {
    username,
    saltHex,
    hashHex,
    claimedAt: Date.now(),
  };
  writeVpsStore((draft) => {
    draft.claimedAdmin = claimedAdmin;
  });

  return { ok: true, username };
}

export function verifyTeamCredentials(
  usernameInput: string,
  passwordInput: string
): { ok: true; username: string } | { ok: false; status: number; error: string } {
  const username = usernameInput.trim();
  const password = passwordInput;

  const envCreds = getEnvAdminCredentials();
  if (envCreds) {
    const userMatches = timingSafeStringEqual(username, envCreds.username);
    let passMatches = false;

    if (envCreds.passwordHash && envCreds.passwordHash.includes(':')) {
      const [saltHex, hashHex] = envCreds.passwordHash.split(':');
      passMatches = Boolean(saltHex && hashHex && verifyPasswordScrypt(password, saltHex, hashHex));
    } else if (envCreds.password) {
      passMatches = timingSafeStringEqual(password, envCreds.password);
    }

    if (userMatches && passMatches) {
      return { ok: true, username: envCreds.username };
    }
    return { ok: false, status: 401, error: 'Invalid Team ID or Password.' };
  }

  if (!claimedAdmin) {
    return {
      ok: false,
      status: 409,
      error: 'Team credentials have not been set up yet.',
    };
  }

  const userMatches = timingSafeStringEqual(username, claimedAdmin.username);
  const passMatches = verifyPasswordScrypt(
    password,
    claimedAdmin.saltHex,
    claimedAdmin.hashHex
  );

  if (userMatches && passMatches) {
    return { ok: true, username: claimedAdmin.username };
  }

  return { ok: false, status: 401, error: 'Invalid Team ID or Password.' };
}

export function resetClaimedAdminForTests(): void {
  claimedAdmin = null;
}

export function signSessionToken(
  username: string,
  ttlMs = DEFAULT_TOKEN_TTL_MS
): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + ttlMs;
  const payload: SessionPayload = { sub: username, exp: expiresAt };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');
  return {
    token: `${payloadB64}.${sig}`,
    expiresAt,
  };
}

export function verifySessionToken(authHeader: string | undefined): SessionPayload | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as Partial<SessionPayload>;
    if (
      !parsed ||
      typeof parsed.sub !== 'string' ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return { sub: parsed.sub, exp: parsed.exp };
  } catch {
    return null;
  }
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: AuthRequest): Promise<Record<string, unknown> | null> {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        settled = true;
        resolve(null);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw.trim()) {
          resolve({});
          return;
        }
        const parsed = JSON.parse(raw);
        resolve(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null);
      } catch {
        resolve(null);
      }
    });

    req.on('error', () => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    });
  });
}

export function requireTeamAuth(
  req: IncomingMessage,
  res: ServerResponse
): SessionPayload | null {
  const session = verifySessionToken(req.headers.authorization);
  if (!session) {
    sendJson(res, 401, {
      error: 'Team authentication required. Please sign in with your Team ID and Password.',
      requiresTeamAuth: true,
    });
    return null;
  }
  return session;
}

export async function handleAuthStatusEndpoint(
  req: AuthRequest,
  res: ServerResponse
): Promise<void> {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }
  sendJson(res, 200, getAuthStatus(req));
}

export async function handleAuthSetupEndpoint(
  req: AuthRequest,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }
  if (getAppModeForRequest(req) === 'student') {
    sendJson(res, 403, { error: 'Admin setup is disabled on student download portals.' });
    return;
  }

  const body = await readJsonBody(req);
  if (!body) {
    sendJson(res, 400, { error: 'Invalid JSON request body.' });
    return;
  }

  const username = typeof body.username === 'string' ? body.username : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const claimed = claimFirstRunAdmin(username, password);
  if (!claimed.ok) {
    sendJson(res, claimed.status, { error: claimed.error });
    return;
  }

  const { token, expiresAt } = signSessionToken(claimed.username);
  sendJson(res, 200, {
    token,
    username: claimed.username,
    expiresAt,
    studentAppUrl: getAuthStatus(req).studentAppUrl,
  });
}

export async function handleAuthLoginEndpoint(
  req: AuthRequest,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }
  if (getAppModeForRequest(req) === 'student') {
    sendJson(res, 403, { error: 'Team sign-in is disabled on student download portals.' });
    return;
  }

  const body = await readJsonBody(req);
  if (!body) {
    sendJson(res, 400, { error: 'Invalid JSON request body.' });
    return;
  }

  const username = typeof body.username === 'string' ? body.username : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const result = verifyTeamCredentials(username, password);
  if (!result.ok) {
    sendJson(res, result.status, { error: result.error });
    return;
  }

  const { token, expiresAt } = signSessionToken(result.username);
  sendJson(res, 200, {
    token,
    username: result.username,
    expiresAt,
    studentAppUrl: getAuthStatus().studentAppUrl,
  });
}

export async function handleAuthVerifyEndpoint(
  req: AuthRequest,
  res: ServerResponse
): Promise<void> {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }
  const session = requireTeamAuth(req, res);
  if (!session) return;
  sendJson(res, 200, {
    authenticated: true,
    username: session.sub,
    expiresAt: session.exp,
  });
}
