import type { ServerResponse } from 'node:http';
import {
  mergeLinkHistories,
  recordLinkCopy,
  removeHistoryLink,
  togglePinHistoryLink,
  upsertHistoryLink,
  type LinkHistoryItem,
} from './linkHistory.ts';
import { requireTeamAuth, type AuthRequest } from './teamAuthServer.ts';
import { readVpsStore, writeVpsStore } from './vpsStore.ts';

const MAX_BODY_BYTES = 128 * 1024;
const MAX_SERVER_HISTORY_ITEMS = 250;

// Shared registry initialized from VPS persistent store when available
let serverLinkHistory: LinkHistoryItem[] = readVpsStore().linkHistory;

function saveServerHistory(next: LinkHistoryItem[]) {
  serverLinkHistory = next;
  writeVpsStore((draft) => {
    draft.linkHistory = next;
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function isSafeHttpUrl(raw: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeHistoryItem(raw: unknown): LinkHistoryItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const packKey = typeof obj.packKey === 'string' ? obj.packKey.trim().slice(0, 120) : '';
  const contentKey =
    typeof obj.contentKey === 'string' ? obj.contentKey.trim().slice(0, 120) : '';
  const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 240) : '';
  const longUrl = typeof obj.longUrl === 'string' ? obj.longUrl.trim().slice(0, 16_000) : '';
  const shortUrl = typeof obj.shortUrl === 'string' ? obj.shortUrl.trim().slice(0, 1024) : '';

  if (!packKey || !contentKey || !title || !isSafeHttpUrl(longUrl)) {
    return null;
  }
  if (shortUrl && !isSafeHttpUrl(shortUrl)) {
    return null;
  }

  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim().slice(0, 120)
      : `${packKey}_${Date.now().toString(36)}`;

  const codes = Array.isArray(obj.codes)
    ? obj.codes
        .filter((c): c is string => typeof c === 'string')
        .map((c) => c.trim().slice(0, 64))
        .filter(Boolean)
        .slice(0, 50)
    : [];

  const fileIds = Array.isArray(obj.fileIds)
    ? obj.fileIds
        .filter((f): f is string => typeof f === 'string')
        .map((f) => f.trim().slice(0, 128))
        .filter(Boolean)
        .slice(0, 200)
    : [];

  const fileNames = Array.isArray(obj.fileNames)
    ? obj.fileNames
        .filter((n): n is string => typeof n === 'string')
        .map((n) => n.trim().slice(0, 240))
        .filter(Boolean)
        .slice(0, 200)
    : [];

  const fileCount =
    typeof obj.fileCount === 'number' && Number.isFinite(obj.fileCount)
      ? Math.max(0, Math.min(500, Math.floor(obj.fileCount)))
      : fileIds.length;

  const createdAt =
    typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
      ? obj.createdAt
      : Date.now();
  const lastUsedAt =
    typeof obj.lastUsedAt === 'number' && Number.isFinite(obj.lastUsedAt)
      ? obj.lastUsedAt
      : createdAt;
  const copyCount =
    typeof obj.copyCount === 'number' && Number.isFinite(obj.copyCount)
      ? Math.max(0, Math.floor(obj.copyCount))
      : 0;
  const pinned = Boolean(obj.pinned);
  const packMode =
    obj.packMode === 'demo' ? 'demo' : obj.packMode === 'full' ? 'full' : undefined;
  const demoPages =
    typeof obj.demoPages === 'number' && Number.isFinite(obj.demoPages)
      ? Math.max(1, Math.min(15, Math.floor(obj.demoPages)))
      : undefined;

  return {
    id,
    packKey,
    contentKey,
    title,
    codes,
    fileIds,
    fileNames,
    fileCount,
    longUrl,
    shortUrl,
    createdAt,
    lastUsedAt,
    copyCount,
    pinned,
    ...(packMode ? { packMode } : {}),
    ...(demoPages !== undefined ? { demoPages } : {}),
  };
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

export function getServerLinkHistory(): LinkHistoryItem[] {
  return serverLinkHistory;
}

export function resetServerLinkHistoryForTests(): void {
  serverLinkHistory = [];
}

export async function handleLinksEndpoint(
  req: AuthRequest,
  res: ServerResponse
): Promise<void> {
  if (!requireTeamAuth(req, res)) {
    return;
  }

  if (req.method === 'GET') {
    sendJson(res, 200, { items: serverLinkHistory });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const body = await readJsonBody(req);
  if (!body) {
    sendJson(res, 400, { error: 'Invalid JSON request body.' });
    return;
  }

  const action = typeof body.action === 'string' ? body.action.trim() : '';

  if (action === 'sync') {
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const sanitized = rawItems
      .slice(0, MAX_SERVER_HISTORY_ITEMS)
      .map(sanitizeHistoryItem)
      .filter((item): item is LinkHistoryItem => item !== null);
    saveServerHistory(mergeLinkHistories(sanitized, serverLinkHistory));
    sendJson(res, 200, { items: serverLinkHistory });
    return;
  }

  if (action === 'upsert') {
    const cleanItem = sanitizeHistoryItem(body.item);
    if (!cleanItem) {
      sendJson(res, 400, { error: 'Invalid link history entry.' });
      return;
    }
    const result = upsertHistoryLink(serverLinkHistory, cleanItem);
    saveServerHistory(result.items);
    sendJson(res, 200, { items: serverLinkHistory, activeItem: result.activeItem });
    return;
  }

  if (action === 'copy') {
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) {
      sendJson(res, 400, { error: 'Link id is required.' });
      return;
    }
    saveServerHistory(recordLinkCopy(serverLinkHistory, id));
    sendJson(res, 200, { items: serverLinkHistory });
    return;
  }

  if (action === 'pin') {
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) {
      sendJson(res, 400, { error: 'Link id is required.' });
      return;
    }
    saveServerHistory(togglePinHistoryLink(serverLinkHistory, id));
    sendJson(res, 200, { items: serverLinkHistory });
    return;
  }

  if (action === 'delete') {
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) {
      sendJson(res, 400, { error: 'Link id is required.' });
      return;
    }
    saveServerHistory(removeHistoryLink(serverLinkHistory, id));
    sendJson(res, 200, { items: serverLinkHistory });
    return;
  }

  sendJson(res, 400, { error: 'Unsupported links action.' });
}
