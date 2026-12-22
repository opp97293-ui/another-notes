import type { IndexedDriveFile, SearchMode } from './driveSearch';
import {
  DEFAULT_MARKETING_CONFIG,
  sanitizeMarketingConfig,
  type MarketingConfig,
} from './marketingConfig';

export interface SharePackFileEntry {
  id: string;
  name: string;
  mimeType: string;
  folderPath: string;
  webViewLink?: string;
  demoToken?: string;
  demoAllowDownload?: boolean;
}

export interface FilesSharePackPayload {
  kind: 'files';
  title: string;
  rootFolderId: string;
  createdAt: number;
  files: SharePackFileEntry[];
  marketing?: Partial<MarketingConfig>;
  packMode?: 'full' | 'demo';
  demoPages?: number;
}

export interface QuerySharePackPayload {
  kind: 'query';
  title: string;
  rootFolderId: string;
  selectedFolderId: string;
  query: string;
  mode: SearchMode;
  splitBySpaces: boolean;
  createdAt: number;
  marketing?: Partial<MarketingConfig>;
}

export type SharePackPayload = FilesSharePackPayload | QuerySharePackPayload;

const MIME_TO_SHORT: Record<string, string> = {
  'application/pdf': 'p',
  'application/octet-stream': 'o',
  'application/vnd.google-apps.document': 'd',
  'application/vnd.google-apps.presentation': 'l',
  'application/vnd.google-apps.spreadsheet': 's',
  'application/vnd.google-apps.drawing': 'w',
  'image/png': 'ip',
  'image/jpeg': 'ij',
  'application/zip': 'z',
};

const SHORT_TO_MIME: Record<string, string> = Object.fromEntries(
  Object.entries(MIME_TO_SHORT).map(([k, v]) => [v, k])
);

function encodeMimeShort(mimeType: string): string {
  return MIME_TO_SHORT[mimeType] || mimeType;
}

function decodeMimeShort(code: string): string {
  return SHORT_TO_MIME[code] || code || 'application/octet-stream';
}

function uint8ToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUint8(b64u: string): Uint8Array {
  const padded = b64u.replace(/-/g, '+').replace(/_/g, '/') +
    '==='.slice((b64u.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deflateRaw(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined' || typeof Blob === 'undefined') {
    return null;
  }
  const stream = new Blob([new Uint8Array(input)])
    .stream()
    .pipeThrough(new CompressionStream('deflate-raw'));
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

async function inflateRaw(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined' || typeof Blob === 'undefined') {
    return null;
  }
  const stream = new Blob([new Uint8Array(input)])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

type CompactMarketingWire = {
  bn?: string;
  bt?: string;
  wa?: string;
  jb?: 0 | 1;
  jt?: string;
  js?: string;
  tg?: string;
  wc?: string;
  ce?: 0 | 1;
  ca?: 0 | 1;
  ch?: string;
  cd?: string;
  cb?: string;
  cu?: string;
  de?: 0 | 1;
  dp?: number;
  da?: 0 | 1;
  dw?: 0 | 1;
  dt?: string;
  dc?: string;
  dn?: string;
};

type CompactWireFormat =
  | {
      v: 1;
      k: 'f';
      t: string;
      r: string;
      c: number;
      i: Array<[string, string, string, string?, string?, (0 | 1)?]>;
      mk?: CompactMarketingWire;
      pm?: 'd';
      dp?: number;
    }
  | {
      v: 1;
      k: 'q';
      t: string;
      r: string;
      s: string;
      q: string;
      m: 's' | 'm';
      sp: 0 | 1;
      c: number;
      mk?: CompactMarketingWire;
    };

function packMarketingToWire(
  marketing?: Partial<MarketingConfig>
): CompactMarketingWire | undefined {
  if (!marketing) return undefined;
  const clean = sanitizeMarketingConfig(marketing, DEFAULT_MARKETING_CONFIG);
  const wire: CompactMarketingWire = {};
  if (clean.brandName !== DEFAULT_MARKETING_CONFIG.brandName) wire.bn = clean.brandName;
  if (clean.brandTagline !== DEFAULT_MARKETING_CONFIG.brandTagline) wire.bt = clean.brandTagline;
  if (clean.supportWhatsAppNumber) wire.wa = clean.supportWhatsAppNumber;
  if (!clean.joinBannerEnabled) wire.jb = 0;
  if (clean.joinBannerTitle !== DEFAULT_MARKETING_CONFIG.joinBannerTitle) wire.jt = clean.joinBannerTitle;
  if (clean.joinBannerSubtitle !== DEFAULT_MARKETING_CONFIG.joinBannerSubtitle) wire.js = clean.joinBannerSubtitle;
  if (clean.telegramUrl) wire.tg = clean.telegramUrl;
  if (clean.whatsappChannelUrl) wire.wc = clean.whatsappChannelUrl;
  if (!clean.crossSellEnabled) wire.ce = 0;
  if (!clean.crossSellAutoAdapt) wire.ca = 0;
  if (clean.crossSellHeadline !== DEFAULT_MARKETING_CONFIG.crossSellHeadline) wire.ch = clean.crossSellHeadline;
  if (clean.crossSellDescription !== DEFAULT_MARKETING_CONFIG.crossSellDescription) wire.cd = clean.crossSellDescription;
  if (clean.crossSellButtonText !== DEFAULT_MARKETING_CONFIG.crossSellButtonText) wire.cb = clean.crossSellButtonText;
  if (clean.crossSellUrl) wire.cu = clean.crossSellUrl;
  if (!clean.demoEnabled) wire.de = 0;
  if (clean.demoDefaultPages !== DEFAULT_MARKETING_CONFIG.demoDefaultPages) wire.dp = clean.demoDefaultPages;
  if (clean.demoAllowDownload) wire.da = 1;
  if (!clean.demoWatermarkEnabled) wire.dw = 0;
  if (clean.demoWatermarkText !== DEFAULT_MARKETING_CONFIG.demoWatermarkText) wire.dt = clean.demoWatermarkText;
  if (clean.demoBuyCtaText !== DEFAULT_MARKETING_CONFIG.demoBuyCtaText) wire.dc = clean.demoBuyCtaText;
  if (clean.demoNoticeText !== DEFAULT_MARKETING_CONFIG.demoNoticeText) wire.dn = clean.demoNoticeText;
  return Object.keys(wire).length > 0 ? wire : undefined;
}

function wireToMarketing(mk?: CompactMarketingWire): Partial<MarketingConfig> | undefined {
  if (!mk || typeof mk !== 'object') return undefined;
  const out: Partial<MarketingConfig> = {};
  if (typeof mk.bn === 'string') out.brandName = mk.bn;
  if (typeof mk.bt === 'string') out.brandTagline = mk.bt;
  if (typeof mk.wa === 'string') out.supportWhatsAppNumber = mk.wa;
  if (mk.jb === 0 || mk.jb === 1) out.joinBannerEnabled = mk.jb === 1;
  if (typeof mk.jt === 'string') out.joinBannerTitle = mk.jt;
  if (typeof mk.js === 'string') out.joinBannerSubtitle = mk.js;
  if (typeof mk.tg === 'string') out.telegramUrl = mk.tg;
  if (typeof mk.wc === 'string') out.whatsappChannelUrl = mk.wc;
  if (mk.ce === 0 || mk.ce === 1) out.crossSellEnabled = mk.ce === 1;
  if (mk.ca === 0 || mk.ca === 1) out.crossSellAutoAdapt = mk.ca === 1;
  if (typeof mk.ch === 'string') out.crossSellHeadline = mk.ch;
  if (typeof mk.cd === 'string') out.crossSellDescription = mk.cd;
  if (typeof mk.cb === 'string') out.crossSellButtonText = mk.cb;
  if (typeof mk.cu === 'string') out.crossSellUrl = mk.cu;
  if (mk.de === 0 || mk.de === 1) out.demoEnabled = mk.de === 1;
  if (typeof mk.dp === 'number') out.demoDefaultPages = mk.dp;
  if (mk.da === 0 || mk.da === 1) out.demoAllowDownload = mk.da === 1;
  if (mk.dw === 0 || mk.dw === 1) out.demoWatermarkEnabled = mk.dw === 1;
  if (typeof mk.dt === 'string') out.demoWatermarkText = mk.dt;
  if (typeof mk.dc === 'string') out.demoBuyCtaText = mk.dc;
  if (typeof mk.dn === 'string') out.demoNoticeText = mk.dn;
  return Object.keys(out).length > 0 ? sanitizeMarketingConfig(out) : undefined;
}

function toCompactWire(payload: SharePackPayload): CompactWireFormat {
  const mk = packMarketingToWire(payload.marketing);
  if (payload.kind === 'files') {
    return {
      v: 1,
      k: 'f',
      t: payload.title,
      r: payload.rootFolderId,
      c: payload.createdAt,
      i: payload.files.map((f) => {
        const mime = encodeMimeShort(f.mimeType);
        const pathVal = f.folderPath && f.folderPath !== 'Root Folder' ? f.folderPath : '';
        if (f.demoToken) {
          return [f.id, f.name, mime, pathVal, f.demoToken, f.demoAllowDownload ? 1 : 0];
        }
        return pathVal ? [f.id, f.name, mime, pathVal] : [f.id, f.name, mime];
      }),
      ...(mk ? { mk } : {}),
      ...(payload.packMode === 'demo' ? { pm: 'd', dp: payload.demoPages ?? 2 } : {}),
    };
  }
  return {
    v: 1,
    k: 'q',
    t: payload.title,
    r: payload.rootFolderId,
    s: payload.selectedFolderId,
    q: payload.query,
    m: payload.mode === 'multi' ? 'm' : 's',
    sp: payload.splitBySpaces ? 1 : 0,
    c: payload.createdAt,
    ...(mk ? { mk } : {}),
  };
}

function fromCompactWire(raw: unknown): SharePackPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<CompactWireFormat>;
  if (obj.v !== 1) return null;
  const marketing = wireToMarketing(obj.mk);

  if (obj.k === 'f' && Array.isArray(obj.i)) {
    const isDemo = obj.pm === 'd';
    const files: SharePackFileEntry[] = [];
    for (const tuple of obj.i) {
      if (!Array.isArray(tuple) || typeof tuple[0] !== 'string' || typeof tuple[1] !== 'string') {
        continue;
      }
      const id = tuple[0];
      const name = tuple[1];
      const mimeType = decodeMimeShort(typeof tuple[2] === 'string' ? tuple[2] : 'o');
      const folderPath = typeof tuple[3] === 'string' && tuple[3] ? tuple[3] : 'Shared Files';
      const demoToken = typeof tuple[4] === 'string' && tuple[4] ? tuple[4] : undefined;
      const demoAllowDownload = tuple[5] === 1;
      files.push({
        id,
        name,
        mimeType,
        folderPath,
        // Never leak direct Drive view link in Demo mode!
        ...(isDemo || demoToken
          ? {}
          : { webViewLink: `https://drive.google.com/file/d/${encodeURIComponent(id)}/view` }),
        ...(demoToken ? { demoToken, demoAllowDownload } : {}),
      });
    }
    if (files.length === 0) return null;
    return {
      kind: 'files',
      title: typeof obj.t === 'string' && obj.t.trim() ? obj.t.trim() : 'Shared Study Files',
      rootFolderId: typeof obj.r === 'string' ? obj.r : '',
      createdAt: typeof obj.c === 'number' ? obj.c : Date.now(),
      files,
      ...(marketing ? { marketing } : {}),
      ...(isDemo ? { packMode: 'demo', demoPages: typeof obj.dp === 'number' ? obj.dp : 2 } : {}),
    };
  }

  if (obj.k === 'q' && typeof obj.r === 'string' && obj.r) {
    return {
      kind: 'query',
      title: typeof obj.t === 'string' && obj.t.trim() ? obj.t.trim() : 'Shared Study Files',
      rootFolderId: obj.r,
      selectedFolderId: typeof obj.s === 'string' && obj.s ? obj.s : obj.r,
      query: typeof obj.q === 'string' ? obj.q : '',
      mode: obj.m === 'm' ? 'multi' : 'single',
      splitBySpaces: obj.sp === 1,
      createdAt: typeof obj.c === 'number' ? obj.c : Date.now(),
      ...(marketing ? { marketing } : {}),
    };
  }

  return null;
}

/**
 * Encodes a SharePackPayload into a compact, URL-safe token (`z.<deflated>` or `u.<utf8>`).
 */
export async function encodeSharePack(payload: SharePackPayload): Promise<string> {
  const json = JSON.stringify(toCompactWire(payload));
  const rawBytes = new TextEncoder().encode(json);

  try {
    const compressed = await deflateRaw(rawBytes);
    if (compressed && compressed.length < rawBytes.length) {
      return `z.${uint8ToBase64Url(compressed)}`;
    }
  } catch {
    // fallback to uncompressed encoding
  }

  return `u.${uint8ToBase64Url(rawBytes)}`;
}

/**
 * Decodes a SharePack token back into a structured SharePackPayload, returning null if invalid.
 */
export async function decodeSharePack(token: string): Promise<SharePackPayload | null> {
  const trimmed = token.trim();
  if (!trimmed) return null;

  try {
    let rawBytes: Uint8Array;
    if (trimmed.startsWith('z.')) {
      const inflated = await inflateRaw(base64UrlToUint8(trimmed.slice(2)));
      if (!inflated) return null;
      rawBytes = inflated;
    } else if (trimmed.startsWith('u.')) {
      rawBytes = base64UrlToUint8(trimmed.slice(2));
    } else {
      return null;
    }

    const json = new TextDecoder().decode(rawBytes);
    return fromCompactWire(JSON.parse(json));
  } catch {
    return null;
  }
}

export function buildSharePackUrl(origin: string, pathname: string, token: string): string {
  const base = `${origin.replace(/\/+$/, '')}${pathname || '/'}`;
  const url = new URL(base);
  url.searchParams.set('pack', token);
  return url.toString();
}

export function readSharePackTokenFromSearch(search: string): string | null {
  try {
    const params = new URLSearchParams(search);
    const token = params.get('pack') || params.get('share');
    return token ? token.trim() : null;
  } catch {
    return null;
  }
}

/**
 * Converts a SharePackFileEntry into an IndexedDriveFile usable by download & preview helpers.
 */
export function shareEntryToIndexedFile(
  entry: SharePackFileEntry,
  classifyFn: (name: string, mimeType: string) => {
    isGoogleWorkspaceDoc: boolean;
    extensionLabel: string;
    category: IndexedDriveFile['category'];
  }
): IndexedDriveFile {
  const classified = classifyFn(entry.name, entry.mimeType);
  return {
    id: entry.id,
    name: entry.name,
    mimeType: entry.mimeType,
    sizeBytes: 0,
    modifiedTime: '',
    parentId: 'shared',
    folderPath: entry.folderPath || 'Shared Files',
    webViewLink: entry.webViewLink,
    isGoogleWorkspaceDoc: classified.isGoogleWorkspaceDoc,
    extensionLabel: classified.extensionLabel,
    category: classified.category,
    ...(entry.demoToken
      ? {
          demoToken: entry.demoToken,
          demoAllowDownload: Boolean(entry.demoAllowDownload),
        }
      : {}),
  };
}
