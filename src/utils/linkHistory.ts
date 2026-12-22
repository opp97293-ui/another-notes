export interface LinkHistoryItem {
  id: string;
  packKey: string;
  contentKey: string;
  title: string;
  codes: string[];
  fileIds: string[];
  fileNames: string[];
  fileCount: number;
  longUrl: string;
  shortUrl: string;
  createdAt: number;
  lastUsedAt: number;
  copyCount: number;
  pinned: boolean;
  packMode?: 'full' | 'demo';
  demoPages?: number;
}

export type HistorySortTab = 'top' | 'recent' | 'pinned';

const LINK_HISTORY_STORAGE_KEY = 'drivevault_link_history_v1';
const MAX_HISTORY_ITEMS = 250;

function fnv1aHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function buildPackKeys(params: {
  fileIds: string[];
  targetBaseUrl: string;
  title: string;
  packMode?: 'full' | 'demo';
  demoPages?: number;
}): { packKey: string; contentKey: string } {
  const sortedIds = Array.from(new Set(params.fileIds)).sort();
  const normBase = params.targetBaseUrl.trim().replace(/\/+$/, '').toLowerCase();
  const normTitle = params.title.trim().replace(/\s+/g, ' ').toLowerCase();
  const modeTag =
    params.packMode === 'demo' ? `|demo:${params.demoPages ?? 2}` : '';

  const contentSource = `${normBase}${modeTag}|${sortedIds.join(',')}`;
  const packSource = `${contentSource}|${normTitle}`;

  return {
    contentKey: `c_${fnv1aHash(contentSource)}_${sortedIds.length}`,
    packKey: `p_${fnv1aHash(packSource)}_${sortedIds.length}`,
  };
}

export function findExistingHistoryLink(
  history: LinkHistoryItem[],
  criteria: {
    packKey: string;
    contentKey: string;
    longUrl?: string;
  }
): { item: LinkHistoryItem; matchType: 'exact' | 'same-files' } | null {
  // 1. Exact packKey or exact longUrl match (prefer shortened entries)
  const exactMatches = history.filter(
    (h) =>
      h.packKey === criteria.packKey ||
      (criteria.longUrl && h.longUrl === criteria.longUrl)
  );
  if (exactMatches.length > 0) {
    const withShort = exactMatches.find((h) => Boolean(h.shortUrl));
    return { item: withShort || exactMatches[0], matchType: 'exact' };
  }

  // 2. Same exact files & domain (even if title wording varied)
  const fileMatches = history.filter((h) => h.contentKey === criteria.contentKey);
  if (fileMatches.length > 0) {
    const withShort = fileMatches.find((h) => Boolean(h.shortUrl));
    return { item: withShort || fileMatches[0], matchType: 'same-files' };
  }

  return null;
}

export function upsertHistoryLink(
  history: LinkHistoryItem[],
  incoming: Omit<LinkHistoryItem, 'id' | 'createdAt' | 'lastUsedAt' | 'copyCount' | 'pinned'> & {
    id?: string;
    createdAt?: number;
    lastUsedAt?: number;
    copyCount?: number;
    pinned?: boolean;
  }
): { items: LinkHistoryItem[]; activeItem: LinkHistoryItem } {
  const now = Date.now();
  const existingIdx = history.findIndex(
    (h) =>
      (incoming.id && h.id === incoming.id) ||
      h.packKey === incoming.packKey ||
      (incoming.longUrl && h.longUrl === incoming.longUrl)
  );

  if (existingIdx >= 0) {
    const existing = history[existingIdx];
    const updated: LinkHistoryItem = {
      ...existing,
      title: incoming.title || existing.title,
      codes: incoming.codes.length > 0 ? incoming.codes : existing.codes,
      longUrl: incoming.longUrl || existing.longUrl,
      shortUrl: incoming.shortUrl || existing.shortUrl,
      lastUsedAt: incoming.lastUsedAt ?? now,
      copyCount: Math.max(existing.copyCount, incoming.copyCount ?? existing.copyCount),
      pinned: incoming.pinned ?? existing.pinned,
      packMode: incoming.packMode ?? existing.packMode,
      demoPages: incoming.demoPages ?? existing.demoPages,
    };
    const next = [...history];
    next[existingIdx] = updated;
    return { items: next, activeItem: updated };
  }

  const created: LinkHistoryItem = {
    id: incoming.id || `${incoming.packKey}_${now.toString(36)}`,
    packKey: incoming.packKey,
    contentKey: incoming.contentKey,
    title: incoming.title,
    codes: incoming.codes,
    fileIds: incoming.fileIds,
    fileNames: incoming.fileNames,
    fileCount: incoming.fileCount,
    longUrl: incoming.longUrl,
    shortUrl: incoming.shortUrl,
    createdAt: incoming.createdAt ?? now,
    lastUsedAt: incoming.lastUsedAt ?? now,
    copyCount: incoming.copyCount ?? 0,
    pinned: incoming.pinned ?? false,
    ...(incoming.packMode ? { packMode: incoming.packMode } : {}),
    ...(typeof incoming.demoPages === 'number' ? { demoPages: incoming.demoPages } : {}),
  };

  const combined = [created, ...history];
  // Preserve pinned items if trimming old history
  if (combined.length > MAX_HISTORY_ITEMS) {
    const pinned = combined.filter((i) => i.pinned);
    const unpinned = combined.filter((i) => !i.pinned);
    const allowedUnpinned = Math.max(0, MAX_HISTORY_ITEMS - pinned.length);
    return {
      items: [...pinned, ...unpinned.slice(0, allowedUnpinned)],
      activeItem: created,
    };
  }

  return { items: combined, activeItem: created };
}

export function recordLinkCopy(
  history: LinkHistoryItem[],
  id: string
): LinkHistoryItem[] {
  const now = Date.now();
  return history.map((item) =>
    item.id === id
      ? {
          ...item,
          copyCount: item.copyCount + 1,
          lastUsedAt: now,
        }
      : item
  );
}

export function togglePinHistoryLink(
  history: LinkHistoryItem[],
  id: string
): LinkHistoryItem[] {
  return history.map((item) =>
    item.id === id ? { ...item, pinned: !item.pinned } : item
  );
}

export function removeHistoryLink(
  history: LinkHistoryItem[],
  id: string
): LinkHistoryItem[] {
  return history.filter((item) => item.id !== id);
}

export function getTopSubjectLinks(
  history: LinkHistoryItem[],
  limit = 6
): LinkHistoryItem[] {
  return [...history]
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (b.copyCount !== a.copyCount) return b.copyCount - a.copyCount;
      return b.lastUsedAt - a.lastUsedAt;
    })
    .slice(0, limit);
}

export function filterHistoryLinks(
  history: LinkHistoryItem[],
  query: string,
  tab: HistorySortTab
): LinkHistoryItem[] {
  const q = query.trim().toLowerCase();
  const base = history.filter((item) => {
    if (tab === 'pinned' && !item.pinned) return false;
    if (!q) return true;
    if (item.title.toLowerCase().includes(q)) return true;
    if (item.shortUrl.toLowerCase().includes(q)) return true;
    if (item.codes.some((c) => c.toLowerCase().includes(q))) return true;
    if (item.fileNames.some((n) => n.toLowerCase().includes(q))) return true;
    return false;
  });

  return base.sort((a, b) => {
    if (tab === 'recent') {
      return b.lastUsedAt - a.lastUsedAt;
    }
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (b.copyCount !== a.copyCount) return b.copyCount - a.copyCount;
    return b.lastUsedAt - a.lastUsedAt;
  });
}

export function mergeLinkHistories(
  localItems: LinkHistoryItem[],
  remoteItems: LinkHistoryItem[]
): LinkHistoryItem[] {
  const byPackKey = new Map<string, LinkHistoryItem>();
  for (const item of [...remoteItems, ...localItems]) {
    if (!item || typeof item.packKey !== 'string') continue;
    const prev = byPackKey.get(item.packKey);
    if (!prev) {
      byPackKey.set(item.packKey, item);
      continue;
    }
    byPackKey.set(item.packKey, {
      ...prev,
      ...item,
      shortUrl: item.shortUrl || prev.shortUrl,
      longUrl: item.longUrl || prev.longUrl,
      copyCount: Math.max(prev.copyCount || 0, item.copyCount || 0),
      pinned: Boolean(prev.pinned || item.pinned),
      createdAt: Math.min(prev.createdAt || Date.now(), item.createdAt || Date.now()),
      lastUsedAt: Math.max(prev.lastUsedAt || 0, item.lastUsedAt || 0),
    });
  }
  return Array.from(byPackKey.values())
    .sort((a, b) => b.lastUsedAt - a.lastUsedAt)
    .slice(0, MAX_HISTORY_ITEMS);
}

export function loadLinkHistory(storage?: Storage): LinkHistoryItem[] {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return [];
  try {
    const raw = store.getItem(LINK_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is LinkHistoryItem =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.packKey === 'string' &&
        typeof item.title === 'string' &&
        typeof item.longUrl === 'string'
    );
  } catch {
    return [];
  }
}

export function persistLinkHistory(
  items: LinkHistoryItem[],
  storage?: Storage
): void {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(LINK_HISTORY_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}
