export interface ParsedPublicDriveItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  parents: string[];
  webViewLink?: string;
}

export interface ParsedPublicFolderResult {
  folderId: string;
  folderName: string;
  items: ParsedPublicDriveItem[];
}

const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';

export function isValidDriveId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{10,80}$/.test(id.trim());
}

export function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    });
}

function inferMimeType(chunk: string, href: string): string {
  if (
    href.includes('/drive/folders/') ||
    href.includes('/folderview') ||
    /aria-label=["']Folder["']/i.test(chunk) ||
    chunk.includes('drive-sprite-folder')
  ) {
    return DRIVE_FOLDER_MIME;
  }

  if (href.includes('/document/d/')) {
    return 'application/vnd.google-apps.document';
  }
  if (href.includes('/spreadsheets/d/')) {
    return 'application/vnd.google-apps.spreadsheet';
  }
  if (href.includes('/presentation/d/')) {
    return 'application/vnd.google-apps.presentation';
  }
  if (href.includes('/drawings/d/')) {
    return 'application/vnd.google-apps.drawing';
  }

  const iconMatch = chunk.match(
    /drive-thirdparty\.googleusercontent\.com\/\d+\/type\/([^"'\s?<>]+)/i
  );
  if (iconMatch?.[1]) {
    return decodeURIComponent(iconMatch[1]);
  }

  return 'application/octet-stream';
}

/**
 * Parses Google Drive's public `embeddedfolderview` HTML into structured folder and file items.
 */
export function parseEmbeddedFolderHtml(
  html: string,
  folderId: string
): ParsedPublicFolderResult {
  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  const rawTitle = titleMatch ? decodeHtmlEntities(titleMatch[1]).trim() : '';
  const folderName =
    rawTitle && rawTitle !== 'Google Drive' ? rawTitle : 'Linked Drive Folder';

  const items: ParsedPublicDriveItem[] = [];
  const chunks = html.split('<div class="flip-entry" id="entry-');

  for (let i = 1; i < chunks.length; i++) {
    const chunk = chunks[i];
    const idMatch = chunk.match(/^([a-zA-Z0-9_-]+)"/);
    if (!idMatch) continue;
    const itemId = idMatch[1];

    const hrefMatch = chunk.match(/<a[^>]+href="([^"]+)"/i);
    const href = hrefMatch ? decodeHtmlEntities(hrefMatch[1]) : '';

    const nameMatch = chunk.match(
      /<div class="flip-entry-title">([\s\S]*?)<\/div>/i
    );
    const name = nameMatch ? decodeHtmlEntities(nameMatch[1]).trim() : '';
    if (!name) continue;

    const modifiedMatch = chunk.match(
      /<div class="flip-entry-last-modified">\s*<div>([\s\S]*?)<\/div>/i
    );
    const modifiedTime = modifiedMatch
      ? decodeHtmlEntities(modifiedMatch[1]).trim()
      : '';

    const mimeType = inferMimeType(chunk, href);

    items.push({
      id: itemId,
      name,
      mimeType,
      modifiedTime,
      parents: [folderId],
      webViewLink:
        href ||
        (mimeType === DRIVE_FOLDER_MIME
          ? `https://drive.google.com/drive/folders/${itemId}`
          : `https://drive.google.com/file/d/${itemId}/view`),
    });
  }

  return {
    folderId,
    folderName,
    items,
  };
}

/**
 * Returns the direct public upstream download/export URL for a publicly shared Google Drive file.
 */
export function getPublicUpstreamDownloadUrl(
  fileId: string,
  mimeType = ''
): { url: string; defaultContentType: string } {
  const safeId = encodeURIComponent(fileId.trim());
  if (mimeType === 'application/vnd.google-apps.document') {
    return {
      url: `https://docs.google.com/document/d/${safeId}/export?format=pdf`,
      defaultContentType: 'application/pdf',
    };
  }
  if (mimeType === 'application/vnd.google-apps.presentation') {
    return {
      url: `https://docs.google.com/presentation/d/${safeId}/export?format=pdf`,
      defaultContentType: 'application/pdf',
    };
  }
  if (mimeType === 'application/vnd.google-apps.drawing') {
    return {
      url: `https://docs.google.com/drawings/d/${safeId}/export/pdf`,
      defaultContentType: 'application/pdf',
    };
  }
  if (mimeType === 'application/vnd.google-apps.spreadsheet') {
    return {
      url: `https://docs.google.com/spreadsheets/d/${safeId}/export?format=xlsx`,
      defaultContentType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  return {
    url: `https://drive.usercontent.google.com/download?id=${safeId}&export=download&confirm=t`,
    defaultContentType: 'application/octet-stream',
  };
}
