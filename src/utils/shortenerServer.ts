import type { ServerResponse } from 'node:http';
import { getServerLinkHistory } from './linkHistoryServer.ts';
import { requireTeamAuth, type AuthRequest } from './teamAuthServer.ts';
import { readVpsStore, writeVpsStore } from './vpsStore.ts';

const MAX_TARGET_URL_LENGTH = 16_000;
const MAX_BODY_BYTES = 24 * 1024;
const shortUrlMemo = new Map<string, { shortUrl: string; code: string }>(
  Object.entries(readVpsStore().shortUrlMemo)
);

function isDisallowedHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  // Block IPv4 private / loopback / link-local ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }

  return false;
}

export function validateExternalHttpUrl(
  rawUrl: string,
  maxLength = MAX_TARGET_URL_LENGTH
): { ok: true; url: URL } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'URL is required.' };
  }
  if (trimmed.length > maxLength) {
    return { ok: false, error: `URL exceeds ${maxLength} characters.` };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only http and https URLs are allowed.' };
  }

  if (isDisallowedHost(parsed.hostname)) {
    return { ok: false, error: 'Host is not permitted.' };
  }

  return { ok: true, url: parsed };
}

export function getShortenerConfigFromEnv(): {
  configured: boolean;
  baseUrl: string;
  apiKey: string;
} {
  const rawBase = process.env.SHORTENER_BASE_URL?.trim() || '';
  const apiKey = process.env.SHORTENER_API_KEY?.trim() || '';
  if (!rawBase || !apiKey) {
    return { configured: false, baseUrl: '', apiKey: '' };
  }
  const validated = validateExternalHttpUrl(rawBase, 512);
  if (!validated.ok) {
    return { configured: false, baseUrl: '', apiKey: '' };
  }
  const normalizedBase =
    validated.url.origin +
    (validated.url.pathname === '/' ? '' : validated.url.pathname.replace(/\/+$/, ''));
  return {
    configured: true,
    baseUrl: normalizedBase,
    apiKey,
  };
}

export async function createShortUrlWithService(
  options: {
    targetUrl: string;
    title?: string;
    baseUrl: string;
    apiKey: string;
  },
  fetchFn: typeof fetch = fetch
): Promise<{ shortUrl: string; code: string }> {
  const targetValidation = validateExternalHttpUrl(options.targetUrl);
  if (!targetValidation.ok) {
    throw new Error(targetValidation.error);
  }

  const baseValidation = validateExternalHttpUrl(options.baseUrl, 512);
  if (!baseValidation.ok) {
    throw new Error(`Invalid shortener base URL: ${baseValidation.error}`);
  }

  const cleanBase =
    baseValidation.url.origin +
    (baseValidation.url.pathname === '/'
      ? ''
      : baseValidation.url.pathname.replace(/\/+$/, ''));

  const cleanTitle =
    typeof options.title === 'string' ? options.title.trim().slice(0, 200) : undefined;

  const response = await fetchFn(`${cleanBase}/api/shorten`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': options.apiKey,
    },
    body: JSON.stringify({
      url: targetValidation.url.toString(),
      ...(cleanTitle ? { title: cleanTitle } : {}),
    }),
  });

  let payload: Record<string, unknown> = {};
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    // ignore non-json
  }

  if (!response.ok) {
    const detail =
      typeof payload.error === 'string' && payload.error.trim()
        ? payload.error.trim()
        : `Shortener service returned status ${response.status}.`;
    throw new Error(detail);
  }

  const code = typeof payload.code === 'string' ? payload.code.trim() : '';
  let shortUrl = typeof payload.shortUrl === 'string' ? payload.shortUrl.trim() : '';

  if (!shortUrl && code) {
    shortUrl = `${cleanBase}/${encodeURIComponent(code)}`;
  }

  const shortValidation = validateExternalHttpUrl(shortUrl, 1024);
  if (!shortValidation.ok) {
    throw new Error('Shortener service returned an invalid short URL.');
  }

  return {
    shortUrl: shortValidation.url.toString(),
    code,
  };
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

export async function handleShortenEndpoint(
  req: AuthRequest,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  if (!requireTeamAuth(req, res)) {
    return;
  }

  const config = getShortenerConfigFromEnv();
  if (!config.configured) {
    sendJson(res, 503, {
      configured: false,
      error:
        'Link shortener is not configured yet. Add SHORTENER_BASE_URL and SHORTENER_API_KEY in server environment variables.',
    });
    return;
  }

  const body = await readJsonBody(req);
  if (!body) {
    sendJson(res, 400, { error: 'Invalid JSON request body.' });
    return;
  }

  const rawUrl = typeof body.url === 'string' ? body.url : '';
  const title = typeof body.title === 'string' ? body.title : undefined;
  const forceNew = Boolean(body.forceNew);

  const targetCheck = validateExternalHttpUrl(rawUrl);
  if (!targetCheck.ok) {
    sendJson(res, 400, { error: targetCheck.error });
    return;
  }

  const cleanTargetUrl = targetCheck.url.toString();

  if (!forceNew) {
    const memoHit = shortUrlMemo.get(cleanTargetUrl);
    if (memoHit) {
      sendJson(res, 200, { ...memoHit, reused: true });
      return;
    }
    const historyHit = getServerLinkHistory().find(
      (item) => item.longUrl === cleanTargetUrl && Boolean(item.shortUrl)
    );
    if (historyHit?.shortUrl) {
      const code = historyHit.shortUrl.split('/').pop() || '';
      shortUrlMemo.set(cleanTargetUrl, { shortUrl: historyHit.shortUrl, code });
      sendJson(res, 200, { shortUrl: historyHit.shortUrl, code, reused: true });
      return;
    }
  }

  try {
    const result = await createShortUrlWithService({
      targetUrl: cleanTargetUrl,
      title,
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
    });
    shortUrlMemo.set(cleanTargetUrl, result);
    writeVpsStore((draft) => {
      draft.shortUrlMemo[cleanTargetUrl] = result;
    });
    sendJson(res, 200, result);
  } catch (err) {
    sendJson(res, 502, {
      error:
        err instanceof Error
          ? err.message
          : 'Failed to reach link shortener service.',
    });
  }
}
