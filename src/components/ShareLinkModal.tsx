import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Link2,
  Copy,
  Check,
  ExternalLink,
  MessageCircle,
  FileText,
  Loader2,
  RefreshCw,
  History,
} from 'lucide-react';
import type { IndexedDriveFile, SearchMode } from '../utils/driveSearch';
import {
  buildSharePackUrl,
  encodeSharePack,
  type SharePackFileEntry,
  type SharePackPayload,
} from '../utils/sharePack';
import {
  loadSavedStudentDomain,
  normalizeStudentBaseUrl,
  persistSavedStudentDomain,
} from '../utils/savedFolders';
import {
  buildPackKeys,
  findExistingHistoryLink,
  type LinkHistoryItem,
} from '../utils/linkHistory';
import {
  clampDemoPages,
  type MarketingConfig,
} from '../utils/marketingConfig';

interface SaveHistoryEntryInput {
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
}

interface ShareLinkModalProps {
  isOpen: boolean;
  onClose: () => void;
  filesToShare: IndexedDriveFile[];
  rootFolderId: string;
  selectedFolderId: string;
  activeFolderName: string;
  query: string;
  parsedTerms: string[];
  searchMode: SearchMode;
  splitBySpaces: boolean;
  hasExplicitSelection: boolean;
  defaultStudentBaseUrl?: string;
  teamToken: string;
  shortenerConfigured?: boolean;
  marketingConfig?: MarketingConfig;
  linkHistory: LinkHistoryItem[];
  onSaveHistoryLink: (entry: SaveHistoryEntryInput) => LinkHistoryItem;
  onRecordHistoryCopy: (id: string) => void;
}

const MAX_DIRECT_PACK_FILES = 150;

export const ShareLinkModal: React.FC<ShareLinkModalProps> = ({
  isOpen,
  onClose,
  filesToShare,
  activeFolderName,
  parsedTerms,
  defaultStudentBaseUrl = '',
  teamToken,
  shortenerConfigured = false,
  marketingConfig,
  linkHistory,
  onSaveHistoryLink,
  onRecordHistoryCopy,
}) => {
  const effectiveFiles = useMemo(
    () => filesToShare.slice(0, MAX_DIRECT_PACK_FILES),
    [filesToShare]
  );

  const suggestedTitle = useMemo(() => {
    if (parsedTerms.length > 0) {
      const codesPreview = parsedTerms.slice(0, 4).join(', ');
      const suffix = parsedTerms.length > 4 ? ` +${parsedTerms.length - 4} more` : '';
      return `${codesPreview}${suffix} — ${activeFolderName}`;
    }
    return `${activeFolderName} (${effectiveFiles.length} ${
      effectiveFiles.length === 1 ? 'file' : 'files'
    })`;
  }, [parsedTerms, activeFolderName, effectiveFiles.length]);

  const [title, setTitle] = useState(suggestedTitle);
  const [packMode, setPackMode] = useState<'full' | 'demo'>('full');
  const [demoPages, setDemoPages] = useState<number>(
    marketingConfig?.demoDefaultPages ?? 2
  );
  const [isPreparingDemo, setIsPreparingDemo] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);
  const [studentDomainInput, setStudentDomainInput] = useState(
    () => loadSavedStudentDomain() || defaultStudentBaseUrl
  );
  const [longShareUrl, setLongShareUrl] = useState('');
  const [shortUrl, setShortUrl] = useState('');
  const [isShortening, setIsShortening] = useState(false);
  const [shortenError, setShortenError] = useState<string | null>(null);
  const [showFullUrl, setShowFullUrl] = useState(false);
  const [copied, setCopied] = useState(false);
  const [forceSeparateLink, setForceSeparateLink] = useState(false);
  const [reusedMatch, setReusedMatch] = useState<{
    item: LinkHistoryItem;
    matchType: 'exact' | 'same-files';
  } | null>(null);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);

  const shortUrlCacheRef = useRef<Map<string, string>>(new Map());
  const justCreatedInSessionRef = useRef<string | null>(null);

  // Sync suggested title and default domain whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setTitle(suggestedTitle);
      setPackMode('full');
      setDemoPages(clampDemoPages(marketingConfig?.demoDefaultPages, 2));
      setDemoError(null);
      setCopied(false);
      setShortenError(null);
      setShowFullUrl(false);
      setForceSeparateLink(false);
      setReusedMatch(null);
      setActiveHistoryId(null);
      justCreatedInSessionRef.current = null;
      const saved = loadSavedStudentDomain();
      if (!saved && defaultStudentBaseUrl) {
        setStudentDomainInput(defaultStudentBaseUrl);
      }
    }
  }, [isOpen, suggestedTitle, defaultStudentBaseUrl, marketingConfig?.demoDefaultPages]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const normalizedCustomBase = useMemo(
    () => normalizeStudentBaseUrl(studentDomainInput),
    [studentDomainInput]
  );

  const targetBaseUrl = useMemo(() => {
    const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';
    if (normalizedCustomBase) {
      const parsed = new URL(normalizedCustomBase);
      return `${parsed.origin}${parsed.pathname || '/'}`;
    }
    return `${currentOrigin}${currentPath}`;
  }, [normalizedCustomBase]);

  const packKeys = useMemo(
    () =>
      buildPackKeys({
        fileIds: effectiveFiles.map((f) => f.id),
        targetBaseUrl,
        title: title.trim() || suggestedTitle,
        packMode,
        ...(packMode === 'demo' ? { demoPages } : {}),
      }),
    [effectiveFiles, targetBaseUrl, title, suggestedTitle, packMode, demoPages]
  );

  // Build underlying deterministic ?pack= URL (sealing Drive fileIds when in Demo mode)
  useEffect(() => {
    if (!isOpen || effectiveFiles.length === 0) {
      setLongShareUrl('');
      setShortUrl('');
      return;
    }

    let cancelled = false;
    const generate = async () => {
      setDemoError(null);
      let fileEntries: SharePackFileEntry[] = effectiveFiles.map((f) => ({
        id: f.id,
        name: f.name,
        mimeType: f.mimeType,
        folderPath: f.folderPath,
        webViewLink: f.webViewLink,
      }));

      if (packMode === 'demo') {
        setIsPreparingDemo(true);
        try {
          const signRes = await fetch('/api/demo/sign', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${teamToken}`,
            },
            body: JSON.stringify({
              files: effectiveFiles.map((f) => ({
                id: f.id,
                name: f.name,
                mimeType: f.mimeType,
              })),
              pages: demoPages,
              watermarkEnabled: marketingConfig?.demoWatermarkEnabled ?? true,
              watermarkText: marketingConfig?.demoWatermarkText || 'SAMPLE DEMO · GNK EduSolution',
              allowDownload: marketingConfig?.demoAllowDownload ?? false,
            }),
          });
          const signData = (await signRes.json()) as {
            tokens?: Record<string, string>;
            error?: string;
          };
          if (cancelled) return;
          if (!signRes.ok || !signData.tokens) {
            setDemoError(signData.error || 'Could not generate encrypted demo tokens.');
            setLongShareUrl('');
            setShortUrl('');
            setIsPreparingDemo(false);
            return;
          }
          fileEntries = effectiveFiles.map((f, idx) => ({
            id: `demo_${idx}`,
            name: f.name,
            mimeType: f.mimeType,
            folderPath: f.folderPath,
            demoToken: signData.tokens![f.id],
            demoAllowDownload: Boolean(marketingConfig?.demoAllowDownload),
          }));
        } catch {
          if (!cancelled) {
            setDemoError('Could not connect to server to sign Demo PDF links.');
            setLongShareUrl('');
            setShortUrl('');
            setIsPreparingDemo(false);
          }
          return;
        } finally {
          if (!cancelled) setIsPreparingDemo(false);
        }
      }

      const payload: SharePackPayload = {
        kind: 'files',
        title: title.trim() || suggestedTitle,
        rootFolderId: '',
        createdAt: 0,
        files: fileEntries,
        ...(marketingConfig ? { marketing: marketingConfig } : {}),
        ...(packMode === 'demo' ? { packMode: 'demo', demoPages } : {}),
      };

      const token = await encodeSharePack(payload);
      if (cancelled) return;

      const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
      const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';

      if (normalizedCustomBase) {
        const parsed = new URL(normalizedCustomBase);
        setLongShareUrl(buildSharePackUrl(parsed.origin, parsed.pathname || '/', token));
      } else {
        setLongShareUrl(buildSharePackUrl(currentOrigin, currentPath, token));
      }
    };

    void generate();
    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    title,
    suggestedTitle,
    effectiveFiles,
    normalizedCustomBase,
    marketingConfig,
    packMode,
    demoPages,
    teamToken,
  ]);

  const requestShortLink = useCallback(
    async (targetUrl: string, packTitle: string, forceNew = false) => {
      if (!targetUrl || !teamToken) return;
      const cacheKey = `${targetUrl}::${packTitle}`;
      if (!forceNew) {
        const cached = shortUrlCacheRef.current.get(cacheKey);
        if (cached) {
          setShortUrl(cached);
          setShortenError(null);
          return;
        }
      }

      setIsShortening(true);
      setShortenError(null);
      try {
        const res = await fetch('/api/shorten', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${teamToken}`,
          },
          body: JSON.stringify({
            url: targetUrl,
            title: packTitle,
            ...(forceNew ? { forceNew: true } : {}),
          }),
        });
        const data = (await res.json()) as {
          shortUrl?: string;
          error?: string;
          reused?: boolean;
        };
        if (!res.ok || !data.shortUrl) {
          setShortUrl('');
          setShortenError(data.error || 'Could not shorten link right now.');
          return;
        }
        shortUrlCacheRef.current.set(cacheKey, data.shortUrl);
        setShortUrl(data.shortUrl);

        const saved = onSaveHistoryLink({
          packKey: packKeys.packKey,
          contentKey: packKeys.contentKey,
          title: packTitle,
          codes: parsedTerms,
          fileIds: effectiveFiles.map((f) => f.id),
          fileNames: effectiveFiles.map((f) => f.name),
          fileCount: effectiveFiles.length,
          longUrl: targetUrl,
          shortUrl: data.shortUrl,
          packMode,
          ...(packMode === 'demo' ? { demoPages } : {}),
        });
        justCreatedInSessionRef.current = saved.id;
        setActiveHistoryId(saved.id);
      } catch {
        setShortUrl('');
        setShortenError('Shortener request failed. You can still copy the full link below.');
      } finally {
        setIsShortening(false);
      }
    },
    [teamToken, onSaveHistoryLink, packKeys, parsedTerms, effectiveFiles, packMode, demoPages]
  );

  // Deduplicate against Link History first, then auto-shorten only if needed
  useEffect(() => {
    if (!isOpen || !longShareUrl) {
      return;
    }

    const packTitle = title.trim() || suggestedTitle;

    if (!forceSeparateLink) {
      const historyHit = findExistingHistoryLink(linkHistory, {
        packKey: packKeys.packKey,
        contentKey: packKeys.contentKey,
        longUrl: longShareUrl,
      });

      if (historyHit) {
        setReusedMatch(
          justCreatedInSessionRef.current === historyHit.item.id ? null : historyHit
        );
        setActiveHistoryId(historyHit.item.id);
        if (historyHit.item.shortUrl) {
          setShortUrl(historyHit.item.shortUrl);
          setShortenError(null);
          return;
        }
        if (!shortenerConfigured) {
          setShortUrl('');
          return;
        }
      } else {
        setReusedMatch(null);
      }
    }

    if (!shortenerConfigured) {
      setShortUrl('');
      return;
    }

    const cacheKey = `${longShareUrl}::${packTitle}`;
    if (!forceSeparateLink) {
      const cached = shortUrlCacheRef.current.get(cacheKey);
      if (cached) {
        setShortUrl(cached);
        setShortenError(null);
        return;
      }
    }

    const timer = setTimeout(() => {
      void requestShortLink(longShareUrl, packTitle, forceSeparateLink);
    }, 350);

    return () => clearTimeout(timer);
  }, [
    isOpen,
    longShareUrl,
    shortenerConfigured,
    title,
    suggestedTitle,
    forceSeparateLink,
    linkHistory,
    packKeys,
    requestShortLink,
  ]);

  if (!isOpen) return null;

  const displayShareUrl =
    !showFullUrl && shortUrl ? shortUrl : longShareUrl;

  const handleDomainChange = (value: string) => {
    setStudentDomainInput(value);
    persistSavedStudentDomain(value);
  };

  const ensureHistoryRecordedForUse = () => {
    if (activeHistoryId) {
      onRecordHistoryCopy(activeHistoryId);
      return;
    }
    if (!longShareUrl) return;
    const saved = onSaveHistoryLink({
      packKey: packKeys.packKey,
      contentKey: packKeys.contentKey,
      title: title.trim() || suggestedTitle,
      codes: parsedTerms,
      fileIds: effectiveFiles.map((f) => f.id),
      fileNames: effectiveFiles.map((f) => f.name),
      fileCount: effectiveFiles.length,
      longUrl: longShareUrl,
      shortUrl: shortUrl || '',
      incrementCopy: true,
      packMode,
      ...(packMode === 'demo' ? { demoPages } : {}),
    });
    setActiveHistoryId(saved.id);
  };

  const handleCopy = async () => {
    if (!displayShareUrl) return;
    try {
      await navigator.clipboard.writeText(displayShareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
      ensureHistoryRecordedForUse();
    } catch {
      const input = document.getElementById('student-share-url-input') as HTMLInputElement | null;
      if (input) {
        input.select();
        document.execCommand('copy');
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
        ensureHistoryRecordedForUse();
      }
    }
  };

  const whatsappText = encodeURIComponent(
    `${title.trim() || suggestedTitle}\nDownload files (${effectiveFiles.length}): ${displayShareUrl}`
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-link-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="share-link-modal-title"
                className="font-display text-base font-bold text-slate-900"
              >
                Create Student Download Link
              </h2>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {effectiveFiles.length} {effectiveFiles.length === 1 ? 'file' : 'files'} included
                {filesToShare.length > MAX_DIRECT_PACK_FILES
                  ? ` (first ${MAX_DIRECT_PACK_FILES} of ${filesToShare.length})`
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* History Deduplication Notice */}
          {reusedMatch && !forceSeparateLink && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex items-center justify-between gap-3 text-xs text-emerald-900">
              <div className="flex items-center gap-2 min-w-0">
                <History className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span className="truncate">
                  {reusedMatch.matchType === 'exact'
                    ? 'Reused existing link from history'
                    : 'Reused existing link for these same files'}
                  {reusedMatch.item.copyCount > 0
                    ? ` · Copied ${reusedMatch.item.copyCount}×`
                    : ''}
                </span>
              </div>
              {shortenerConfigured && (
                <button
                  type="button"
                  onClick={() => {
                    setForceSeparateLink(true);
                    setReusedMatch(null);
                    setActiveHistoryId(null);
                    void requestShortLink(
                      longShareUrl,
                      title.trim() || suggestedTitle,
                      true
                    );
                  }}
                  className="text-xs font-semibold text-emerald-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Create New Link
                </button>
              )}
            </div>
          )}

          {/* Link Type: Full Download vs Free Demo */}
          {marketingConfig?.demoEnabled !== false && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Link Access Rule
                </span>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPackMode('full');
                      setForceSeparateLink(false);
                    }}
                    className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      packMode === 'full'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Full Download
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPackMode('demo');
                      setForceSeparateLink(false);
                    }}
                    className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      packMode === 'demo'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Free Demo Only
                  </button>
                </div>
              </div>

              {packMode === 'demo' && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                  <span className="text-xs text-slate-600">
                    Students see only the first{' '}
                    <strong className="font-semibold text-slate-900">
                      {demoPages} {demoPages === 1 ? 'page' : 'pages'}
                    </strong>{' '}
                    {marketingConfig?.demoWatermarkEnabled !== false ? 'with watermark' : ''}
                    {marketingConfig?.demoAllowDownload ? ' (sample downloadable)' : ' (preview only)'}.
                  </span>
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor="share-demo-pages-input"
                      className="text-xs font-medium text-slate-700"
                    >
                      Pages:
                    </label>
                    <input
                      id="share-demo-pages-input"
                      type="number"
                      min={1}
                      max={15}
                      value={demoPages}
                      onChange={(e) =>
                        setDemoPages(clampDemoPages(e.target.value, 2))
                      }
                      className="w-16 px-2 py-1 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>
              )}

              {demoError && (
                <p className="text-xs text-red-700 font-medium">{demoError}</p>
              )}
            </div>
          )}

          {/* Student Page Title */}
          <div>
            <label
              htmlFor="share-pack-title-input"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Title shown to students
            </label>
            <input
              id="share-pack-title-input"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setForceSeparateLink(false);
              }}
              placeholder="e.g. BA Semester 3 Notes & Assignments"
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white transition-colors"
            />
          </div>

          {/* Student-Only Domain Input */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="student-domain-base-input"
                className="text-xs font-semibold text-slate-700"
              >
                Student-Only Domain URL (target for short link)
              </label>
              {studentDomainInput.trim() && (
                <button
                  type="button"
                  onClick={() => handleDomainChange('')}
                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <input
              id="student-domain-base-input"
              type="url"
              value={studentDomainInput}
              onChange={(e) => handleDomainChange(e.target.value)}
              placeholder="e.g. https://student-files.vercel.app (optional)"
              className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white transition-colors"
            />
            <p className="mt-1 text-xs text-slate-500">
              {normalizedCustomBase
                ? 'Target link points to your Student-Only domain before shortening.'
                : studentDomainInput.trim()
                ? 'Enter a valid https:// domain URL.'
                : 'Optional: Paste your Student-Only Vercel domain above (with VITE_APP_MODE=student).'}
            </p>
          </div>

          {/* Included Files Preview */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div className="text-xs font-semibold text-slate-700 mb-2">
              Included Files ({effectiveFiles.length})
            </div>
            <ul className="space-y-1 max-h-28 overflow-y-auto text-xs text-slate-600">
              {effectiveFiles.slice(0, 8).map((file) => (
                <li key={file.id} className="flex items-center gap-2 truncate">
                  <FileText className="w-3.5 h-3.5 text-red-500 shrink-0" />
                  <span className="truncate">{file.name}</span>
                </li>
              ))}
              {effectiveFiles.length > 8 && (
                <li className="text-slate-500 font-mono pl-5">
                  +{effectiveFiles.length - 8} more files
                </li>
              )}
            </ul>
          </div>

          {/* Generated Share Link */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="student-share-url-input"
                className="text-xs font-semibold text-slate-700"
              >
                {shortUrl && !showFullUrl
                  ? 'Shortened Student Download Link'
                  : 'Shareable Student Download Link'}
              </label>
              <div className="flex items-center gap-2">
                {isShortening && (
                  <span className="inline-flex items-center gap-1 text-xs text-blue-600">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Shortening...</span>
                  </span>
                )}
                {shortUrl && (
                  <button
                    type="button"
                    onClick={() => setShowFullUrl((prev) => !prev)}
                    className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                  >
                    {showFullUrl ? 'Use short link' : 'Show full link'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                id="student-share-url-input"
                type="text"
                readOnly
                value={
                  isPreparingDemo
                    ? 'Encrypting Demo PDF tokens...'
                    : isShortening && !shortUrl
                    ? 'Creating short link...'
                    : displayShareUrl || 'Generating link...'
                }
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={handleCopy}
                disabled={!displayShareUrl}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                  copied
                    ? 'bg-emerald-600 text-white'
                    : 'bg-blue-600 hover:bg-blue-700 text-white'
                }`}
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>

            {shortenError ? (
              <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-amber-700">
                <span>{shortenError}</span>
                <button
                  type="button"
                  onClick={() =>
                    void requestShortLink(
                      longShareUrl,
                      title.trim() || suggestedTitle,
                      forceSeparateLink
                    )
                  }
                  className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              </div>
            ) : !shortenerConfigured ? (
              <p className="mt-1.5 text-xs text-slate-500">
                Add <span className="font-mono text-slate-700">SHORTENER_BASE_URL</span> &amp;{' '}
                <span className="font-mono text-slate-700">SHORTENER_API_KEY</span> in server settings to auto-shorten links.
              </p>
            ) : (
              <p className="mt-1.5 text-xs text-slate-500">
                Students opening this link see only these exact files—no team workspace, login, or folder search.
              </p>
            )}
          </div>

          {/* Quick Share & Preview Actions */}
          {displayShareUrl && (
            <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
              <a
                href={`https://wa.me/?text=${whatsappText}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={ensureHistoryRecordedForUse}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Share on WhatsApp</span>
              </a>

              <a
                href={displayShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors"
              >
                <span>Open Student Page</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
