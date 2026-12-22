import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import { getPublicUpstreamDownloadUrl, isValidDriveId } from './publicDriveParser.ts';
import { getPublicDownloadQueryParam, readDriveUpstreamPdf } from './publicDriveHandlers.ts';
import { getSigningSecret, requireTeamAuth, type AuthRequest } from './teamAuthServer.ts';
import { clampDemoPages } from './marketingConfig.ts';
import { getDemoCacheDirectory, isDiskPersistenceEnabled } from './vpsStore.ts';

export interface DemoTokenPayload {
  fileId: string;
  mimeType: string;
  pages: number;
  watermarkText: string;
  allowDownload: boolean;
  name?: string;
}

const MAX_BODY_BYTES = 64 * 1024;
const DEMO_TOKEN_PREFIX = 'dt.';

function getAesKey(): Buffer {
  return crypto.createHash('sha256').update(getSigningSecret(), 'utf8').digest();
}

export function sealDemoToken(payload: DemoTokenPayload): string {
  const clean: DemoTokenPayload = {
    fileId: payload.fileId.trim(),
    mimeType: (payload.mimeType || 'application/pdf').trim(),
    pages: clampDemoPages(payload.pages, 2),
    watermarkText: (payload.watermarkText || '').trim().slice(0, 80),
    allowDownload: Boolean(payload.allowDownload),
    ...(payload.name ? { name: payload.name.trim().slice(0, 120) } : {}),
  };

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getAesKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(clean), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return `${DEMO_TOKEN_PREFIX}${iv.toString('base64url')}.${ciphertext.toString(
    'base64url'
  )}.${tag.toString('base64url')}`;
}

export function openDemoToken(token: string): DemoTokenPayload | null {
  const trimmed = token.trim();
  if (!trimmed.startsWith(DEMO_TOKEN_PREFIX)) return null;
  const parts = trimmed.slice(DEMO_TOKEN_PREFIX.length).split('.');
  if (parts.length !== 3) return null;

  try {
    const iv = Buffer.from(parts[0], 'base64url');
    const ciphertext = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    if (iv.length !== 12 || tag.length !== 16) return null;

    const decipher = crypto.createDecipheriv('aes-256-gcm', getAesKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
      'utf8'
    );
    const parsed = JSON.parse(decrypted) as Partial<DemoTokenPayload>;
    if (!parsed || typeof parsed.fileId !== 'string' || !isValidDriveId(parsed.fileId)) {
      return null;
    }
    return {
      fileId: parsed.fileId.trim(),
      mimeType: typeof parsed.mimeType === 'string' ? parsed.mimeType : 'application/pdf',
      pages: clampDemoPages(parsed.pages, 2),
      watermarkText:
        typeof parsed.watermarkText === 'string' ? parsed.watermarkText.slice(0, 80) : '',
      allowDownload: Boolean(parsed.allowDownload),
      ...(typeof parsed.name === 'string' ? { name: parsed.name } : {}),
    };
  } catch {
    return null;
  }
}

export async function trimPdfBufferForDemo(
  pdfBytes: Uint8Array,
  options: {
    maxPages: number;
    watermarkText?: string;
  }
): Promise<{ bytes: Uint8Array; totalPages: number; demoPages: number }> {
  const sourceDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const totalPages = sourceDoc.getPageCount();
  const limit = clampDemoPages(options.maxPages, 2);
  const demoPages = Math.max(0, Math.min(limit, totalPages));

  const outDoc = await PDFDocument.create();
  if (demoPages > 0) {
    const indices = Array.from({ length: demoPages }, (_, idx) => idx);
    const copied = await outDoc.copyPages(sourceDoc, indices);
    const font = await outDoc.embedFont(StandardFonts.HelveticaBold);
    const watermark = (options.watermarkText || '').trim().slice(0, 80);

    for (let i = 0; i < copied.length; i++) {
      const page = copied[i];
      outDoc.addPage(page);
      const { width, height } = page.getSize();

      if (watermark) {
        const diagonalSize = Math.max(18, Math.min(34, Math.floor(width / 16)));
        const textWidth = font.widthOfTextAtSize(watermark, diagonalSize);
        page.drawText(watermark, {
          x: Math.max(24, (width - textWidth * 0.72) / 2),
          y: Math.max(40, height * 0.42),
          size: diagonalSize,
          font,
          color: rgb(0.55, 0.58, 0.65),
          opacity: 0.22,
          rotate: degrees(32),
        });

        const footerText = `${watermark} · Demo Page ${i + 1} of ${demoPages} (Full PDF: ${totalPages} pages)`;
        const footerSize = 9;
        page.drawText(footerText, {
          x: 24,
          y: 16,
          size: footerSize,
          font,
          color: rgb(0.35, 0.4, 0.48),
          opacity: 0.85,
        });
      }
    }
  }

  const outBytes = await outDoc.save();
  return {
    bytes: outBytes,
    totalPages,
    demoPages,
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

export async function handleDemoSignEndpoint(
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

  const body = await readJsonBody(req);
  if (!body || !Array.isArray(body.files)) {
    sendJson(res, 400, { error: 'Expected files array.' });
    return;
  }

  const pages = clampDemoPages(body.pages, 2);
  const watermarkEnabled = body.watermarkEnabled !== false;
  const watermarkText = watermarkEnabled
    ? typeof body.watermarkText === 'string' && body.watermarkText.trim()
      ? body.watermarkText.trim().slice(0, 80)
      : 'SAMPLE DEMO · GNK EduSolution'
    : '';
  const allowDownload = Boolean(body.allowDownload);

  const tokens: Record<string, string> = {};
  for (const rawItem of body.files.slice(0, 150)) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as Record<string, unknown>;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const mimeType = typeof item.mimeType === 'string' ? item.mimeType.trim() : 'application/pdf';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!isValidDriveId(id)) continue;
    tokens[id] = sealDemoToken({
      fileId: id,
      mimeType,
      pages,
      watermarkText,
      allowDownload,
      name,
    });
  }

  sendJson(res, 200, { tokens });
}

function getDemoCacheKey(payload: DemoTokenPayload): string {
  return crypto
    .createHash('sha256')
    .update(`${payload.fileId}|${payload.mimeType}|${payload.pages}|${payload.watermarkText}`)
    .digest('hex')
    .slice(0, 24);
}

export async function handleDemoPdfEndpoint(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const token = getPublicDownloadQueryParam(req, 'token');
  const wantsDownload = getPublicDownloadQueryParam(req, 'dl') === '1';

  const payload = openDemoToken(token);
  if (!payload) {
    sendJson(res, 403, { error: 'Invalid or expired demo token.' });
    return;
  }

  if (wantsDownload && !payload.allowDownload) {
    sendJson(res, 403, {
      error: 'Direct download is disabled for this demo link. Preview only.',
    });
    return;
  }

  const cacheKey = getDemoCacheKey(payload);
  const cacheDir = getDemoCacheDirectory();
  const cachedPdfPath = path.join(cacheDir, `${cacheKey}.pdf`);
  const cachedMetaPath = path.join(cacheDir, `${cacheKey}.meta.json`);
  const safeName = `${(payload.name || 'demo_sample').replace(/[^a-zA-Z0-9._ -]+/g, '_')}.pdf`;

  const writePdfResponse = (bytes: Uint8Array, totalPages: number, demoPages: number) => {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', String(bytes.byteLength));
    res.setHeader('X-Total-Pages', String(totalPages));
    res.setHeader('X-Demo-Pages', String(demoPages));
    res.setHeader('Cache-Control', 'public, max-age=604800');
    res.setHeader(
      'Content-Disposition',
      `${wantsDownload ? 'attachment' : 'inline'}; filename="DEMO_${safeName}"`
    );
    res.end(Buffer.from(bytes));
  };

  if (isDiskPersistenceEnabled() && fs.existsSync(cachedPdfPath)) {
    try {
      const bytes = fs.readFileSync(cachedPdfPath);
      let totalPages = payload.pages;
      let demoPages = payload.pages;
      if (fs.existsSync(cachedMetaPath)) {
        const meta = JSON.parse(fs.readFileSync(cachedMetaPath, 'utf8')) as {
          totalPages?: number;
          demoPages?: number;
        };
        if (typeof meta.totalPages === 'number') totalPages = meta.totalPages;
        if (typeof meta.demoPages === 'number') demoPages = meta.demoPages;
      }
      writePdfResponse(bytes, totalPages, demoPages);
      return;
    } catch {
      // Fall through to regenerate
    }
  }

  try {
    const upstreamResult = await readDriveUpstreamPdf(payload.fileId, payload.mimeType);
    if (!upstreamResult.ok) {
      sendJson(res, upstreamResult.status, {
        error: upstreamResult.error,
        requiresAuth: upstreamResult.requiresAuth,
      });
      return;
    }

    const trimmed = await trimPdfBufferForDemo(upstreamResult.bytes, {
      maxPages: payload.pages,
      watermarkText: payload.watermarkText,
    });

    if (isDiskPersistenceEnabled()) {
      try {
        fs.mkdirSync(cacheDir, { recursive: true });
        fs.writeFileSync(cachedPdfPath, Buffer.from(trimmed.bytes));
        fs.writeFileSync(
          cachedMetaPath,
          JSON.stringify({ totalPages: trimmed.totalPages, demoPages: trimmed.demoPages })
        );
      } catch (cacheErr) {
        console.warn('Could not write VPS demo cache:', cacheErr);
      }
    }

    writePdfResponse(trimmed.bytes, trimmed.totalPages, trimmed.demoPages);
  } catch (err) {
    console.error('Demo PDF processing failed:', err);
    const fallbackUrl = getPublicUpstreamDownloadUrl(payload.fileId, payload.mimeType).url;
    console.error('Upstream URL was:', fallbackUrl);
    sendJson(res, 502, {
      error: 'Could not generate PDF demo preview for this file.',
    });
  }
}
