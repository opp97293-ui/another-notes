import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';
import {
  getPublicUpstreamDownloadUrl,
  isValidDriveId,
  parseEmbeddedFolderHtml,
} from './publicDriveParser.ts';
import { requireTeamAuth } from './teamAuthServer.ts';

const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export interface PublicDriveRequest extends IncomingMessage {
  query?: Record<string, unknown>;
}

export function getQueryParam(req: PublicDriveRequest, key: string): string {
  if (req.query && key in req.query) {
    const val = req.query[key];
    if (typeof val === 'string') return val;
    if (Array.isArray(val) && typeof val[0] === 'string') return val[0];
  }
  const url = new URL(req.url || '/', 'http://localhost');
  return url.searchParams.get(key) || '';
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export async function handlePublicFolderEndpoint(
  req: PublicDriveRequest,
  res: ServerResponse
) {
  if (!requireTeamAuth(req, res)) {
    return;
  }

  const folderId = getQueryParam(req, 'id').trim();
  if (!isValidDriveId(folderId)) {
    sendJson(res, 400, { error: 'Invalid Google Drive folder ID.' });
    return;
  }

  try {
    let upstream = await fetch(
      `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}#list`,
      {
        redirect: 'manual',
        headers: { 'User-Agent': USER_AGENT },
      }
    );

    // Follow non-login redirects once; treat Google Sign-In redirects as private folder
    if (upstream.status >= 300 && upstream.status < 400) {
      const location = upstream.headers.get('location') || '';
      if (
        !location ||
        location.includes('accounts.google.com') ||
        location.includes('ServiceLogin')
      ) {
        sendJson(res, 403, {
          error:
            'This Google Drive folder is private. Change sharing to "Anyone with the link" or sign in with Google.',
          requiresAuth: true,
        });
        return;
      }
      upstream = await fetch(location, {
        redirect: 'manual',
        headers: { 'User-Agent': USER_AGENT },
      });
    }

    if (upstream.status === 401 || upstream.status === 403) {
      sendJson(res, 403, {
        error:
          'This Google Drive folder is private. Change sharing to "Anyone with the link" or sign in with Google.',
        requiresAuth: true,
      });
      return;
    }

    if (upstream.status === 404) {
      sendJson(res, 404, {
        error: 'Drive folder not found. Check that the folder link is valid.',
        requiresAuth: false,
      });
      return;
    }

    if (!upstream.ok) {
      sendJson(res, upstream.status, {
        error: `Google Drive returned status ${upstream.status}.`,
        requiresAuth: false,
      });
      return;
    }

    const html = await upstream.text();
    if (
      (html.includes('accounts.google.com/ServiceLogin') ||
        html.includes('You need access')) &&
      !html.includes('flip-entries')
    ) {
      sendJson(res, 403, {
        error:
          'This Google Drive folder requires access permission. Set sharing to "Anyone with the link" or sign in with Google.',
        requiresAuth: true,
      });
      return;
    }

    const parsed = parseEmbeddedFolderHtml(html, folderId);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.end(JSON.stringify(parsed));
  } catch (err) {
    console.error('Public Drive folder fetch failed:', err);
    sendJson(res, 502, {
      error: 'Could not reach Google Drive to read this public folder.',
    });
  }
}

export function getPublicDownloadQueryParam(
  req: PublicDriveRequest,
  key: string
): string {
  return getQueryParam(req, key);
}

export async function readDriveUpstreamPdf(
  fileId: string,
  mimeType = ''
): Promise<
  | { ok: true; bytes: Uint8Array; contentType: string }
  | { ok: false; status: number; error: string; requiresAuth: boolean }
> {
  const { url, defaultContentType } = getPublicUpstreamDownloadUrl(
    fileId,
    mimeType
  );

  let upstream = await fetch(url, {
    redirect: 'follow',
    headers: { 'User-Agent': USER_AGENT },
  });

  if (
    upstream.url.includes('accounts.google.com') ||
    upstream.status === 401 ||
    upstream.status === 403
  ) {
    return {
      ok: false,
      status: 403,
      error:
        'This file is private. Set sharing to "Anyone with the link" or sign in with Google.',
      requiresAuth: true,
    };
  }

  const contentType = upstream.headers.get('content-type') || '';
  if (contentType.includes('text/html')) {
    const html = await upstream.text();
    if (html.includes('accounts.google.com/ServiceLogin')) {
      return {
        ok: false,
        status: 403,
        error:
          'This file is private. Set sharing to "Anyone with the link" or sign in with Google.',
        requiresAuth: true,
      };
    }

    const confirmMatch = html.match(/name="confirm"\s+value="([^"]+)"/i);
    const uuidMatch = html.match(/name="uuid"\s+value="([^"]+)"/i);
    if (confirmMatch) {
      const confirmUrl = new URL('https://drive.usercontent.google.com/download');
      confirmUrl.searchParams.set('id', fileId);
      confirmUrl.searchParams.set('export', 'download');
      confirmUrl.searchParams.set('confirm', confirmMatch[1]);
      if (uuidMatch) confirmUrl.searchParams.set('uuid', uuidMatch[1]);
      upstream = await fetch(confirmUrl.toString(), {
        redirect: 'follow',
        headers: { 'User-Agent': USER_AGENT },
      });
    } else {
      return {
        ok: false,
        status: 403,
        error:
          'Unable to download this file publicly. Sign in with Google or verify link sharing.',
        requiresAuth: true,
      };
    }
  }

  if (!upstream.ok) {
    return {
      ok: false,
      status: upstream.status,
      error: `Google Drive download failed with status ${upstream.status}.`,
      requiresAuth: false,
    };
  }

  const buf = new Uint8Array(await upstream.arrayBuffer());
  return {
    ok: true,
    bytes: buf,
    contentType: upstream.headers.get('content-type') || defaultContentType,
  };
}

export async function handlePublicDownloadEndpoint(
  req: PublicDriveRequest,
  res: ServerResponse
) {
  const fileId = getQueryParam(req, 'id').trim();
  const mimeType = getQueryParam(req, 'mimeType').trim();

  if (!isValidDriveId(fileId)) {
    sendJson(res, 400, { error: 'Invalid Google Drive file ID.' });
    return;
  }

  try {
    const { url, defaultContentType } = getPublicUpstreamDownloadUrl(
      fileId,
      mimeType
    );

    let upstream = await fetch(url, {
      redirect: 'follow',
      headers: { 'User-Agent': USER_AGENT },
    });

    if (
      upstream.url.includes('accounts.google.com') ||
      upstream.status === 401 ||
      upstream.status === 403
    ) {
      sendJson(res, 403, {
        error:
          'This file is private. Set sharing to "Anyone with the link" or sign in with Google.',
        requiresAuth: true,
      });
      return;
    }

    // Handle Google Drive large-file virus-scan HTML confirmation page if returned
    const contentType = upstream.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      const html = await upstream.text();
      if (html.includes('accounts.google.com/ServiceLogin')) {
        sendJson(res, 403, {
          error:
            'This file is private. Set sharing to "Anyone with the link" or sign in with Google.',
          requiresAuth: true,
        });
        return;
      }

      const confirmMatch = html.match(/name="confirm"\s+value="([^"]+)"/i);
      const uuidMatch = html.match(/name="uuid"\s+value="([^"]+)"/i);
      if (confirmMatch) {
        const confirmUrl = new URL('https://drive.usercontent.google.com/download');
        confirmUrl.searchParams.set('id', fileId);
        confirmUrl.searchParams.set('export', 'download');
        confirmUrl.searchParams.set('confirm', confirmMatch[1]);
        if (uuidMatch) confirmUrl.searchParams.set('uuid', uuidMatch[1]);
        upstream = await fetch(confirmUrl.toString(), {
          redirect: 'follow',
          headers: { 'User-Agent': USER_AGENT },
        });
      } else {
        sendJson(res, 403, {
          error:
            'Unable to download this file publicly. Sign in with Google or verify link sharing.',
          requiresAuth: true,
        });
        return;
      }
    }

    if (!upstream.ok) {
      sendJson(res, upstream.status, {
        error: `Google Drive download failed with status ${upstream.status}.`,
      });
      return;
    }

    const finalType =
      upstream.headers.get('content-type') || defaultContentType;
    const contentLength = upstream.headers.get('content-length');
    res.statusCode = 200;
    res.setHeader('Content-Type', finalType);
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }
    res.setHeader('Cache-Control', 'private, max-age=300');

    if (upstream.body) {
      const nodeStream = Readable.fromWeb(
        upstream.body as unknown as NodeWebReadableStream<Uint8Array>
      );
      nodeStream.on('error', (streamErr) => {
        console.error('Stream error:', streamErr);
        if (!res.headersSent) {
          sendJson(res, 502, { error: 'Stream interrupted.' });
        } else {
          res.end();
        }
      });
      nodeStream.pipe(res);
    } else {
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.end(buf);
    }
  } catch (err) {
    console.error('Public Drive download failed:', err);
    if (!res.headersSent) {
      sendJson(res, 502, {
        error: 'Failed to download file from public Google Drive link.',
      });
    }
  }
}
