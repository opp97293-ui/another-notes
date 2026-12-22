import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { LinkHistoryItem } from './linkHistory.ts';
import type { MarketingConfig } from './marketingConfig.ts';

export interface StoredClaimedAdmin {
  username: string;
  saltHex: string;
  hashHex: string;
  claimedAt: number;
}

export interface PersistedVpsData {
  sessionSecret?: string;
  claimedAdmin: StoredClaimedAdmin | null;
  linkHistory: LinkHistoryItem[];
  marketingConfig: Partial<MarketingConfig> | null;
  shortUrlMemo: Record<string, { shortUrl: string; code: string }>;
}

const DEFAULT_DATA: PersistedVpsData = {
  claimedAdmin: null,
  linkHistory: [],
  marketingConfig: null,
  shortUrlMemo: {},
};

let cachedData: PersistedVpsData | null = null;

export function isDiskPersistenceEnabled(): boolean {
  if (process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV)) {
    return false;
  }
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT)) {
    return false;
  }
  return true;
}

export function getDataDirectory(): string {
  const customDir = process.env.DATA_DIR?.trim();
  return customDir ? path.resolve(customDir) : path.resolve(process.cwd(), 'data');
}

export function getStoreFilePath(): string {
  return path.join(getDataDirectory(), 'drivevault-store.json');
}

export function getDemoCacheDirectory(): string {
  return path.join(getDataDirectory(), 'demo-cache');
}

function cloneDefaultData(): PersistedVpsData {
  return {
    claimedAdmin: null,
    linkHistory: [],
    marketingConfig: null,
    shortUrlMemo: {},
  };
}

export function readVpsStore(): PersistedVpsData {
  if (cachedData) return cachedData;
  if (!isDiskPersistenceEnabled()) {
    cachedData = cloneDefaultData();
    return cachedData;
  }

  const filePath = getStoreFilePath();
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedVpsData>;
      cachedData = {
        sessionSecret:
          typeof parsed.sessionSecret === 'string' ? parsed.sessionSecret : undefined,
        claimedAdmin: parsed.claimedAdmin ?? null,
        linkHistory: Array.isArray(parsed.linkHistory) ? parsed.linkHistory : [],
        marketingConfig: parsed.marketingConfig ?? null,
        shortUrlMemo:
          parsed.shortUrlMemo && typeof parsed.shortUrlMemo === 'object'
            ? parsed.shortUrlMemo
            : {},
      };
      return cachedData;
    }
  } catch (err) {
    console.warn('Could not read VPS store, starting fresh:', err);
  }

  cachedData = cloneDefaultData();
  return cachedData;
}

export function writeVpsStore(mutator: (draft: PersistedVpsData) => void): PersistedVpsData {
  const current = readVpsStore();
  mutator(current);
  cachedData = current;

  if (!isDiskPersistenceEnabled()) {
    return current;
  }

  try {
    const dir = getDataDirectory();
    fs.mkdirSync(dir, { recursive: true });
    const filePath = getStoreFilePath();
    const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(current, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    console.error('Failed to persist VPS store:', err);
  }

  return current;
}

export function getOrCreatePersistentSecret(): string {
  const store = readVpsStore();
  if (store.sessionSecret) {
    return store.sessionSecret;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  writeVpsStore((draft) => {
    draft.sessionSecret = generated;
  });
  return generated;
}

export function resetVpsStoreMemoryForTests(): void {
  cachedData = null;
}
