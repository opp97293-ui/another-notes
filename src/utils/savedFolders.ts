import {
  DEFAULT_DRIVE_FOLDER_ID,
  DEFAULT_DRIVE_FOLDER_URL,
  extractDriveFolderId,
  type IndexedDriveFile,
  type IndexedDriveFolder,
} from './driveSearch';

export interface SavedDriveLink {
  folderId: string;
  url: string;
  label: string;
  addedAt: number;
  lastSyncedAt?: number;
  fileCount?: number;
}

export interface SerializedDriveIndex {
  rootFolderId: string;
  rootFolderName: string;
  tree: IndexedDriveFolder;
  files: IndexedDriveFile[];
  indexedAt: number;
}

const SAVED_LINKS_KEY = 'drivevault_saved_links_v1';
const ACTIVE_FOLDER_KEY = 'drivevault_active_folder_v1';
const INDEX_CACHE_PREFIX = 'drivevault_index_cache_v1_';

export function getDefaultSavedLink(): SavedDriveLink {
  return {
    folderId: DEFAULT_DRIVE_FOLDER_ID,
    url: DEFAULT_DRIVE_FOLDER_URL,
    label: 'Assignment July 2026',
    addedAt: 0,
  };
}

export function loadSavedDriveLinks(storage?: Storage): SavedDriveLink[] {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return [getDefaultSavedLink()];

  try {
    const raw = store.getItem(SAVED_LINKS_KEY);
    if (!raw) return [getDefaultSavedLink()];
    const parsed = JSON.parse(raw) as SavedDriveLink[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [getDefaultSavedLink()];
    }
    return parsed.filter(
      (item) =>
        item &&
        typeof item.folderId === 'string' &&
        typeof item.url === 'string' &&
        typeof item.label === 'string'
    );
  } catch {
    return [getDefaultSavedLink()];
  }
}

export function persistSavedDriveLinks(
  links: SavedDriveLink[],
  storage?: Storage
): void {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(SAVED_LINKS_KEY, JSON.stringify(links));
  } catch {
    // Ignore storage quota errors
  }
}

export function addSavedDriveLink(
  existing: SavedDriveLink[],
  urlInput: string,
  customLabel?: string
): {
  links: SavedDriveLink[];
  targetLink: SavedDriveLink | null;
  error: string | null;
  alreadyExists: boolean;
} {
  const folderId = extractDriveFolderId(urlInput);
  if (!folderId) {
    return {
      links: existing,
      targetLink: null,
      error: 'Enter a valid Google Drive folder URL or folder ID.',
      alreadyExists: false,
    };
  }

  const trimmedUrl = urlInput.trim();
  const normalizedUrl = trimmedUrl.startsWith('http')
    ? trimmedUrl
    : `https://drive.google.com/drive/folders/${folderId}`;
  const cleanLabel = customLabel?.trim();

  const found = existing.find((item) => item.folderId === folderId);
  if (found) {
    const updated = cleanLabel
      ? existing.map((item) =>
          item.folderId === folderId ? { ...item, label: cleanLabel } : item
        )
      : existing;
    return {
      links: updated,
      targetLink: updated.find((item) => item.folderId === folderId) || found,
      error: null,
      alreadyExists: true,
    };
  }

  const newLink: SavedDriveLink = {
    folderId,
    url: normalizedUrl,
    label: cleanLabel || `Drive Folder (${folderId.slice(0, 6)}...)`,
    addedAt: Date.now(),
  };

  return {
    links: [newLink, ...existing],
    targetLink: newLink,
    error: null,
    alreadyExists: false,
  };
}

export function removeSavedDriveLink(
  existing: SavedDriveLink[],
  folderId: string
): SavedDriveLink[] {
  const next = existing.filter((item) => item.folderId !== folderId);
  return next.length > 0 ? next : [getDefaultSavedLink()];
}

export function updateSavedDriveLinkMeta(
  existing: SavedDriveLink[],
  folderId: string,
  patch: Partial<Pick<SavedDriveLink, 'label' | 'lastSyncedAt' | 'fileCount'>>
): SavedDriveLink[] {
  return existing.map((item) =>
    item.folderId === folderId ? { ...item, ...patch } : item
  );
}

export function loadActiveFolderUrl(storage?: Storage): string {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return DEFAULT_DRIVE_FOLDER_URL;
  try {
    return store.getItem(ACTIVE_FOLDER_KEY) || DEFAULT_DRIVE_FOLDER_URL;
  } catch {
    return DEFAULT_DRIVE_FOLDER_URL;
  }
}

export function persistActiveFolderUrl(url: string, storage?: Storage): void {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(ACTIVE_FOLDER_KEY, url);
  } catch {
    // Ignore storage quota errors
  }
}

export function buildFolderMapFromTree(
  tree: IndexedDriveFolder
): Map<string, IndexedDriveFolder> {
  const map = new Map<string, IndexedDriveFolder>();
  const walk = (node: IndexedDriveFolder) => {
    map.set(node.id, node);
    for (const child of node.children) {
      walk(child);
    }
  };
  walk(tree);
  return map;
}

export function saveCachedDriveIndex(
  folderId: string,
  data: SerializedDriveIndex,
  storage?: Storage
): void {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(`${INDEX_CACHE_PREFIX}${folderId}`, JSON.stringify(data));
  } catch {
    // Ignore quota exceeded for very large folders
  }
}

export function loadCachedDriveIndex(
  folderId: string,
  storage?: Storage
): (SerializedDriveIndex & { folderMap: Map<string, IndexedDriveFolder> }) | null {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return null;
  try {
    const raw = store.getItem(`${INDEX_CACHE_PREFIX}${folderId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SerializedDriveIndex;
    if (!parsed || !parsed.tree || !Array.isArray(parsed.files)) return null;
    return {
      ...parsed,
      folderMap: buildFolderMapFromTree(parsed.tree),
    };
  } catch {
    return null;
  }
}

export function clearAllCachedDriveIndexes(storage?: Storage): void {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key && key.startsWith(INDEX_CACHE_PREFIX)) {
        keysToDelete.push(key);
      }
    }
    for (const key of keysToDelete) {
      store.removeItem(key);
    }
  } catch {
    // Ignore
  }
}

const STUDENT_DOMAIN_KEY = 'drivevault_student_domain_v1';

export function normalizeStudentBaseUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  try {
    const withScheme =
      trimmed.startsWith('http://') || trimmed.startsWith('https://')
        ? trimmed
        : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, ''));
  } catch {
    return '';
  }
}

export function loadSavedStudentDomain(storage?: Storage): string {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return '';
  try {
    return store.getItem(STUDENT_DOMAIN_KEY) || '';
  } catch {
    return '';
  }
}

export function persistSavedStudentDomain(value: string, storage?: Storage): void {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;
  try {
    const clean = value.trim();
    if (!clean) {
      store.removeItem(STUDENT_DOMAIN_KEY);
    } else {
      store.setItem(STUDENT_DOMAIN_KEY, clean);
    }
  } catch {
    // Ignore
  }
}

