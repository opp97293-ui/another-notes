import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  FolderArchive,
  Eye,
  Check,
  Loader2,
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  Archive,
  File,
  AlertCircle,
  Search,
  ArrowLeft,
  LogIn,
  Send,
  MessageCircle,
  ShoppingBag,
  ExternalLink,
} from 'lucide-react';
import {
  classifyDriveFile,
  filterAndRankDriveItems,
  type IndexedDriveFile,
} from '../utils/driveSearch';
import {
  DriveApiError,
  downloadDriveFilesAsZip,
  downloadDriveFilesIndividually,
  downloadSingleDriveFile,
  indexDriveFolderTree,
} from '../utils/driveApi';
import { loadCachedDriveIndex, saveCachedDriveIndex } from '../utils/savedFolders';
import {
  shareEntryToIndexedFile,
  type SharePackPayload,
} from '../utils/sharePack';
import {
  DEFAULT_MARKETING_CONFIG,
  buildWhatsAppInquiryUrl,
  mergeMarketingConfigs,
  resolveSmartCrossSell,
  type MarketingConfig,
} from '../utils/marketingConfig';
import { PdfPreviewDrawer } from './PdfPreviewDrawer';

interface StudentPackViewProps {
  pack: SharePackPayload | null;
  isInvalidPack: boolean;
  isMissingLink?: boolean;
  allowBrowseAll?: boolean;
  accessToken: string | null;
  onOpenFullWorkspace: () => void;
  onSignIn: () => Promise<string | null>;
  isSigningIn: boolean;
  onSessionExpired: (message: string) => void;
}

function getFileIcon(file: IndexedDriveFile) {
  if (file.category === 'pdf') {
    return <FileText className="w-5 h-5 text-red-600 shrink-0" />;
  }
  if (
    file.extensionLabel === 'GSHEET' ||
    file.name.toLowerCase().endsWith('.xlsx') ||
    file.name.toLowerCase().endsWith('.csv')
  ) {
    return <FileSpreadsheet className="w-5 h-5 text-emerald-600 shrink-0" />;
  }
  if (file.category === 'document') {
    return <FileText className="w-5 h-5 text-blue-600 shrink-0" />;
  }
  if (file.category === 'image') {
    return <ImageIcon className="w-5 h-5 text-amber-600 shrink-0" />;
  }
  if (file.category === 'archive') {
    return <Archive className="w-5 h-5 text-slate-600 shrink-0" />;
  }
  return <File className="w-5 h-5 text-slate-500 shrink-0" />;
}

export const StudentPackView: React.FC<StudentPackViewProps> = ({
  pack,
  isInvalidPack,
  isMissingLink = false,
  allowBrowseAll = false,
  accessToken,
  onOpenFullWorkspace,
  onSignIn,
  isSigningIn,
  onSessionExpired,
}) => {
  const [files, setFiles] = useState<IndexedDriveFile[]>(() => {
    if (pack?.kind === 'files') {
      return pack.files.map((entry) =>
        shareEntryToIndexedFile(entry, classifyDriveFile)
      );
    }
    return [];
  });
  const [isLoading, setIsLoading] = useState(pack?.kind === 'query');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [requiresAuthError, setRequiresAuthError] = useState(false);
  const [filterText, setFilterText] = useState('');

  const [downloadingIds, setDownloadingIds] = useState<Set<string>>(() => new Set());
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(() => new Set());
  const [previewFileId, setPreviewFileId] = useState<string | null>(null);
  const [serverMarketing, setServerMarketing] = useState<MarketingConfig | null>(null);
  const [batchProgress, setBatchProgress] = useState<{
    active: boolean;
    mode: 'files' | 'zip';
    completed: number;
    total: number;
    currentName: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/marketing')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { config?: MarketingConfig } | null) => {
        if (!cancelled && data?.config) {
          setServerMarketing(data.config);
        }
      })
      .catch(() => {
        // Fallback cleanly to embedded pack marketing / GNK EduSolution defaults
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Resolve query-based packs or update when pack changes
  useEffect(() => {
    if (!pack) {
      setFiles([]);
      setIsLoading(false);
      return;
    }

    if (pack.kind === 'files') {
      setFiles(
        pack.files.map((entry) =>
          shareEntryToIndexedFile(entry, classifyDriveFile)
        )
      );
      setIsLoading(false);
      setErrorMsg(null);
      return;
    }

    let cancelled = false;

    const loadQueryPack = async () => {
      setErrorMsg(null);
      setRequiresAuthError(false);

      const applyIndex = (
        indexFiles: IndexedDriveFile[],
        tree: Parameters<typeof filterAndRankDriveItems>[1]
      ) => {
        const result = filterAndRankDriveItems(indexFiles, tree, {
          selectedFolderId: pack.selectedFolderId || pack.rootFolderId,
          query: pack.query,
          mode: pack.mode,
          splitBySpaces: pack.splitBySpaces,
          sortBy: 'relevance',
        });
        setFiles(result.matchedFiles.map((m) => m.file));
      };

      const cached = loadCachedDriveIndex(pack.rootFolderId);
      if (cached) {
        applyIndex(cached.files, cached.tree);
        const age = Date.now() - cached.indexedAt;
        if (age < 10 * 60 * 1000 && cached.files.length > 0) {
          setIsLoading(false);
          return;
        }
      } else {
        setIsLoading(true);
      }

      try {
        const res = await indexDriveFolderTree(pack.rootFolderId, accessToken);
        if (cancelled) return;
        saveCachedDriveIndex(pack.rootFolderId, {
          rootFolderId: res.rootFolderId,
          rootFolderName: res.rootFolderName,
          tree: res.tree,
          files: res.files,
          indexedAt: res.indexedAt,
        });
        applyIndex(res.files, res.tree);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof DriveApiError && err.requiresAuth) {
          setRequiresAuthError(true);
        }
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to load shared files right now.'
        );
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void loadQueryPack();
    return () => {
      cancelled = true;
    };
  }, [pack, accessToken]);

  const visibleFiles = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return files;
    return files.filter((f) => f.name.toLowerCase().includes(q));
  }, [files, filterText]);

  const downloadedCount = useMemo(
    () => files.filter((f) => downloadedIds.has(f.id)).length,
    [files, downloadedIds]
  );

  const handleDownloadOne = async (file: IndexedDriveFile) => {
    setErrorMsg(null);
    setRequiresAuthError(false);
    setDownloadingIds((prev) => new Set(prev).add(file.id));
    try {
      await downloadSingleDriveFile(file, accessToken);
      setDownloadedIds((prev) => new Set(prev).add(file.id));
    } catch (err) {
      if (err instanceof DriveApiError && err.status === 401) {
        onSessionExpired(err.message);
        return;
      }
      if (err instanceof DriveApiError && err.requiresAuth) {
        setRequiresAuthError(true);
      }
      setErrorMsg(
        err instanceof Error ? err.message : `Could not download ${file.name}.`
      );
    } finally {
      setDownloadingIds((prev) => {
        const next = new Set(prev);
        next.delete(file.id);
        return next;
      });
    }
  };

  const handleDownloadAllOneByOne = async () => {
    if (visibleFiles.length === 0) return;
    setErrorMsg(null);
    setRequiresAuthError(false);
    setBatchProgress({
      active: true,
      mode: 'files',
      completed: 0,
      total: visibleFiles.length,
      currentName: visibleFiles[0].name,
    });
    try {
      await downloadDriveFilesIndividually(
        visibleFiles,
        accessToken,
        (completed, total, currentName) => {
          setBatchProgress({
            active: true,
            mode: 'files',
            completed,
            total,
            currentName,
          });
        },
        320
      );
      setDownloadedIds((prev) => {
        const next = new Set(prev);
        for (const f of visibleFiles) next.add(f.id);
        return next;
      });
    } catch (err) {
      if (err instanceof DriveApiError && err.requiresAuth) {
        setRequiresAuthError(true);
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to download all files.'
      );
    } finally {
      setBatchProgress(null);
    }
  };

  const handleDownloadAllZip = async () => {
    if (visibleFiles.length === 0) return;
    setErrorMsg(null);
    setRequiresAuthError(false);
    setBatchProgress({
      active: true,
      mode: 'zip',
      completed: 0,
      total: visibleFiles.length,
      currentName: visibleFiles[0].name,
    });
    try {
      await downloadDriveFilesAsZip(
        visibleFiles,
        accessToken,
        pack?.title || 'study_files',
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
      setDownloadedIds((prev) => {
        const next = new Set(prev);
        for (const f of visibleFiles) next.add(f.id);
        return next;
      });
    } catch (err) {
      if (err instanceof DriveApiError && err.requiresAuth) {
        setRequiresAuthError(true);
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not create ZIP download.'
      );
    } finally {
      setBatchProgress(null);
    }
  };

  const effectiveMarketing = useMemo(() => {
    if (serverMarketing && serverMarketing.updatedAt > 0) {
      return mergeMarketingConfigs(
        DEFAULT_MARKETING_CONFIG,
        pack?.marketing,
        serverMarketing
      );
    }
    return mergeMarketingConfigs(DEFAULT_MARKETING_CONFIG, pack?.marketing);
  }, [pack?.marketing, serverMarketing]);

  const smartCrossSell = useMemo(() => {
    if (isMissingLink || isInvalidPack || isLoading) return null;
    return resolveSmartCrossSell(effectiveMarketing, {
      packTitle: pack?.title || 'Study Files',
      fileNames: files.map((f) => f.name),
      folderPaths: files.map((f) => f.folderPath),
    });
  }, [effectiveMarketing, files, isInvalidPack, isLoading, isMissingLink, pack?.title]);

  const headerSupportHref = useMemo(
    () =>
      buildWhatsAppInquiryUrl(
        effectiveMarketing.supportWhatsAppNumber,
        `Hi ${effectiveMarketing.brandName}, I need help with ${
          pack?.title || 'study files'
        }.`
      ),
    [effectiveMarketing.brandName, effectiveMarketing.supportWhatsAppNumber, pack?.title]
  );

  const isDemoPack = pack?.kind === 'files' && pack.packMode === 'demo';
  const effectiveDemoPages =
    (pack?.kind === 'files' ? pack.demoPages : undefined) ??
    effectiveMarketing.demoDefaultPages;
  const allowDemoDownload =
    !isDemoPack || files.some((f) => Boolean(f.demoAllowDownload));

  const demoBuyHref = useMemo(() => {
    const prefill = `Hi ${effectiveMarketing.brandName}, I checked the Free Demo (${effectiveDemoPages} ${
      effectiveDemoPages === 1 ? 'page' : 'pages'
    }) for "${pack?.title || 'Study Material'}". Please share the full PDF details.`;
    return (
      buildWhatsAppInquiryUrl(effectiveMarketing.supportWhatsAppNumber, prefill) ||
      effectiveMarketing.crossSellUrl ||
      effectiveMarketing.whatsappChannelUrl ||
      effectiveMarketing.telegramUrl
    );
  }, [
    effectiveDemoPages,
    effectiveMarketing.brandName,
    effectiveMarketing.crossSellUrl,
    effectiveMarketing.supportWhatsAppNumber,
    effectiveMarketing.telegramUrl,
    effectiveMarketing.whatsappChannelUrl,
    pack?.title,
  ]);

  const previewIdx = previewFileId
    ? visibleFiles.findIndex((f) => f.id === previewFileId)
    : -1;
  const previewFile = previewIdx >= 0 ? visibleFiles[previewIdx] : null;

  const hasJoinLinks = Boolean(
    effectiveMarketing.telegramUrl ||
      effectiveMarketing.whatsappChannelUrl ||
      headerSupportHref
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Clean Top Bar: Brand Wordmark + Optional Action */}
      <header className="sticky top-0 z-20 w-full bg-white border-b border-slate-200">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 truncate">
            {effectiveMarketing.brandName}
          </span>
          {allowBrowseAll ? (
            <button
              type="button"
              onClick={onOpenFullWorkspace}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Browse All Files</span>
            </button>
          ) : headerSupportHref ? (
            <a
              href={headerSupportHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-900 whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp Support</span>
            </a>
          ) : null}
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
        {isMissingLink ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-blue-600 mx-auto" />
            <h1 className="font-display text-lg font-bold text-slate-900">
              {effectiveMarketing.brandName} Download Portal
            </h1>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Please open the exact download link shared with you by our team to view and download your files.
            </p>
          </div>
        ) : isInvalidPack ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-amber-600 mx-auto" />
            <h1 className="font-display text-lg font-bold text-slate-900">
              This share link is incomplete or invalid
            </h1>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Ask our team to copy and share the complete download link again.
            </p>
            {allowBrowseAll && (
              <button
                type="button"
                onClick={onOpenFullWorkspace}
                className="mt-2 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
              >
                <span>Open Full Drive Search</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Pack Summary & One-Tap Actions Card */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-blue-700">
                  {effectiveMarketing.brandName} ·{' '}
                  {isDemoPack
                    ? `Free Demo Preview · First ${effectiveDemoPages} ${
                        effectiveDemoPages === 1 ? 'page' : 'pages'
                      } per PDF`
                    : 'Verified Download Pack'}
                </p>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 leading-snug">
                  {pack?.title || 'Study Files'}
                </h1>
                {effectiveMarketing.brandTagline && (
                  <p className="text-xs text-slate-600">
                    {effectiveMarketing.brandTagline}
                  </p>
                )}
                <p className="text-xs text-slate-500 font-mono tabular-nums pt-0.5">
                  {files.length} {files.length === 1 ? 'file' : 'files'}{' '}
                  {isDemoPack ? 'available for demo' : 'ready'}
                  {downloadedCount > 0 ? ` · ${downloadedCount} of ${files.length} downloaded` : ''}
                </p>
              </div>

              {isDemoPack && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-amber-900 leading-relaxed">
                    {effectiveMarketing.demoNoticeText}
                  </p>
                  {demoBuyHref && (
                    <a
                      href={demoBuyHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>{effectiveMarketing.demoBuyCtaText}</span>
                    </a>
                  )}
                </div>
              )}

              {files.length > 0 && (
                <div className="flex flex-wrap items-center gap-2.5">
                  {isDemoPack && (
                    <button
                      type="button"
                      onClick={() => setPreviewFileId(visibleFiles[0]?.id || null)}
                      disabled={visibleFiles.length === 0}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <Eye className="w-4 h-4" />
                      <span>Preview Demo Sample</span>
                    </button>
                  )}

                  {allowDemoDownload && (
                    <button
                      type="button"
                      onClick={handleDownloadAllOneByOne}
                      disabled={Boolean(batchProgress?.active)}
                      className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60 ${
                        isDemoPack
                          ? 'text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200'
                          : 'text-white bg-blue-600 hover:bg-blue-700'
                      }`}
                    >
                      <Download className="w-4 h-4" />
                      <span>
                        {isDemoPack
                          ? `Download Demo Samples (${visibleFiles.length})`
                          : `Download All (${visibleFiles.length})`}
                      </span>
                    </button>
                  )}

                  {allowDemoDownload && visibleFiles.length > 1 && (
                    <button
                      type="button"
                      onClick={handleDownloadAllZip}
                      disabled={Boolean(batchProgress?.active)}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <FolderArchive className="w-4 h-4" />
                      <span>Download as ZIP</span>
                    </button>
                  )}
                </div>
              )}

              {batchProgress?.active && (
                <div className="pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between text-xs text-slate-700 mb-1.5">
                    <span className="truncate pr-3 font-medium">
                      {batchProgress.mode === 'zip'
                        ? `Packaging ZIP: ${batchProgress.currentName}`
                        : `Downloading: ${batchProgress.currentName}`}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 shrink-0">
                      {batchProgress.completed}/{batchProgress.total}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all duration-200"
                      style={{
                        width: `${Math.round(
                          (batchProgress.completed / Math.max(1, batchProgress.total)) * 100
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </section>

            {errorMsg && (
              <div
                className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-red-900"
                role="alert"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
                {requiresAuthError && (
                  <button
                    type="button"
                    onClick={() => void onSignIn()}
                    disabled={isSigningIn}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-60"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
                  </button>
                )}
              </div>
            )}

            {/* Quick Filter only when pack has many files */}
            {files.length > 8 && (
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <label htmlFor="student-pack-filter" className="sr-only">
                  Filter files in this pack
                </label>
                <input
                  id="student-pack-filter"
                  type="text"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Filter files inside this list..."
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                />
              </div>
            )}

            {/* Easy One-by-One Download List */}
            <section
              aria-label="Files in shared download pack"
              className="bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              {isLoading ? (
                <div className="p-10 flex flex-col items-center justify-center gap-2.5 text-slate-600">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                  <p className="text-xs font-medium">Loading shared study files...</p>
                </div>
              ) : visibleFiles.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-600">
                  No matching files found in this pack.
                </div>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {visibleFiles.map((file, idx) => {
                    const isDownloading = downloadingIds.has(file.id);
                    const isDownloaded = downloadedIds.has(file.id);

                    return (
                      <li
                        key={file.id}
                        className={`p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                          isDownloaded ? 'bg-emerald-50/40' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <span className="text-xs font-mono tabular-nums text-slate-400 mt-1 w-5 shrink-0">
                            {idx + 1}.
                          </span>
                          <div className="mt-0.5">{getFileIcon(file)}</div>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => setPreviewFileId(file.id)}
                              className="text-left text-sm font-semibold text-slate-900 hover:text-blue-700 hover:underline break-words leading-snug cursor-pointer"
                            >
                              {file.name}
                            </button>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                              <span>{file.folderPath}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{file.extensionLabel}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 pl-8 sm:pl-0">
                          <button
                            type="button"
                            onClick={() => setPreviewFileId(file.id)}
                            aria-label={`Preview ${file.name}`}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                              file.demoToken && !file.demoAllowDownload
                                ? 'bg-blue-600 hover:bg-blue-700 text-white'
                                : 'text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200'
                            }`}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{file.demoToken ? 'Preview Demo' : 'Preview'}</span>
                          </button>

                          {(!file.demoToken || file.demoAllowDownload) && (
                            <button
                              type="button"
                              onClick={() => handleDownloadOne(file)}
                              disabled={isDownloading}
                              aria-label={`Download ${file.name}`}
                              className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60 min-w-[116px] ${
                                isDownloaded
                                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                  : 'bg-blue-600 hover:bg-blue-700 text-white'
                              }`}
                            >
                              {isDownloading ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : isDownloaded ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Download className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {isDownloading
                                  ? 'Saving...'
                                  : isDownloaded
                                  ? 'Downloaded'
                                  : file.demoToken
                                  ? 'Sample PDF'
                                  : 'Download'}
                              </span>
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Telegram / WhatsApp Channel Join Banner */}
            {effectiveMarketing.joinBannerEnabled && hasJoinLinks && (
              <section
                aria-label="Join student updates channel"
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                    {effectiveMarketing.joinBannerTitle}
                  </h2>
                  {effectiveMarketing.joinBannerSubtitle && (
                    <p className="text-xs text-slate-600 leading-relaxed max-w-lg">
                      {effectiveMarketing.joinBannerSubtitle}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {effectiveMarketing.telegramUrl && (
                    <a
                      href={effectiveMarketing.telegramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Join Telegram</span>
                    </a>
                  )}
                  {effectiveMarketing.whatsappChannelUrl ? (
                    <a
                      href={effectiveMarketing.whatsappChannelUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Join WhatsApp</span>
                    </a>
                  ) : headerSupportHref && !effectiveMarketing.telegramUrl ? (
                    <a
                      href={headerSupportHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Message on WhatsApp</span>
                    </a>
                  ) : null}
                </div>
              </section>
            )}

            {/* Smart Cross-Sell Offer Card */}
            {smartCrossSell && (
              <section
                aria-label="Recommended study material"
                className="bg-slate-900 text-white rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <p className="text-xs font-medium text-blue-300">
                    {smartCrossSell.kicker}
                  </p>
                  <h2 className="font-display text-base sm:text-lg font-bold text-white leading-snug">
                    {smartCrossSell.headline}
                  </h2>
                  {smartCrossSell.description && (
                    <p className="text-xs text-slate-300 leading-relaxed max-w-lg">
                      {smartCrossSell.description}
                    </p>
                  )}
                </div>

                <a
                  href={smartCrossSell.targetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-900 bg-white hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>{smartCrossSell.buttonText}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </section>
            )}
          </>
        )}
      </main>

      <footer className="w-full border-t border-slate-200 bg-white">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span className="font-medium text-slate-700">
            {effectiveMarketing.brandName}
          </span>
          <span>Official Student Study Material Portal</span>
        </div>
      </footer>

      <PdfPreviewDrawer
        file={previewFile}
        currentIndex={previewIdx}
        totalCount={visibleFiles.length}
        hasPrev={previewIdx > 0}
        hasNext={previewIdx >= 0 && previewIdx < visibleFiles.length - 1}
        onPrev={() => {
          if (previewIdx > 0) setPreviewFileId(visibleFiles[previewIdx - 1].id);
        }}
        onNext={() => {
          if (previewIdx >= 0 && previewIdx < visibleFiles.length - 1) {
            setPreviewFileId(visibleFiles[previewIdx + 1].id);
          }
        }}
        onClose={() => setPreviewFileId(null)}
        onDownload={handleDownloadOne}
        isDownloading={previewFile ? downloadingIds.has(previewFile.id) : false}
        isDownloaded={previewFile ? downloadedIds.has(previewFile.id) : false}
        accessToken={accessToken}
        onRequestSignIn={() => void onSignIn()}
        onSessionExpired={onSessionExpired}
        isDemoMode={isDemoPack}
        demoPages={effectiveDemoPages}
        demoBuyCtaText={effectiveMarketing.demoBuyCtaText}
        demoBuyHref={demoBuyHref}
      />
    </div>
  );
};
