import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  RefreshCw,
  LogOut,
  AlertCircle,
  Loader2,
  FolderOpen,
  ExternalLink,
  LogIn,
  X,
  Lock,
  History,
  Megaphone,
} from 'lucide-react';
import {
  DEFAULT_DRIVE_FOLDER_URL,
  extractDriveFolderId,
  filterAndRankDriveItems,
  findFolderNode,
  getSubtreeFolderIds,
  type FileCategory,
  type IndexedDriveFile,
  type SearchMode,
  type SortOption,
} from '../utils/driveSearch';
import {
  DriveApiError,
  downloadDriveFilesAsZip,
  downloadDriveFilesIndividually,
  downloadSingleDriveFile,
  indexDriveFolderTree,
  type DriveIndexResult,
  type IndexingProgress,
} from '../utils/driveApi';
import {
  addSavedDriveLink,
  loadCachedDriveIndex,
  loadSavedDriveLinks,
  persistActiveFolderUrl,
  persistSavedDriveLinks,
  removeSavedDriveLink,
  saveCachedDriveIndex,
  updateSavedDriveLinkMeta,
  type SavedDriveLink,
} from '../utils/savedFolders';
import {
  loadLinkHistory,
  mergeLinkHistories,
  persistLinkHistory,
  recordLinkCopy,
  removeHistoryLink,
  togglePinHistoryLink,
  upsertHistoryLink,
  type LinkHistoryItem,
} from '../utils/linkHistory';
import {
  loadMarketingConfig,
  mergeMarketingConfigs,
  persistMarketingConfig,
  type MarketingConfig,
} from '../utils/marketingConfig';
import type { FormattedAuthNotice } from '../utils/authErrors';
import { FolderTreeSidebar } from './FolderTreeSidebar';
import { SearchToolbar } from './SearchToolbar';
import { FileResultsTable } from './FileResultsTable';
import { PdfPreviewDrawer } from './PdfPreviewDrawer';
import { ShareLinkModal } from './ShareLinkModal';
import { TopSubjectLinksBar } from './TopSubjectLinksBar';
import { LinkHistoryDrawer } from './LinkHistoryDrawer';
import { MarketingSettingsModal } from './MarketingSettingsModal';

interface AuthenticatedWorkspaceProps {
  teamUsername: string;
  teamToken: string;
  defaultStudentBaseUrl: string;
  shortenerConfigured: boolean;
  onLockTeamPanel: () => void;
  onTeamSessionExpired: (message: string) => void;
  user: User | null;
  accessToken: string | null;
  initialFolderUrl: string;
  onActiveFolderChange: (url: string) => void;
  onSignIn: () => Promise<string | null>;
  isSigningIn: boolean;
  authNotice: FormattedAuthNotice | null;
  onDismissAuthNotice: () => void;
  onSignOut: () => void;
  onSessionExpired: (message: string) => void;
}

export const AuthenticatedWorkspace: React.FC<AuthenticatedWorkspaceProps> = ({
  teamUsername,
  teamToken,
  defaultStudentBaseUrl,
  shortenerConfigured,
  onLockTeamPanel,
  onTeamSessionExpired,
  user,
  accessToken,
  initialFolderUrl,
  onActiveFolderChange,
  onSignIn,
  isSigningIn,
  authNotice,
  onDismissAuthNotice,
  onSignOut,
  onSessionExpired,
}) => {
  const [savedLinks, setSavedLinks] = useState<SavedDriveLink[]>(() => {
    const loaded = loadSavedDriveLinks();
    const initialId = extractDriveFolderId(initialFolderUrl);
    if (initialId && !loaded.some((l) => l.folderId === initialId)) {
      const added = addSavedDriveLink(loaded, initialFolderUrl);
      persistSavedDriveLinks(added.links);
      return added.links;
    }
    return loaded;
  });
  const [activeFolderUrl, setActiveFolderUrl] = useState(
    initialFolderUrl || DEFAULT_DRIVE_FOLDER_URL
  );
  const [indexData, setIndexData] = useState<DriveIndexResult | null>(null);
  const [isIndexing, setIsIndexing] = useState(false);
  const [indexProgress, setIndexProgress] = useState<IndexingProgress>({
    foldersScanned: 0,
    filesIndexed: 0,
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [requiresAuthError, setRequiresAuthError] = useState(false);

  // Search & Filter State
  const [selectedFolderId, setSelectedFolderId] = useState<string>('');
  const [query, setQuery] = useState('');
  const [searchMode, setSearchMode] = useState<SearchMode>('single');
  const [splitBySpaces, setSplitBySpaces] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<FileCategory | 'all'>('all');
  const [sortBy, setSortBy] = useState<SortOption>('relevance');

  // Selection & Download State
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(() => new Set());
  const [downloadingFileIds, setDownloadingFileIds] = useState<Set<string>>(() => new Set());
  const [downloadedFileIds, setDownloadedFileIds] = useState<Set<string>>(() => new Set());
  const [previewFileId, setPreviewFileId] = useState<string | null>(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isHistoryDrawerOpen, setIsHistoryDrawerOpen] = useState(false);
  const [isMarketingModalOpen, setIsMarketingModalOpen] = useState(false);
  const [linkHistory, setLinkHistory] = useState<LinkHistoryItem[]>(() =>
    loadLinkHistory()
  );
  const [marketingConfig, setMarketingConfig] = useState<MarketingConfig>(() =>
    loadMarketingConfig()
  );
  const [batchProgress, setBatchProgress] = useState<{
    active: boolean;
    mode: 'files' | 'zip';
    completed: number;
    total: number;
    currentName: string;
  } | null>(null);

  const loadFolder = useCallback(
    async (
      targetUrlOrId: string,
      options: { forceNetwork?: boolean; explicitToken?: string | null } = {}
    ) => {
      const { forceNetwork = false, explicitToken } = options;
      const folderId = extractDriveFolderId(targetUrlOrId);
      if (!folderId) {
        setErrorMsg(
          'Invalid Google Drive folder link. Paste a valid folder URL like https://drive.google.com/drive/folders/...'
        );
        setRequiresAuthError(false);
        setIsIndexing(false);
        return;
      }

      setErrorMsg(null);
      setRequiresAuthError(false);
      setSelectedFileIds(new Set());

      // 1. Instant load from local cache if available (0ms UX across reload & link switching)
      const cached = loadCachedDriveIndex(folderId);
      if (cached) {
        setIndexData(cached);
        setSelectedFolderId(cached.rootFolderId);
      }

      // Skip redundant crawl when switching back to a recently cached folder (< 10 mins) unless forced
      const cacheAgeMs = cached ? Date.now() - cached.indexedAt : Infinity;
      if (!forceNetwork && cached && cacheAgeMs < 10 * 60 * 1000 && cached.files.length > 0) {
        setIsIndexing(false);
        return;
      }

      const tokenToUse = explicitToken !== undefined ? explicitToken : accessToken;

      setIsIndexing(true);
      setIndexProgress({ foldersScanned: 0, filesIndexed: 0 });

      try {
        const result = await indexDriveFolderTree(
          folderId,
          tokenToUse,
          (progress) => setIndexProgress(progress),
          teamToken
        );
        setIndexData(result);
        setSelectedFolderId(result.rootFolderId);

        saveCachedDriveIndex(folderId, {
          rootFolderId: result.rootFolderId,
          rootFolderName: result.rootFolderName,
          tree: result.tree,
          files: result.files,
          indexedAt: result.indexedAt,
        });

        setSavedLinks((prev) => {
          const existing = prev.find((l) => l.folderId === folderId);
          const shouldUpdateLabel =
            !existing ||
            existing.label.startsWith('Drive Folder (') ||
            existing.folderId === result.rootFolderId;
          const next = updateSavedDriveLinkMeta(prev, folderId, {
            ...(shouldUpdateLabel && existing?.label.startsWith('Drive Folder (')
              ? { label: result.rootFolderName }
              : {}),
            fileCount: result.files.length,
            lastSyncedAt: result.indexedAt,
          });
          persistSavedDriveLinks(next);
          return next;
        });
      } catch (err) {
        if (err instanceof DriveApiError && err.isTeamAuthError) {
          onTeamSessionExpired(err.message);
          return;
        }
        if (err instanceof DriveApiError && err.status === 401) {
          onSessionExpired(err.message);
          return;
        }
        if (err instanceof DriveApiError && err.requiresAuth) {
          setRequiresAuthError(true);
        }
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to load this Google Drive folder.'
        );
      } finally {
        setIsIndexing(false);
      }
    },
    [accessToken, onSessionExpired, onTeamSessionExpired, teamToken]
  );

  // Initial load on mount (or when activeFolderUrl changes)
  useEffect(() => {
    persistActiveFolderUrl(activeFolderUrl);
    onActiveFolderChange(activeFolderUrl);
    loadFolder(activeFolderUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFolderUrl]);

  // If user just signed in with a fresh token, reload if current index failed or is empty
  useEffect(() => {
    if (accessToken && (requiresAuthError || !indexData || indexData.files.length === 0)) {
      loadFolder(activeFolderUrl, { forceNetwork: true, explicitToken: accessToken });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  // Sync link history with shared server registry on unlock
  useEffect(() => {
    if (!teamToken) return;
    let cancelled = false;

    const syncHistory = async () => {
      try {
        const res = await fetch('/api/links', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${teamToken}`,
          },
          body: JSON.stringify({
            action: 'sync',
            items: loadLinkHistory(),
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { items?: LinkHistoryItem[] };
        if (cancelled || !Array.isArray(data.items)) return;

        setLinkHistory((prev) => {
          const merged = mergeLinkHistories(prev, data.items || []);
          persistLinkHistory(merged);
          return merged;
        });
      } catch {
        // Offline / localStorage fallback remains active
      }
    };

    void syncHistory();
    return () => {
      cancelled = true;
    };
  }, [teamToken]);

  // Load/sync Admin Marketing Settings on unlock
  useEffect(() => {
    if (!teamToken) return;
    let cancelled = false;

    const loadServerMarketing = async () => {
      try {
        const res = await fetch('/api/marketing');
        if (!res.ok) return;
        const data = (await res.json()) as { config?: MarketingConfig };
        if (cancelled || !data.config) return;

        setMarketingConfig((prev) => {
          const merged = mergeMarketingConfigs(prev, data.config);
          persistMarketingConfig(merged);
          // Push locally saved settings up if local is newer than server memory
          if (prev.updatedAt > (data.config?.updatedAt ?? 0)) {
            void fetch('/api/marketing', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${teamToken}`,
              },
              body: JSON.stringify({ config: merged }),
            });
          }
          return merged;
        });
      } catch {
        // Offline localStorage config remains active
      }
    };

    void loadServerMarketing();
    return () => {
      cancelled = true;
    };
  }, [teamToken]);

  const handleSaveMarketingConfig = useCallback(
    async (next: MarketingConfig): Promise<boolean> => {
      setMarketingConfig(next);
      persistMarketingConfig(next);
      if (!teamToken) return false;
      try {
        const res = await fetch('/api/marketing', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${teamToken}`,
          },
          body: JSON.stringify({ config: next }),
        });
        if (!res.ok) return false;
        const data = (await res.json()) as { config?: MarketingConfig };
        if (data.config) {
          setMarketingConfig(data.config);
          persistMarketingConfig(data.config);
        }
        return true;
      } catch {
        return false;
      }
    },
    [teamToken]
  );

  const syncHistoryMutation = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!teamToken) return;
      try {
        await fetch('/api/links', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${teamToken}`,
          },
          body: JSON.stringify(payload),
        });
      } catch {
        // Local storage stays consistent even if network sync fails
      }
    },
    [teamToken]
  );

  const handleSaveHistoryLink = useCallback(
    (entry: {
      packKey: string;
      contentKey: string;
      title: string;
      codes: string[];
      fileIds: string[];
      fileNames: string[];
      fileCount: number;
      longUrl: string;
      shortUrl: string;
      incrementCopy?: boolean;
      packMode?: 'full' | 'demo';
      demoPages?: number;
    }): LinkHistoryItem => {
      let savedItem: LinkHistoryItem | null = null;
      setLinkHistory((prev) => {
        const result = upsertHistoryLink(prev, {
          ...entry,
          copyCount: entry.incrementCopy ? 1 : undefined,
        });
        savedItem = entry.incrementCopy && prev.some((h) => h.id === result.activeItem.id)
          ? {
              ...result.activeItem,
              copyCount: result.activeItem.copyCount + 1,
              lastUsedAt: Date.now(),
            }
          : result.activeItem;

        const nextItems =
          entry.incrementCopy && prev.some((h) => h.id === result.activeItem.id)
            ? recordLinkCopy(result.items, result.activeItem.id)
            : result.items;

        persistLinkHistory(nextItems);
        void syncHistoryMutation({ action: 'upsert', item: savedItem });
        return nextItems;
      });

      // Fallback synchronous construction if React delays updater batching
      if (!savedItem) {
        const result = upsertHistoryLink(loadLinkHistory(), {
          ...entry,
          copyCount: entry.incrementCopy ? 1 : 0,
        });
        savedItem = result.activeItem;
      }
      return savedItem;
    },
    [syncHistoryMutation]
  );

  const handleRecordHistoryCopyById = useCallback(
    (id: string) => {
      setLinkHistory((prev) => {
        const next = recordLinkCopy(prev, id);
        persistLinkHistory(next);
        return next;
      });
      void syncHistoryMutation({ action: 'copy', id });
    },
    [syncHistoryMutation]
  );

  const handleCopyHistoryItem = useCallback(
    (item: LinkHistoryItem) => {
      handleRecordHistoryCopyById(item.id);
    },
    [handleRecordHistoryCopyById]
  );

  const handleTogglePinHistoryLink = useCallback(
    (id: string) => {
      setLinkHistory((prev) => {
        const next = togglePinHistoryLink(prev, id);
        persistLinkHistory(next);
        return next;
      });
      void syncHistoryMutation({ action: 'pin', id });
    },
    [syncHistoryMutation]
  );

  const handleDeleteHistoryLink = useCallback(
    (id: string) => {
      setLinkHistory((prev) => {
        const next = removeHistoryLink(prev, id);
        persistLinkHistory(next);
        return next;
      });
      void syncHistoryMutation({ action: 'delete', id });
    },
    [syncHistoryMutation]
  );

  const handleSelectSavedLink = (link: SavedDriveLink) => {
    setActiveFolderUrl(link.url);
  };

  const handleAddSavedLink = (url: string, label?: string): string | null => {
    const result = addSavedDriveLink(savedLinks, url, label);
    if (result.error || !result.targetLink) {
      return result.error || 'Invalid Google Drive folder link.';
    }
    setSavedLinks(result.links);
    persistSavedDriveLinks(result.links);
    setActiveFolderUrl(result.targetLink.url);
    return null;
  };

  const handleRemoveSavedLink = (folderId: string) => {
    const next = removeSavedDriveLink(savedLinks, folderId);
    setSavedLinks(next);
    persistSavedDriveLinks(next);
    if (extractDriveFolderId(activeFolderUrl) === folderId && next[0]) {
      setActiveFolderUrl(next[0].url);
    }
  };

  // Compute file category counts strictly within the selected folder subtree
  const categoryCounts = useMemo<Record<FileCategory | 'all', number>>(() => {
    const counts: Record<FileCategory | 'all', number> = {
      all: 0,
      pdf: 0,
      document: 0,
      image: 0,
      archive: 0,
      other: 0,
    };
    if (!indexData) return counts;

    const allowedIds = getSubtreeFolderIds(
      indexData.tree,
      selectedFolderId || indexData.rootFolderId
    );
    for (const file of indexData.files) {
      if (!allowedIds.has(file.parentId)) continue;
      counts.all += 1;
      counts[file.category] += 1;
    }
    return counts;
  }, [indexData, selectedFolderId]);

  const filterResult = useMemo(() => {
    if (!indexData) {
      return {
        matchedFiles: [],
        matchedFolders: [],
        termStats: [],
        parsedTerms: [],
      };
    }
    return filterAndRankDriveItems(indexData.files, indexData.tree, {
      selectedFolderId: selectedFolderId || indexData.rootFolderId,
      query,
      mode: searchMode,
      splitBySpaces,
      categoryFilter,
      sortBy,
    });
  }, [
    indexData,
    selectedFolderId,
    query,
    searchMode,
    splitBySpaces,
    categoryFilter,
    sortBy,
  ]);

  const activeFolderNode = useMemo(() => {
    if (!indexData) return null;
    return (
      findFolderNode(
        indexData.tree,
        selectedFolderId || indexData.rootFolderId
      ) || indexData.tree
    );
  }, [indexData, selectedFolderId]);

  const shareTargetFiles = useMemo(() => {
    if (selectedFileIds.size > 0) {
      return filterResult.matchedFiles
        .filter((m) => selectedFileIds.has(m.file.id))
        .map((m) => m.file);
    }
    return filterResult.matchedFiles.map((m) => m.file);
  }, [filterResult.matchedFiles, selectedFileIds]);

  const handleToggleFileSelect = (fileId: string) => {
    setSelectedFileIds((prev) => {
      const next = new Set(prev);
      if (next.has(fileId)) next.delete(fileId);
      else next.add(fileId);
      return next;
    });
  };

  const handleSelectAllMatched = () => {
    setSelectedFileIds(
      new Set(filterResult.matchedFiles.map((item) => item.file.id))
    );
  };

  const handleClearSelection = () => {
    setSelectedFileIds(new Set());
  };

  const handleDownloadSingle = async (file: IndexedDriveFile) => {
    setErrorMsg(null);
    setRequiresAuthError(false);

    setDownloadingFileIds((prev) => new Set(prev).add(file.id));
    try {
      await downloadSingleDriveFile(file, accessToken);
      setDownloadedFileIds((prev) => new Set(prev).add(file.id));
    } catch (err) {
      if (err instanceof DriveApiError && err.status === 401) {
        onSessionExpired(err.message);
        return;
      }
      if (err instanceof DriveApiError && err.requiresAuth) {
        setRequiresAuthError(true);
      }
      setErrorMsg(
        err instanceof Error ? err.message : `Failed to download ${file.name}.`
      );
    } finally {
      setDownloadingFileIds((prev) => {
        const next = new Set(prev);
        next.delete(file.id);
        return next;
      });
    }
  };

  const handleDownloadBatchFiles = async (files: IndexedDriveFile[]) => {
    if (files.length === 0) return;
    setErrorMsg(null);
    setRequiresAuthError(false);

    setBatchProgress({
      active: true,
      mode: 'files',
      completed: 0,
      total: files.length,
      currentName: files[0].name,
    });
    try {
      await downloadDriveFilesIndividually(
        files,
        accessToken,
        (completed, total, currentName) => {
          setBatchProgress({
            active: true,
            mode: 'files',
            completed,
            total,
            currentName,
          });
        }
      );
      setDownloadedFileIds((prev) => {
        const next = new Set(prev);
        for (const f of files) next.add(f.id);
        return next;
      });
    } catch (err) {
      if (err instanceof DriveApiError && err.status === 401) {
        onSessionExpired(err.message);
        return;
      }
      if (err instanceof DriveApiError && err.requiresAuth) {
        setRequiresAuthError(true);
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'Batch file download failed.'
      );
    } finally {
      setBatchProgress(null);
    }
  };

  const handleDownloadBatchZip = async (files: IndexedDriveFile[]) => {
    if (files.length === 0) return;
    setErrorMsg(null);
    setRequiresAuthError(false);

    const zipLabel = activeFolderNode?.name || 'drive_export';
    setBatchProgress({
      active: true,
      mode: 'zip',
      completed: 0,
      total: files.length,
      currentName: files[0].name,
    });
    try {
      await downloadDriveFilesAsZip(
        files,
        accessToken,
        zipLabel,
        (completed, total, currentName) => {
          setBatchProgress({
            active: true,
            mode: 'zip',
            completed,
            total,
            currentName,
          });
        }
      );
      setDownloadedFileIds((prev) => {
        const next = new Set(prev);
        for (const f of files) next.add(f.id);
        return next;
      });
    } catch (err) {
      if (err instanceof DriveApiError && err.status === 401) {
        onSessionExpired(err.message);
        return;
      }
      if (err instanceof DriveApiError && err.requiresAuth) {
        setRequiresAuthError(true);
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'ZIP download failed.'
      );
    } finally {
      setBatchProgress(null);
    }
  };

  const handleResetFilters = () => {
    setQuery('');
    setCategoryFilter('all');
    if (indexData) {
      setSelectedFolderId(indexData.rootFolderId);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Workspace Header */}
      <header className="sticky top-0 z-20 w-full bg-white border-b border-slate-200">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              DriveVault
            </span>
            {indexData && (
              <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 min-w-0">
                <span aria-hidden="true">/</span>
                <button
                  type="button"
                  onClick={() => setSelectedFolderId(indexData.rootFolderId)}
                  className="hover:text-slate-900 font-medium truncate max-w-[180px] cursor-pointer"
                >
                  {indexData.rootFolderName}
                </button>
                {activeFolderNode && activeFolderNode.id !== indexData.rootFolderId && (
                  <>
                    <span aria-hidden="true">/</span>
                    <span className="text-slate-900 font-semibold truncate max-w-[200px]">
                      {activeFolderNode.path}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsMarketingModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Megaphone className="w-3.5 h-3.5 text-blue-600" />
              <span className="hidden sm:inline">Student Branding</span>
            </button>

            <button
              type="button"
              onClick={() => setIsHistoryDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <History className="w-3.5 h-3.5 text-blue-600" />
              <span>History</span>
              {linkHistory.length > 0 && (
                <span className="font-mono tabular-nums text-[11px] text-slate-500">
                  ({linkHistory.length})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => loadFolder(activeFolderUrl, { forceNetwork: true })}
              disabled={isIndexing || isSigningIn}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isIndexing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">
                {isIndexing ? 'Syncing...' : 'Re-sync Folder'}
              </span>
            </button>

            {user ? (
              <>
                <div className="hidden md:flex items-center text-xs text-slate-600 border-l border-slate-200 pl-3 max-w-[200px] truncate">
                  {user.email || user.displayName || 'Connected'}
                </div>
                {!accessToken && (
                  <button
                    type="button"
                    onClick={() => void onSignIn()}
                    disabled={isSigningIn}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>{isSigningIn ? 'Connecting...' : 'Reconnect Drive'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onSignOut}
                  aria-label="Sign out"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign out</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void onSignIn()}
                disabled={isSigningIn}
                title="Optional: Sign in only if you need access to a private Drive folder"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <LogIn className="w-3.5 h-3.5 text-blue-600" />
                <span className="hidden md:inline">
                  {isSigningIn ? 'Signing in...' : 'Sign in (Private Folders)'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onLockTeamPanel}
              title={`Locked panel signed in as ${teamUsername}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 text-slate-600" />
              <span>Lock Panel</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 py-6">
        {/* Auth Notice Alert (only when user attempts optional Google Sign-In and hits an OAuth error) */}
        {authNotice && (
          <div
            className="mb-5 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start justify-between gap-3 text-xs text-amber-900"
            role="alert"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="leading-relaxed">{authNotice.message}</p>
                {authNotice.showOpenInNewTabHint && typeof window !== 'undefined' && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                  >
                    <span>Open app in a new tab</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissAuthNotice}
              aria-label="Dismiss notice"
              className="p-1 text-amber-700 hover:text-amber-950 rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Live Indexing Banner */}
        {isIndexing && (
          <div className="mb-5 bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 text-xs text-slate-700">
              <Loader2 className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
              <span className="font-medium">
                Indexing subfolders and files inside your linked Drive folder...
              </span>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
              {indexProgress.foldersScanned} folders · {indexProgress.filesIndexed} files
            </span>
          </div>
        )}

        {/* Error Alert */}
        {errorMsg && (
          <div
            className="mb-5 bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-red-900"
            role="alert"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <div className="flex items-center gap-2">
              {requiresAuthError && (
                <button
                  type="button"
                  onClick={() => void onSignIn()}
                  disabled={isSigningIn}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => loadFolder(activeFolderUrl, { forceNetwork: true })}
                className="px-3 py-1.5 font-semibold text-red-800 bg-white border border-red-200 rounded-lg hover:bg-red-100 transition-colors cursor-pointer"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {/* Subfolder Summary Strip */}
        {indexData && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <FolderOpen className="w-5 h-5 text-blue-600 shrink-0" />
              <h1 className="font-display text-xl font-bold text-slate-900 truncate">
                {activeFolderNode?.depth === 0
                  ? indexData.rootFolderName
                  : activeFolderNode?.path || indexData.rootFolderName}
              </h1>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span className="font-mono tabular-nums">
                {indexData.folderMap.size} folders · {indexData.files.length} total files indexed
              </span>
              <a
                href={`https://drive.google.com/drive/folders/${encodeURIComponent(
                  activeFolderNode?.id || indexData.rootFolderId
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium whitespace-nowrap"
              >
                <span>Open in Drive</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        )}

        <TopSubjectLinksBar
          links={linkHistory}
          onCopyLink={handleCopyHistoryItem}
          onTogglePin={handleTogglePinHistoryLink}
          onOpenHistory={() => setIsHistoryDrawerOpen(true)}
        />

        <div className="flex flex-col lg:flex-row gap-6 items-start">
          {/* Left Sidebar: Saved Links + Folder Selector + File Type */}
          <FolderTreeSidebar
            tree={indexData?.tree || null}
            selectedFolderId={selectedFolderId}
            onSelectFolder={(id) => {
              setSelectedFolderId(id);
              setSelectedFileIds(new Set());
            }}
            categoryFilter={categoryFilter}
            onCategoryChange={setCategoryFilter}
            categoryCounts={categoryCounts}
            savedLinks={savedLinks}
            activeFolderUrl={activeFolderUrl}
            onSelectSavedLink={handleSelectSavedLink}
            onAddSavedLink={handleAddSavedLink}
            onRemoveSavedLink={handleRemoveSavedLink}
            isIndexing={isIndexing}
          />

          {/* Right Main Area: Search + Results */}
          <div className="flex-1 min-w-0 w-full space-y-4">
            <SearchToolbar
              query={query}
              onQueryChange={setQuery}
              searchMode={searchMode}
              onSearchModeChange={setSearchMode}
              splitBySpaces={splitBySpaces}
              onSplitBySpacesChange={setSplitBySpaces}
              sortBy={sortBy}
              onSortChange={setSortBy}
              termStats={filterResult.termStats}
              activeFolderName={
                activeFolderNode?.depth === 0
                  ? `All in ${indexData?.rootFolderName || 'Folder'}`
                  : activeFolderNode?.name || 'Folder'
              }
              totalInScope={categoryCounts.all}
              matchedCount={filterResult.matchedFiles.length}
            />

            <FileResultsTable
              matchedFiles={filterResult.matchedFiles}
              matchedFolders={filterResult.matchedFolders}
              selectedFileIds={selectedFileIds}
              onToggleFileSelect={handleToggleFileSelect}
              onSelectAllMatched={handleSelectAllMatched}
              onClearSelection={handleClearSelection}
              onSelectFolder={(id) => {
                setSelectedFolderId(id);
                setSelectedFileIds(new Set());
              }}
              onPreviewFile={(file) => setPreviewFileId(file.id)}
              onDownloadSingle={handleDownloadSingle}
              onDownloadBatchFiles={handleDownloadBatchFiles}
              onDownloadBatchZip={handleDownloadBatchZip}
              onOpenShareModal={() => setIsShareModalOpen(true)}
              downloadingFileIds={downloadingFileIds}
              downloadedFileIds={downloadedFileIds}
              batchProgress={batchProgress}
              isIndexing={isIndexing}
              query={query}
              parsedTerms={filterResult.parsedTerms}
              totalIndexedFiles={indexData?.files.length || 0}
              rootFolderId={indexData?.rootFolderId || ''}
              onResyncFolder={() =>
                loadFolder(activeFolderUrl, { forceNetwork: true })
              }
              onResetFilters={handleResetFilters}
            />
          </div>
        </div>
      </main>

      {(() => {
        const previewIdx = previewFileId
          ? filterResult.matchedFiles.findIndex((m) => m.file.id === previewFileId)
          : -1;
        const previewFile =
          previewIdx >= 0 ? filterResult.matchedFiles[previewIdx].file : null;
        return (
          <PdfPreviewDrawer
            file={previewFile}
            currentIndex={previewIdx}
            totalCount={filterResult.matchedFiles.length}
            hasPrev={previewIdx > 0}
            hasNext={
              previewIdx >= 0 &&
              previewIdx < filterResult.matchedFiles.length - 1
            }
            onPrev={() => {
              if (previewIdx > 0) {
                setPreviewFileId(
                  filterResult.matchedFiles[previewIdx - 1].file.id
                );
              }
            }}
            onNext={() => {
              if (
                previewIdx >= 0 &&
                previewIdx < filterResult.matchedFiles.length - 1
              ) {
                setPreviewFileId(
                  filterResult.matchedFiles[previewIdx + 1].file.id
                );
              }
            }}
            onClose={() => setPreviewFileId(null)}
            onDownload={handleDownloadSingle}
            isDownloading={
              previewFile ? downloadingFileIds.has(previewFile.id) : false
            }
            isDownloaded={
              previewFile ? downloadedFileIds.has(previewFile.id) : false
            }
            accessToken={accessToken}
            onRequestSignIn={() => void onSignIn()}
            onSessionExpired={onSessionExpired}
          />
        );
      })()}

      <ShareLinkModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        filesToShare={shareTargetFiles}
        rootFolderId={indexData?.rootFolderId || ''}
        selectedFolderId={selectedFolderId || indexData?.rootFolderId || ''}
        activeFolderName={
          activeFolderNode?.depth === 0
            ? indexData?.rootFolderName || 'Study Files'
            : activeFolderNode?.name || 'Study Files'
        }
        query={query}
        parsedTerms={filterResult.parsedTerms}
        searchMode={searchMode}
        splitBySpaces={splitBySpaces}
        hasExplicitSelection={selectedFileIds.size > 0}
        defaultStudentBaseUrl={defaultStudentBaseUrl}
        teamToken={teamToken}
        shortenerConfigured={shortenerConfigured}
        marketingConfig={marketingConfig}
        linkHistory={linkHistory}
        onSaveHistoryLink={handleSaveHistoryLink}
        onRecordHistoryCopy={handleRecordHistoryCopyById}
      />

      <LinkHistoryDrawer
        isOpen={isHistoryDrawerOpen}
        onClose={() => setIsHistoryDrawerOpen(false)}
        links={linkHistory}
        onCopyLink={handleCopyHistoryItem}
        onTogglePin={handleTogglePinHistoryLink}
        onDeleteLink={handleDeleteHistoryLink}
      />

      <MarketingSettingsModal
        isOpen={isMarketingModalOpen}
        onClose={() => setIsMarketingModalOpen(false)}
        config={marketingConfig}
        onSaveConfig={handleSaveMarketingConfig}
      />
    </div>
  );
};
