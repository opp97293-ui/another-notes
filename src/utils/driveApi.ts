import JSZip from 'jszip';
import {
  DRIVE_FOLDER_MIME,
  buildDriveIndex,
  getDownloadConfig,
  getPreviewCapability,
  type DriveRawItem,
  type IndexedDriveFile,
  type IndexedDriveFolder,
} from './driveSearch';

export class DriveApiError extends Error {
  status: number;
  requiresAuth: boolean;
  isTeamAuthError: boolean;
  constructor(
    message: string,
    status: number,
    requiresAuth = false,
    isTeamAuthError = false
  ) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
    this.requiresAuth = requiresAuth;
    this.isTeamAuthError = isTeamAuthError;
  }
}

export interface IndexingProgress {
  foldersScanned: number;
  filesIndexed: number;
}

export interface DriveIndexResult {
  rootFolderId: string;
  rootFolderName: string;
  tree: IndexedDriveFolder;
  files: IndexedDriveFile[];
  folderMap: Map<string, IndexedDriveFolder>;
  indexedAt: number;
}

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const SHORTCUT_MIME = 'application/vnd.google-apps.shortcut';

async function driveFetchJson<T>(url: string, accessToken: string): Promise<T> {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    throw new DriveApiError(
      'Your Google session expired. Please sign in again to continue.',
      401,
      true
    );
  }

  if (!res.ok) {
    let detail = `Google Drive returned status ${res.status}.`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson?.error?.message) {
        detail = errJson.error.message;
      }
    } catch {
      // ignore parse failure
    }
    if (res.status === 404) {
      throw new DriveApiError(
        'Folder not found. Check that the Drive folder link is valid and shared with your Google account.',
        404
      );
    }
    if (res.status === 403) {
      throw new DriveApiError(
        `Access denied: ${detail}. Ensure your signed-in Google account has view access to this folder.`,
        403,
        true
      );
    }
    throw new DriveApiError(detail, res.status);
  }

  return (await res.json()) as T;
}

async function fetchPublicFolderChildren(
  folderId: string,
  teamToken?: string | null
): Promise<{
  folderId: string;
  folderName: string;
  items: DriveRawItem[];
}> {
  const headers: Record<string, string> = {};
  if (teamToken) {
    headers.Authorization = `Bearer ${teamToken}`;
  }
  const res = await fetch(
    `/api/public-drive/folder?id=${encodeURIComponent(folderId)}`,
    { headers }
  );

  if (!res.ok) {
    let message = `Unable to load public Drive folder (status ${res.status}).`;
    let requiresAuth = res.status === 401 || res.status === 403;
    let isTeamAuthError = false;
    try {
      const errBody = (await res.json()) as {
        error?: string;
        requiresAuth?: boolean;
        requiresTeamAuth?: boolean;
      };
      if (errBody.error) message = errBody.error;
      if (typeof errBody.requiresAuth === 'boolean') {
        requiresAuth = errBody.requiresAuth;
      }
      if (errBody.requiresTeamAuth) {
        isTeamAuthError = true;
        requiresAuth = false;
      }
    } catch {
      // ignore parse error
    }
    throw new DriveApiError(message, res.status, requiresAuth, isTeamAuthError);
  }

  return (await res.json()) as {
    folderId: string;
    folderName: string;
    items: DriveRawItem[];
  };
}

interface RawDriveFileResponse extends DriveRawItem {
  shortcutDetails?: {
    targetId?: string;
    targetMimeType?: string;
  };
}

async function indexPublicDriveFolderTree(
  folderIdInput: string,
  onProgress?: (progress: IndexingProgress) => void,
  teamToken?: string | null
): Promise<DriveIndexResult> {
  const rootMeta = await fetchPublicFolderChildren(folderIdInput, teamToken);
  const rootFolderId = rootMeta.folderId || folderIdInput;
  const rootFolderName = rootMeta.folderName || 'Linked Drive Folder';

  const rawFolders: DriveRawItem[] = [];
  const rawFiles: DriveRawItem[] = [];
  const visitedFolderIds = new Set<string>([rootFolderId]);
  const queue: string[] = [];
  let foldersScanned = 1;

  const processItems = (parentId: string, items: DriveRawItem[]): string[] => {
    const discoveredSubfolders: string[] = [];
    for (const item of items) {
      const mergedParents = Array.from(
        new Set([parentId, ...(item.parents || [])])
      );
      if (item.mimeType === DRIVE_FOLDER_MIME) {
        if (!visitedFolderIds.has(item.id)) {
          visitedFolderIds.add(item.id);
          rawFolders.push({ ...item, parents: mergedParents });
          discoveredSubfolders.push(item.id);
        }
      } else {
        rawFiles.push({ ...item, parents: mergedParents });
      }
    }
    return discoveredSubfolders;
  };

  queue.push(...processItems(rootFolderId, rootMeta.items));
  onProgress?.({ foldersScanned, filesIndexed: rawFiles.length });

  while (queue.length > 0) {
    const batch = queue.splice(0, 6);
    const results = await Promise.all(
      batch.map(async (subId) => {
        const subData = await fetchPublicFolderChildren(subId, teamToken);
        const childIds = processItems(subId, subData.items);
        foldersScanned += 1;
        onProgress?.({ foldersScanned, filesIndexed: rawFiles.length });
        return childIds;
      })
    );
    for (const childIds of results) {
      queue.push(...childIds);
    }
  }

  const { tree, files, folderMap } = buildDriveIndex(
    rootFolderId,
    rootFolderName,
    rawFolders,
    rawFiles
  );

  return {
    rootFolderId,
    rootFolderName,
    tree,
    files,
    folderMap,
    indexedAt: Date.now(),
  };
}

/**
 * Recursively crawls a Google Drive folder using either authenticated Drive API v3
 * (when `accessToken` is provided) or the public "Anyone with the link" endpoint (`accessToken === null`).
 */
export async function indexDriveFolderTree(
  folderIdInput: string,
  accessToken: string | null,
  onProgress?: (progress: IndexingProgress) => void,
  teamToken?: string | null
): Promise<DriveIndexResult> {
  if (!accessToken) {
    return indexPublicDriveFolderTree(folderIdInput, onProgress, teamToken);
  }

  // 1. Fetch root folder metadata (and resolve if it's a shortcut)
  const rootFields = encodeURIComponent('id,name,mimeType,shortcutDetails');
  let rootMeta = await driveFetchJson<RawDriveFileResponse>(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(folderIdInput)}?fields=${rootFields}&supportsAllDrives=true`,
    accessToken
  );

  if (
    rootMeta.mimeType === SHORTCUT_MIME &&
    rootMeta.shortcutDetails?.targetId
  ) {
    rootMeta = await driveFetchJson<RawDriveFileResponse>(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(rootMeta.shortcutDetails.targetId)}?fields=${rootFields}&supportsAllDrives=true`,
      accessToken
    );
  }

  if (rootMeta.mimeType !== DRIVE_FOLDER_MIME) {
    throw new DriveApiError(
      'The provided Google Drive link points to a file, not a folder. Please paste a Drive folder link.',
      400
    );
  }

  const rootFolderId = rootMeta.id;
  const rootFolderName = rootMeta.name || 'Linked Drive Folder';

  const rawFolders: DriveRawItem[] = [];
  const rawFiles: DriveRawItem[] = [];
  const visitedFolderIds = new Set<string>([rootFolderId]);
  const queue: string[] = [rootFolderId];
  let foldersScanned = 0;

  const listFields = encodeURIComponent(
    'nextPageToken,files(id,name,mimeType,size,modifiedTime,parents,webViewLink,webContentLink,shortcutDetails)'
  );

  const fetchFolderChildren = async (folderId: string): Promise<string[]> => {
    const discoveredSubfolders: string[] = [];
    const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
    let pageToken: string | undefined;

    do {
      const pageParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
      const url = `${DRIVE_API_BASE}/files?q=${q}&fields=${listFields}&pageSize=1000&corpora=allDrives&supportsAllDrives=true&includeItemsFromAllDrives=true${pageParam}`;

      const data = await driveFetchJson<{
        nextPageToken?: string;
        files?: RawDriveFileResponse[];
      }>(url, accessToken);

      const items = data.files || [];
      for (const item of items) {
        const mergedParents = Array.from(
          new Set([folderId, ...(item.parents || [])])
        );

        // Resolve shortcut items to their target ID while keeping the current parent linkage
        if (item.mimeType === SHORTCUT_MIME && item.shortcutDetails?.targetId) {
          const targetMime = item.shortcutDetails.targetMimeType || item.mimeType;
          const resolved: DriveRawItem = {
            ...item,
            id: item.shortcutDetails.targetId,
            mimeType: targetMime,
            parents: mergedParents,
          };
          if (targetMime === DRIVE_FOLDER_MIME) {
            if (!visitedFolderIds.has(resolved.id)) {
              visitedFolderIds.add(resolved.id);
              rawFolders.push(resolved);
              discoveredSubfolders.push(resolved.id);
            }
          } else {
            rawFiles.push(resolved);
          }
          continue;
        }

        if (item.mimeType === DRIVE_FOLDER_MIME) {
          if (!visitedFolderIds.has(item.id)) {
            visitedFolderIds.add(item.id);
            rawFolders.push({ ...item, parents: mergedParents });
            discoveredSubfolders.push(item.id);
          }
        } else {
          rawFiles.push({ ...item, parents: mergedParents });
        }
      }

      pageToken = data.nextPageToken;
    } while (pageToken);

    return discoveredSubfolders;
  };

  while (queue.length > 0) {
    // Process up to 6 folders concurrently using single-parent queries (more reliable than OR queries across shared folders)
    const batch = queue.splice(0, 6);
    const results = await Promise.all(
      batch.map(async (folderId) => {
        const children = await fetchFolderChildren(folderId);
        foldersScanned += 1;
        onProgress?.({
          foldersScanned,
          filesIndexed: rawFiles.length,
        });
        return children;
      })
    );

    for (const children of results) {
      queue.push(...children);
    }
  }

  const { tree, files, folderMap } = buildDriveIndex(
    rootFolderId,
    rootFolderName,
    rawFolders,
    rawFiles
  );

  return {
    rootFolderId,
    rootFolderName,
    tree,
    files,
    folderMap,
    indexedAt: Date.now(),
  };
}

// Bounded in-memory blob cache for instant repeat downloads & ZIP packaging within the current session
const blobMemoryCache = new Map<string, { blob: Blob; filename: string }>();
const MAX_CACHED_BLOBS = 24;

function getCachedBlob(fileId: string) {
  const entry = blobMemoryCache.get(fileId);
  if (!entry) return null;
  // Refresh LRU order
  blobMemoryCache.delete(fileId);
  blobMemoryCache.set(fileId, entry);
  return entry;
}

function setCachedBlob(fileId: string, entry: { blob: Blob; filename: string }) {
  if (blobMemoryCache.has(fileId)) {
    blobMemoryCache.delete(fileId);
  } else if (blobMemoryCache.size >= MAX_CACHED_BLOBS) {
    const oldestKey = blobMemoryCache.keys().next().value;
    if (oldestKey) blobMemoryCache.delete(oldestKey);
  }
  blobMemoryCache.set(fileId, entry);
}

async function fetchDriveFileBlob(
  file: IndexedDriveFile,
  accessToken: string | null
): Promise<{ blob: Blob; filename: string }> {
  const cacheKey = file.demoToken ? `demo:${file.demoToken}` : file.id;
  const cached = getCachedBlob(cacheKey);
  if (cached) return cached;

  const { url, filename } = getDownloadConfig(file);
  const resolvedFilename = file.demoToken
    ? `DEMO_${filename.replace(/\.[^.]+$/, '')}.pdf`
    : filename;

  const res = file.demoToken
    ? await fetch(`/api/demo-pdf?token=${encodeURIComponent(file.demoToken)}`)
    : accessToken
    ? await fetch(url, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      })
    : await fetch(
        `/api/public-drive/download?id=${encodeURIComponent(file.id)}&mimeType=${encodeURIComponent(file.mimeType)}`
      );

  if (res.status === 401) {
    throw new DriveApiError(
      'Your Google session expired. Please reconnect Google Drive to download.',
      401,
      true
    );
  }

  if (!res.ok) {
    let message = `Failed to download "${file.name}" (status ${res.status}).`;
    let requiresAuth = res.status === 403;
    if (!accessToken || file.demoToken) {
      try {
        const errBody = (await res.json()) as {
          error?: string;
          requiresAuth?: boolean;
        };
        if (errBody.error) message = errBody.error;
        if (typeof errBody.requiresAuth === 'boolean') {
          requiresAuth = errBody.requiresAuth;
        }
      } catch {
        // ignore parse failure
      }
    }
    throw new DriveApiError(message, res.status, requiresAuth);
  }

  const blob = await res.blob();
  const entry = { blob, filename: resolvedFilename };
  // Cache files up to 25 MB to keep browser memory light
  if (blob.size <= 25 * 1024 * 1024) {
    setCachedBlob(cacheKey, entry);
  }
  return entry;
}

function triggerBrowserBlobDownload(blob: Blob, filename: string) {
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
}

/**
 * Downloads a single Drive file (or exports a Google Doc/Sheet/Slide) directly in the browser.
 */
export async function downloadSingleDriveFile(
  file: IndexedDriveFile,
  accessToken: string | null
): Promise<void> {
  if (file.demoToken && !file.demoAllowDownload) {
    throw new DriveApiError(
      'Download is disabled for this demo sample. Use Preview Demo to inspect the sample pages.',
      403,
      false
    );
  }
  const { blob, filename } = await fetchDriveFileBlob(file, accessToken);
  triggerBrowserBlobDownload(blob, filename);
}

/**
 * Fetches and normalizes a Drive file Blob for in-app PDF or image preview.
 * Populates the session blob cache so subsequent downloads are instantaneous.
 */
export async function fetchDriveFilePreviewBlob(
  file: IndexedDriveFile,
  accessToken: string | null
): Promise<{ blob: Blob; filename: string; previewKind: 'pdf' | 'image' | 'other' }> {
  const previewKind = getPreviewCapability(file);
  const { blob, filename } = await fetchDriveFileBlob(file, accessToken);

  if (previewKind === 'pdf' && blob.type !== 'application/pdf') {
    return {
      blob: new Blob([blob], { type: 'application/pdf' }),
      filename,
      previewKind,
    };
  }

  return { blob, filename, previewKind };
}

/**
 * Downloads multiple selected/matched files in parallel (up to 5 concurrent fetches)
 * and triggers browser file downloads sequentially with safe staggering so browsers
 * don't drop or block rapid multi-file downloads.
 */
export async function downloadDriveFilesIndividually(
  files: IndexedDriveFile[],
  accessToken: string | null,
  onProgress?: (completed: number, total: number, currentName: string) => void,
  staggerMs = 180
): Promise<void> {
  if (files.length === 0) return;

  // Pre-fetch blobs in parallel (up to 4) while triggering downloads cleanly in order
  const concurrency = Math.min(4, files.length);
  const results = new Array<{ blob: Blob; filename: string } | undefined>(files.length);
  let fetchCursor = 0;

  // Start workers
  let nextToTrigger = 0;
  let triggerChain = Promise.resolve();

  const scheduleTriggers = () => {
    triggerChain = triggerChain.then(async () => {
      while (nextToTrigger < files.length && results[nextToTrigger]) {
        const idx = nextToTrigger++;
        const entry = results[idx]!;
        triggerBrowserBlobDownload(entry.blob, entry.filename);
        onProgress?.(idx + 1, files.length, files[idx].name);
        if (nextToTrigger < files.length) {
          await new Promise((r) => setTimeout(r, staggerMs));
        }
      }
    });
  };

  const worker = async () => {
    while (fetchCursor < files.length) {
      const idx = fetchCursor++;
      results[idx] = await fetchDriveFileBlob(files[idx], accessToken);
      scheduleTriggers();
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  scheduleTriggers();
  await triggerChain;
}

/**
 * Bundles multiple Drive files into a single ZIP archive using 6x parallel fetching
 * and zero-overhead STORE packaging (ideal for PDFs/Office docs/images).
 */
export async function downloadDriveFilesAsZip(
  files: IndexedDriveFile[],
  accessToken: string | null,
  zipBaseName: string,
  onProgress?: (completed: number, total: number, currentName: string) => void
): Promise<void> {
  const zip = new JSZip();
  const usedPaths = new Set<string>();
  let completed = 0;

  const concurrency = Math.min(6, files.length);
  let cursor = 0;

  const worker = async () => {
    while (cursor < files.length) {
      const idx = cursor++;
      const file = files[idx];
      const { blob, filename } = await fetchDriveFileBlob(file, accessToken);

      const folderSegment =
        file.folderPath && file.folderPath !== 'Root Folder'
          ? `${file.folderPath.replace(/\s*\/\s*/g, '/')}/`
          : '';
      let archivePath = `${folderSegment}${filename}`;

      // Deduplicate identical archive paths
      if (usedPaths.has(archivePath)) {
        const dotIdx = filename.lastIndexOf('.');
        const stem = dotIdx > 0 ? filename.slice(0, dotIdx) : filename;
        const ext = dotIdx > 0 ? filename.slice(dotIdx) : '';
        let suffix = 1;
        while (usedPaths.has(`${folderSegment}${stem} (${suffix})${ext}`)) {
          suffix += 1;
        }
        archivePath = `${folderSegment}${stem} (${suffix})${ext}`;
      }
      usedPaths.add(archivePath);
      zip.file(archivePath, blob);

      completed += 1;
      onProgress?.(completed, files.length, file.name);
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'STORE',
  });
  const safeZipName = `${zipBaseName.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'drive_files'}.zip`;
  triggerBrowserBlobDownload(zipBlob, safeZipName);
}
