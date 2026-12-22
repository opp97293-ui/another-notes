export const DEFAULT_DRIVE_FOLDER_ID = '1jbO7_wGFFemQc22XMStWtw52A4Jiz_MH';
export const DEFAULT_DRIVE_FOLDER_URL =
  'https://drive.google.com/drive/folders/1jbO7_wGFFemQc22XMStWtw52A4Jiz_MH?usp=drive_link';

export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';

export type FileCategory = 'pdf' | 'document' | 'image' | 'archive' | 'other';
export type SearchMode = 'single' | 'multi';
export type SortOption = 'relevance' | 'name-asc' | 'name-desc' | 'date-desc' | 'size-desc';

export interface DriveRawItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  parents?: string[];
  webViewLink?: string;
  webContentLink?: string;
}

export interface IndexedDriveFolder {
  id: string;
  name: string;
  parentId: string | null;
  path: string;
  depth: number;
  directFileCount: number;
  totalFileCount: number;
  children: IndexedDriveFolder[];
}

export interface IndexedDriveFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  modifiedTime: string;
  parentId: string;
  folderPath: string;
  webViewLink?: string;
  webContentLink?: string;
  isGoogleWorkspaceDoc: boolean;
  extensionLabel: string;
  category: FileCategory;
  demoToken?: string;
  demoAllowDownload?: boolean;
}

export interface MatchedDriveFile {
  file: IndexedDriveFile;
  matchedTerms: string[];
  score: number;
}

export interface SearchTermStat {
  term: string;
  matchCount: number;
}

export interface FilterResult {
  matchedFiles: MatchedDriveFile[];
  matchedFolders: IndexedDriveFolder[];
  termStats: SearchTermStat[];
  parsedTerms: string[];
}

/**
 * Extracts a Google Drive folder ID from a full URL, query URL, or raw ID.
 */
export function extractDriveFolderId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Match /folders/<ID>
  const foldersMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (foldersMatch) {
    return foldersMatch[1];
  }

  // Match ?id=<ID> or &id=<ID>
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (idParamMatch) {
    return idParamMatch[1];
  }

  // Match raw folder ID (only valid Drive ID chars, no slashes or spaces)
  if (/^[a-zA-Z0-9_-]{10,80}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

/**
 * Classifies a MIME type and filename into a clean label and category.
 */
export function classifyDriveFile(
  name: string,
  mimeType: string
): {
  isGoogleWorkspaceDoc: boolean;
  extensionLabel: string;
  category: FileCategory;
} {
  if (mimeType === 'application/vnd.google-apps.document') {
    return { isGoogleWorkspaceDoc: true, extensionLabel: 'GDOC', category: 'document' };
  }
  if (mimeType === 'application/vnd.google-apps.spreadsheet') {
    return { isGoogleWorkspaceDoc: true, extensionLabel: 'GSHEET', category: 'document' };
  }
  if (mimeType === 'application/vnd.google-apps.presentation') {
    return { isGoogleWorkspaceDoc: true, extensionLabel: 'GSLIDES', category: 'document' };
  }
  if (mimeType === 'application/vnd.google-apps.drawing') {
    return { isGoogleWorkspaceDoc: true, extensionLabel: 'GDRAW', category: 'image' };
  }

  const extMatch = name.match(/\.([a-zA-Z0-9]{1,8})$/);
  const ext = extMatch ? extMatch[1].toUpperCase() : '';

  if (mimeType === 'application/pdf' || ext === 'PDF') {
    return { isGoogleWorkspaceDoc: false, extensionLabel: 'PDF', category: 'pdf' };
  }
  if (
    mimeType.startsWith('image/') ||
    ['PNG', 'JPG', 'JPEG', 'WEBP', 'GIF', 'SVG'].includes(ext)
  ) {
    return {
      isGoogleWorkspaceDoc: false,
      extensionLabel: ext || 'IMG',
      category: 'image',
    };
  }
  if (
    ['ZIP', 'RAR', '7Z', 'TAR', 'GZ'].includes(ext) ||
    mimeType.includes('zip') ||
    mimeType.includes('compressed') ||
    mimeType.includes('archive')
  ) {
    return {
      isGoogleWorkspaceDoc: false,
      extensionLabel: ext || 'ZIP',
      category: 'archive',
    };
  }
  if (
    [
      'DOC',
      'DOCX',
      'PPT',
      'PPTX',
      'XLS',
      'XLSX',
      'TXT',
      'MD',
      'CSV',
      'RTF',
      'ODT',
    ].includes(ext) ||
    mimeType.startsWith('text/') ||
    mimeType.includes('wordprocessingml') ||
    mimeType.includes('presentationml') ||
    mimeType.includes('spreadsheetml')
  ) {
    return {
      isGoogleWorkspaceDoc: false,
      extensionLabel: ext || 'DOC',
      category: 'document',
    };
  }

  return {
    isGoogleWorkspaceDoc: false,
    extensionLabel: ext || 'FILE',
    category: 'other',
  };
}

/**
 * Builds an indexed hierarchical folder tree and flat list of enriched files
 * strictly scoped to descendants of `rootFolderId`.
 */
export function buildDriveIndex(
  rootFolderId: string,
  rootFolderName: string,
  rawFolders: DriveRawItem[],
  rawFiles: DriveRawItem[]
): {
  tree: IndexedDriveFolder;
  files: IndexedDriveFile[];
  folderMap: Map<string, IndexedDriveFolder>;
} {
  const folderNodeMap = new Map<string, IndexedDriveFolder>();
  const rawFolderById = new Map<string, DriveRawItem>();

  for (const folder of rawFolders) {
    if (folder.id !== rootFolderId) {
      rawFolderById.set(folder.id, folder);
    }
  }

  const rootNode: IndexedDriveFolder = {
    id: rootFolderId,
    name: rootFolderName || 'Linked Drive Folder',
    parentId: null,
    path: rootFolderName || 'Linked Drive Folder',
    depth: 0,
    directFileCount: 0,
    totalFileCount: 0,
    children: [],
  };
  folderNodeMap.set(rootFolderId, rootNode);

  // Create nodes for folders reachable from rootFolderId
  const ensureFolderNode = (folderId: string, visited = new Set<string>()): IndexedDriveFolder | null => {
    if (folderNodeMap.has(folderId)) {
      return folderNodeMap.get(folderId)!;
    }
    if (visited.has(folderId)) return null;
    visited.add(folderId);

    const raw = rawFolderById.get(folderId);
    if (!raw) return null;

    const parentCandidate = (raw.parents || []).find(
      (pid) => pid === rootFolderId || rawFolderById.has(pid)
    );
    if (!parentCandidate) return null;

    const parentNode = ensureFolderNode(parentCandidate, visited);
    if (!parentNode) return null;

    const node: IndexedDriveFolder = {
      id: raw.id,
      name: raw.name,
      parentId: parentNode.id,
      path:
        parentNode.id === rootFolderId
          ? raw.name
          : `${parentNode.path} / ${raw.name}`,
      depth: parentNode.depth + 1,
      directFileCount: 0,
      totalFileCount: 0,
      children: [],
    };
    folderNodeMap.set(raw.id, node);
    parentNode.children.push(node);
    return node;
  };

  for (const folder of rawFolders) {
    ensureFolderNode(folder.id);
  }

  // Sort child folders alphabetically (case-insensitive)
  const sortChildren = (node: IndexedDriveFolder) => {
    node.children.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    for (const child of node.children) {
      sortChildren(child);
    }
  };
  sortChildren(rootNode);

  // Enrich files that belong to any folder inside the tree
  const files: IndexedDriveFile[] = [];
  const seenFileIds = new Set<string>();

  for (const rawFile of rawFiles) {
    if (rawFile.mimeType === DRIVE_FOLDER_MIME) continue;
    if (seenFileIds.has(rawFile.id)) continue;

    const matchingParentId = (rawFile.parents || []).find((pid) => folderNodeMap.has(pid));
    if (!matchingParentId) continue;

    seenFileIds.add(rawFile.id);
    const parentNode = folderNodeMap.get(matchingParentId)!;
    parentNode.directFileCount += 1;

    const classified = classifyDriveFile(rawFile.name, rawFile.mimeType);
    files.push({
      id: rawFile.id,
      name: rawFile.name,
      mimeType: rawFile.mimeType,
      sizeBytes: rawFile.size ? Number(rawFile.size) || 0 : 0,
      modifiedTime: rawFile.modifiedTime || '',
      parentId: matchingParentId,
      folderPath: matchingParentId === rootFolderId ? 'Root Folder' : parentNode.path,
      webViewLink: rawFile.webViewLink,
      webContentLink: rawFile.webContentLink,
      isGoogleWorkspaceDoc: classified.isGoogleWorkspaceDoc,
      extensionLabel: classified.extensionLabel,
      category: classified.category,
    });
  }

  // Compute recursive totalFileCount bottom-up
  const computeTotalCounts = (node: IndexedDriveFolder): number => {
    let total = node.directFileCount;
    for (const child of node.children) {
      total += computeTotalCounts(child);
    }
    node.totalFileCount = total;
    return total;
  };
  computeTotalCounts(rootNode);

  return { tree: rootNode, files, folderMap: folderNodeMap };
}

/**
 * Finds a folder node by ID inside the tree.
 */
export function findFolderNode(
  node: IndexedDriveFolder,
  targetId: string
): IndexedDriveFolder | null {
  if (node.id === targetId) return node;
  for (const child of node.children) {
    const found = findFolderNode(child, targetId);
    if (found) return found;
  }
  return null;
}

/**
 * Collects the selected folder ID and all of its descendant folder IDs.
 */
export function getSubtreeFolderIds(
  tree: IndexedDriveFolder,
  selectedFolderId: string
): Set<string> {
  const target = findFolderNode(tree, selectedFolderId) || tree;
  const ids = new Set<string>();
  const walk = (node: IndexedDriveFolder) => {
    ids.add(node.id);
    for (const child of node.children) {
      walk(child);
    }
  };
  walk(target);
  return ids;
}

/**
 * Collects all folders in DFS order (excluding root if desired).
 */
export function flattenFolders(
  node: IndexedDriveFolder,
  includeRoot = false
): IndexedDriveFolder[] {
  const list: IndexedDriveFolder[] = includeRoot ? [node] : [];
  for (const child of node.children) {
    list.push(child);
    list.push(...flattenFolders(child, false));
  }
  return list;
}

const COURSE_CODE_SCAN_REGEX = /[a-zA-Z]{2,}(?:[-_.\s]*\d{1,4})/g;

/**
 * Normalizes a string into lowercase alphanumeric word/number tokens.
 * Examples:
 * - "MHD-5 HM SP.pdf" -> ["mhd", "5", "hm", "sp", "pdf"]
 * - "mhd5" -> ["mhd", "5"]
 * - "MEG-04 2026-27" -> ["meg", "04", "2026", "27"]
 */
export function tokenizeForMatch(input: string): string[] {
  if (!input) return [];
  const collapsedDots = input
    .toLowerCase()
    .replace(/\b([a-z])\.(?=[a-z](?:\b|\.))/g, '$1');
  return collapsedDots.match(/[a-z]+|\d+/g) || [];
}

function splitSmartBatchSegment(segment: string): string[] {
  const trimmed = segment.trim();
  if (!trimmed) return [];

  const matches = Array.from(trimmed.matchAll(COURSE_CODE_SCAN_REGEX));
  if (matches.length >= 2) {
    // Only auto-split on spaces when the entire segment consists of course codes
    // (preserves qualifiers like "mhd 5 hm" as a single query)
    const remainder = trimmed
      .replace(COURSE_CODE_SCAN_REGEX, '')
      .replace(/[\s,&+/]+/g, '');
    if (remainder.length === 0) {
      return matches.map((m) => m[0].trim()).filter(Boolean);
    }
  }

  return [trimmed];
}

/**
 * Parses user search input into normalized query terms.
 * - In 'single' mode: if commas/newlines/semicolons exist, splits them as multiple codes;
 *   otherwise keeps the single query string intact.
 * - In 'multi' mode: splits on newlines, commas, semicolons, tabs (and spaces if splitBySpaces is true),
 *   plus smartly separates adjacent course codes (e.g. "mhd5 mhd6" or "mhd 5 mhd 6") while keeping
 *   code+qualifier phrases (e.g. "mhd 5 hm") intact.
 */
export function parseSearchQueries(
  rawQuery: string,
  mode: SearchMode,
  splitBySpaces = false
): string[] {
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];

  if (mode === 'single') {
    if (/[\n,;]/.test(trimmed)) {
      return deduplicateTerms(trimmed.split(/[\n,;]+/));
    }
    return [trimmed];
  }

  if (splitBySpaces) {
    return deduplicateTerms(trimmed.split(/[\s,;\t|]+/));
  }

  const hardSegments = trimmed.split(/[\n,;\t|]+/);
  const expanded = hardSegments.flatMap(splitSmartBatchSegment);
  return deduplicateTerms(expanded);
}

function deduplicateTerms(rawTerms: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const t of rawTerms) {
    const clean = t.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}

const DIGIT_TOKEN_REGEX = /^\d+$/;
const ALPHA_TOKEN_REGEX = /^[a-z]+$/;

function isDigitToken(tok: string): boolean {
  return DIGIT_TOKEN_REGEX.test(tok);
}

function isAlphaToken(tok: string): boolean {
  return ALPHA_TOKEN_REGEX.test(tok);
}

function digitsMatch(qNum: string, fNum: string): boolean {
  return isDigitToken(fNum) && Number(qNum) === Number(fNum);
}

/**
 * Checks whether `qTokens` contains an adjacent `[letters, digits]` course code pair
 * and verifies that pair appears adjacently inside `targetTokens` with exact numeric equality
 * (so "mhd5" / "mhd 5" matches "MHD-5" and "MHD-05", never "MHD 15" or "MHD 50").
 */
function matchTokenSequence(
  qTokens: string[],
  fileTokens: string[],
  pathTokens: string[]
): number {
  if (qTokens.length === 0) return 0;

  const combinedTokens = [...fileTokens, ...pathTokens];
  const hasAnyDigit = qTokens.some(isDigitToken);

  // Locate adjacent [alpha, digit] code pairs in query and require adjacent match in file/path
  const consumedQueryIndices = new Set<number>();
  let allPairsInFile = true;
  let exactZeroMatch = true;
  let startsAtZero = false;

  for (let qi = 0; qi < qTokens.length - 1; qi++) {
    const a = qTokens[qi];
    const b = qTokens[qi + 1];
    if (isAlphaToken(a) && isDigitToken(b)) {
      let pairFoundAt = -1;
      let pairInFile = false;

      for (let ti = 0; ti < combinedTokens.length - 1; ti++) {
        if (combinedTokens[ti] === a && digitsMatch(b, combinedTokens[ti + 1])) {
          pairFoundAt = ti;
          pairInFile = ti < fileTokens.length;
          if (ti === 0) startsAtZero = true;
          if (combinedTokens[ti + 1] !== b) exactZeroMatch = false;
          break;
        }
      }

      if (pairFoundAt === -1) {
        return 0;
      }

      if (!pairInFile) allPairsInFile = false;
      consumedQueryIndices.add(qi);
      consumedQueryIndices.add(qi + 1);
      qi += 1;
    }
  }

  // Match remaining individual query tokens (e.g. "hm", "em", "sp", "2026", or word-only queries)
  let allRemainingInFile = true;
  for (let qi = 0; qi < qTokens.length; qi++) {
    if (consumedQueryIndices.has(qi)) continue;
    const qTok = qTokens[qi];

    let foundInFile = false;
    let foundInCombined = false;

    if (isDigitToken(qTok)) {
      foundInFile = fileTokens.some((ft) => digitsMatch(qTok, ft));
      foundInCombined =
        foundInFile || pathTokens.some((pt) => digitsMatch(qTok, pt));
    } else if (hasAnyDigit) {
      // When the query already specifies a numeric code (e.g. "mhd5 hm"), require clean token match
      // (or prefix only on >= 3-letter words like "solv" -> "solved")
      const matchesToken = (tok: string) =>
        tok === qTok || (qTok.length >= 3 && tok.startsWith(qTok));
      foundInFile = fileTokens.some(matchesToken);
      foundInCombined = foundInFile || pathTokens.some(matchesToken);
    } else {
      // Pure word query (e.g. "ban", "assign", "guess"): allow substring matching inside tokens
      const matchesToken = (tok: string) => tok.includes(qTok);
      foundInFile = fileTokens.some(matchesToken);
      foundInCombined = foundInFile || pathTokens.some(matchesToken);
    }

    if (!foundInCombined) return 0;
    if (!foundInFile) allRemainingInFile = false;
  }

  if (consumedQueryIndices.size > 0) {
    // Code-pair match ranking
    if (allPairsInFile && allRemainingInFile) {
      if (startsAtZero && exactZeroMatch) return 96;
      if (startsAtZero) return 93;
      return exactZeroMatch ? 89 : 86;
    }
    return allPairsInFile ? 80 : 65;
  }

  // Non-code-pair token match (e.g. single number "183", "guess paper", "2026 em")
  return allRemainingInFile ? 72 : 45;
}

/**
 * Scores a file against a single query phrase.
 * Supports flexible code formatting ("mhd5", "mhd 5", "MHD-05") with strict numeric boundaries
 * so "mhd5" never falsely matches "MHD 15" or "MHD 50".
 * Returns 0 if not matched, or positive score (higher = stronger match).
 */
function scoreFileMatch(file: IndexedDriveFile, term: string): number {
  const lowerTerm = term.trim().toLowerCase();
  if (!lowerTerm) return 0;

  const lowerName = file.name.toLowerCase();
  const lowerPath = file.folderPath.toLowerCase();

  const dotIdx = lowerName.lastIndexOf('.');
  const stem = dotIdx > 0 ? lowerName.slice(0, dotIdx) : lowerName;

  // Exact filename stem match
  if (stem === lowerTerm || lowerName === lowerTerm) return 100;

  const qTokens = tokenizeForMatch(lowerTerm);
  const fileTokens = tokenizeForMatch(stem);
  const pathTokens = tokenizeForMatch(lowerPath);

  if (qTokens.length > 0) {
    const tokenScore = matchTokenSequence(qTokens, fileTokens, pathTokens);
    if (tokenScore > 0) {
      return tokenScore;
    }
    // If query contains digits, do NOT fall back to loose substring matching (prevents "mhd 5" -> "mhd 50")
    if (qTokens.some(isDigitToken)) {
      return 0;
    }
  }

  // Pure text fallback for punctuation/spacing variations without numbers
  if (lowerName.startsWith(lowerTerm)) return 85;
  if (lowerName.includes(lowerTerm)) return 70;
  if (lowerPath.includes(lowerTerm)) return 35;

  return 0;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildPatternForTerm(term: string): string | null {
  const trimmed = term.trim();
  if (trimmed.length < 2) return null;

  const qTokens = tokenizeForMatch(trimmed);
  if (qTokens.length >= 2 && qTokens.some(isDigitToken)) {
    // Highlight e.g. "MHD-5", "MHD 5", "MHD-05" for query "mhd5"
    const tokenPatterns = qTokens.map((tok) =>
      isDigitToken(tok) ? `0*${escapeRegex(String(Number(tok)))}(?!\\d)` : escapeRegex(tok)
    );
    return tokenPatterns.join('[-_.\\s]*');
  }

  if (qTokens.length === 1 && isDigitToken(qTokens[0])) {
    return `(?<!\\d)0*${escapeRegex(String(Number(qTokens[0])))}(?!\\d)`;
  }

  return escapeRegex(trimmed);
}

/**
 * Splits a filename into highlighted and non-highlighted segments for display.
 */
export function buildHighlightParts(
  name: string,
  terms: string[]
): Array<{ text: string; matched: boolean }> {
  if (!terms.length || !name) return [{ text: name, matched: false }];

  const patterns = Array.from(
    new Set(
      terms
        .flatMap((t) => {
          const whole = buildPatternForTerm(t);
          const subWords = t
            .split(/\s+/)
            .map((w) => buildPatternForTerm(w))
            .filter((p): p is string => Boolean(p));
          return whole ? [whole, ...subWords] : subWords;
        })
        .filter((p): p is string => Boolean(p))
    )
  ).sort((a, b) => b.length - a.length);

  if (patterns.length === 0) return [{ text: name, matched: false }];

  const regex = new RegExp(`(${patterns.join('|')})`, 'gi');
  const parts: Array<{ text: string; matched: boolean }> = [];
  let lastIndex = 0;

  for (const match of name.matchAll(regex)) {
    const idx = match.index ?? 0;
    const text = match[0];
    if (!text) continue;
    if (idx > lastIndex) {
      parts.push({ text: name.slice(lastIndex, idx), matched: false });
    }
    parts.push({ text, matched: true });
    lastIndex = idx + text.length;
  }

  if (lastIndex < name.length) {
    parts.push({ text: name.slice(lastIndex), matched: false });
  }

  return parts.length > 0 ? parts : [{ text: name, matched: false }];
}

/**
 * Filters and ranks files and subfolders within the selected folder subtree.
 * In multi-term queries (or multi-code mode), returns files matching ANY term (OR union)
 * along with per-term match statistics.
 */
export function filterAndRankDriveItems(
  files: IndexedDriveFile[],
  tree: IndexedDriveFolder,
  options: {
    selectedFolderId: string;
    query: string;
    mode: SearchMode;
    splitBySpaces?: boolean;
    categoryFilter?: FileCategory | 'all';
    sortBy?: SortOption;
  }
): FilterResult {
  const {
    selectedFolderId,
    query,
    mode,
    splitBySpaces = false,
    categoryFilter = 'all',
    sortBy = 'relevance',
  } = options;

  const allowedFolders = getSubtreeFolderIds(tree, selectedFolderId);
  const parsedTerms = parseSearchQueries(query, mode, splitBySpaces);

  const termMatchCounts = new Map<string, number>();
  for (const term of parsedTerms) {
    termMatchCounts.set(term, 0);
  }

  const scopedFiles = files.filter((file) => {
    if (!allowedFolders.has(file.parentId)) return false;
    if (categoryFilter !== 'all' && file.category !== categoryFilter) return false;
    return true;
  });

  const matchedFiles: MatchedDriveFile[] = [];

  if (parsedTerms.length === 0) {
    for (const file of scopedFiles) {
      matchedFiles.push({ file, matchedTerms: [], score: 1 });
    }
  } else {
    for (const file of scopedFiles) {
      const matchedTerms: string[] = [];
      let bestScore = 0;

      for (const term of parsedTerms) {
        const score = scoreFileMatch(file, term);
        if (score > 0) {
          matchedTerms.push(term);
          if (score > bestScore) bestScore = score;
          termMatchCounts.set(term, (termMatchCounts.get(term) || 0) + 1);
        }
      }

      if (matchedTerms.length > 0) {
        // Bonus if multiple codes match the same file
        const finalScore = bestScore + (matchedTerms.length - 1) * 10;
        matchedFiles.push({ file, matchedTerms, score: finalScore });
      }
    }
  }

  // Sort results
  matchedFiles.sort((a, b) => {
    if (sortBy === 'relevance' && parsedTerms.length > 0) {
      if (b.score !== a.score) return b.score - a.score;
    }
    if (sortBy === 'name-desc') {
      return b.file.name.localeCompare(a.file.name, undefined, { sensitivity: 'base' });
    }
    if (sortBy === 'date-desc') {
      return b.file.modifiedTime.localeCompare(a.file.modifiedTime);
    }
    if (sortBy === 'size-desc') {
      return b.file.sizeBytes - a.file.sizeBytes;
    }
    return a.file.name.localeCompare(b.file.name, undefined, { sensitivity: 'base' });
  });

  // Match subfolders inside the selected subtree when search terms exist
  const selectedRoot = findFolderNode(tree, selectedFolderId) || tree;
  const candidateFolders = flattenFolders(selectedRoot, false);
  const matchedFolders =
    parsedTerms.length === 0
      ? []
      : candidateFolders.filter((folder) => {
          const folderTokens = tokenizeForMatch(folder.name);
          return parsedTerms.some((term) => {
            const qToks = tokenizeForMatch(term);
            if (qToks.length > 0 && matchTokenSequence(qToks, folderTokens, []) > 0) {
              return true;
            }
            if (qToks.some(isDigitToken)) return false;
            return folder.name.toLowerCase().includes(term.toLowerCase());
          });
        });

  const termStats: SearchTermStat[] = parsedTerms.map((term) => ({
    term,
    matchCount: termMatchCounts.get(term) || 0,
  }));

  return {
    matchedFiles,
    matchedFolders,
    termStats,
    parsedTerms,
  };
}

/**
 * Returns the authenticated Google Drive download/export URL and clean filename.
 */
export function getDownloadConfig(file: IndexedDriveFile): {
  url: string;
  filename: string;
  isExport: boolean;
} {
  if (file.mimeType === 'application/vnd.google-apps.document') {
    const safeName = file.name.toLowerCase().endsWith('.pdf') ? file.name : `${file.name}.pdf`;
    return {
      url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=application/pdf&supportsAllDrives=true`,
      filename: safeName,
      isExport: true,
    };
  }
  if (file.mimeType === 'application/vnd.google-apps.presentation') {
    const safeName = file.name.toLowerCase().endsWith('.pdf') ? file.name : `${file.name}.pdf`;
    return {
      url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=application/pdf&supportsAllDrives=true`,
      filename: safeName,
      isExport: true,
    };
  }
  if (file.mimeType === 'application/vnd.google-apps.drawing') {
    const safeName = file.name.toLowerCase().endsWith('.pdf') ? file.name : `${file.name}.pdf`;
    return {
      url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=application/pdf&supportsAllDrives=true`,
      filename: safeName,
      isExport: true,
    };
  }
  if (file.mimeType === 'application/vnd.google-apps.spreadsheet') {
    const safeName = file.name.toLowerCase().endsWith('.xlsx') ? file.name : `${file.name}.xlsx`;
    return {
      url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=${encodeURIComponent('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}&supportsAllDrives=true`,
      filename: safeName,
      isExport: true,
    };
  }

  return {
    url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media&supportsAllDrives=true`,
    filename: file.name,
    isExport: false,
  };
}

export type PreviewKind = 'pdf' | 'image' | 'other';

/**
 * Determines how a Drive file should be previewed in-app.
 * PDFs and Google Docs/Slides/Drawings render via authenticated PDF blob;
 * images render directly; other formats show a download/Drive card.
 */
export function getPreviewCapability(file: IndexedDriveFile): PreviewKind {
  if (
    file.category === 'pdf' ||
    file.mimeType === 'application/vnd.google-apps.document' ||
    file.mimeType === 'application/vnd.google-apps.presentation' ||
    file.mimeType === 'application/vnd.google-apps.drawing'
  ) {
    return 'pdf';
  }
  if (file.category === 'image') {
    return 'image';
  }
  return 'other';
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value < 10 && idx > 0 ? value.toFixed(1) : Math.round(value)} ${units[idx]}`;
}

export function formatDriveDate(dateInput: string): string {
  if (!dateInput) return '—';
  // Preserve human-readable labels from public folder listings (e.g. "Dec 17", "2:30 PM")
  if (!/^\d{4}-\d{2}-\d{2}/.test(dateInput.trim())) {
    return dateInput;
  }
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return dateInput;
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
