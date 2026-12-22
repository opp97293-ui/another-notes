import React, { useEffect, useState } from 'react';
import {
  X,
  Download,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Loader2,
  AlertCircle,
  FileText,
  Check,
  LogIn,
  ShoppingBag,
} from 'lucide-react';
import {
  formatBytes,
  getPreviewCapability,
  type IndexedDriveFile,
} from '../utils/driveSearch';
import { DriveApiError, fetchDriveFilePreviewBlob } from '../utils/driveApi';
import { PdfCanvasViewer } from './PdfCanvasViewer';

interface PdfPreviewDrawerProps {
  file: IndexedDriveFile | null;
  hasPrev: boolean;
  hasNext: boolean;
  currentIndex: number;
  totalCount: number;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onDownload: (file: IndexedDriveFile) => void;
  isDownloading: boolean;
  isDownloaded: boolean;
  accessToken: string | null;
  onRequestSignIn: () => void;
  onSessionExpired: (message: string) => void;
  isDemoMode?: boolean;
  demoPages?: number;
  demoBuyCtaText?: string;
  demoBuyHref?: string;
}

export const PdfPreviewDrawer: React.FC<PdfPreviewDrawerProps> = ({
  file,
  hasPrev,
  hasNext,
  currentIndex,
  totalCount,
  onPrev,
  onNext,
  onClose,
  onDownload,
  isDownloading,
  isDownloaded,
  accessToken,
  onRequestSignIn,
  onSessionExpired,
  isDemoMode = false,
  demoPages,
  demoBuyCtaText = 'Get Full PDF on WhatsApp',
  demoBuyHref = '',
}) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const rawPreviewKind = file ? getPreviewCapability(file) : 'other';
  const previewKind = file?.demoToken ? 'pdf' : rawPreviewKind;
  const isDemoFile = Boolean(file?.demoToken) || isDemoMode;
  const canDownloadFile = !isDemoFile || Boolean(file?.demoAllowDownload);

  const onSessionExpiredRef = React.useRef(onSessionExpired);
  const onCloseRef = React.useRef(onClose);
  onSessionExpiredRef.current = onSessionExpired;
  onCloseRef.current = onClose;

  // Keyboard navigation: Escape closes, Left/Right steps between files
  useEffect(() => {
    if (!file) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      } else if (e.key === 'ArrowLeft' && hasPrev) {
        e.preventDefault();
        onPrev();
      } else if (e.key === 'ArrowRight' && hasNext) {
        e.preventDefault();
        onNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [file, hasPrev, hasNext, onPrev, onNext]);

  useEffect(() => {
    setErrorMsg(null);
    setNeedsAuth(false);
  }, [file?.id]);

  const usePublicDriveEmbed = !accessToken && previewKind === 'pdf' && !file?.demoToken;
  const publicEmbedUrl = usePublicDriveEmbed && file
    ? `https://drive.google.com/file/d/${encodeURIComponent(file.id)}/preview`
    : null;

  // Load blob preview (authenticated mode or public images) and revoke object URL cleanly
  useEffect(() => {
    if (!file) {
      setObjectUrl(null);
      setPdfBlob(null);
      setErrorMsg(null);
      setNeedsAuth(false);
      return;
    }

    if (usePublicDriveEmbed || previewKind === 'other') {
      setObjectUrl(null);
      setPdfBlob(null);
      setErrorMsg(null);
      setNeedsAuth(false);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;

    const loadPreview = async () => {
      setIsLoading(true);
      setErrorMsg(null);
      setNeedsAuth(false);
      setObjectUrl(null);
      setPdfBlob(null);

      try {
        const { blob } = await fetchDriveFilePreviewBlob(file, accessToken);
        if (cancelled) return;

        if (previewKind === 'pdf') {
          setPdfBlob(blob);
        } else {
          createdUrl = URL.createObjectURL(blob);
          setObjectUrl(createdUrl);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof DriveApiError && err.status === 401) {
          onSessionExpiredRef.current(err.message);
          onCloseRef.current();
          return;
        }
        if (err instanceof DriveApiError && err.requiresAuth) {
          setNeedsAuth(true);
        }
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to load preview for this file.'
        );
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    loadPreview();

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [file?.id, previewKind, reloadNonce, accessToken, usePublicDriveEmbed]);

  if (!file) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview of ${file.name}`}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl h-full bg-white border-l border-slate-200 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Preview Header */}
        <header className="px-4 sm:px-6 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white shrink-0">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
              {file.name}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
              <span className="truncate max-w-[220px]">{file.folderPath}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{file.extensionLabel}</span>
              {(file.isGoogleWorkspaceDoc || file.sizeBytes > 0) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {file.isGoogleWorkspaceDoc
                      ? 'Export PDF'
                      : formatBytes(file.sizeBytes)}
                  </span>
                </>
              )}
              {totalCount > 1 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {currentIndex + 1} / {totalCount}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Prev / Next Navigation */}
            <div className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50">
              <button
                type="button"
                onClick={onPrev}
                disabled={!hasPrev}
                aria-label="Previous file"
                title="Previous file (Left Arrow)"
                className="p-1.5 text-slate-600 hover:text-slate-900 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="w-px h-4 bg-slate-200" aria-hidden="true" />
              <button
                type="button"
                onClick={onNext}
                disabled={!hasNext}
                aria-label="Next file"
                title="Next file (Right Arrow)"
                className="p-1.5 text-slate-600 hover:text-slate-900 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {canDownloadFile && (
              <button
                type="button"
                onClick={() => onDownload(file)}
                disabled={isDownloading}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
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
                  {isDownloading ? 'Saving...' : isDownloaded ? 'Downloaded' : 'Download'}
                </span>
              </button>
            )}

            {isDemoFile && demoBuyHref && (
              <a
                href={demoBuyHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>{demoBuyCtaText}</span>
              </a>
            )}

            {!isDemoFile && file.webViewLink && (
              <a
                href={file.webViewLink}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open ${file.name} in Google Drive`}
                title="Open in Google Drive"
                className="p-2 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              title="Close (Esc)"
              className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {isDemoFile && (
          <div className="px-4 sm:px-6 py-2 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 shrink-0">
            <span>
              Demo Preview · Showing first{' '}
              <strong className="font-semibold">{demoPages || 2}</strong>{' '}
              {(demoPages || 2) === 1 ? 'page' : 'pages'} only.
            </span>
            {!canDownloadFile && (
              <span className="text-amber-700 font-medium">Preview-only mode</span>
            )}
          </div>
        )}

        {/* Preview Viewport */}
        <div className="flex-1 min-h-0 bg-slate-100 flex items-center justify-center overflow-hidden">
          {isLoading ? (
            <div className="flex flex-col items-center gap-2.5 text-slate-600 p-6">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
              <p className="text-xs font-medium">Loading file preview...</p>
            </div>
          ) : errorMsg ? (
            <div className="max-w-md mx-auto p-6 bg-white border border-slate-200 rounded-xl text-center space-y-3">
              <AlertCircle className="w-6 h-6 text-red-600 mx-auto" />
              <h3 className="text-sm font-semibold text-slate-900">
                Preview unavailable
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">{errorMsg}</p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {needsAuth && (
                  <button
                    type="button"
                    onClick={onRequestSignIn}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Sign in with Google</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg cursor-pointer"
                >
                  Retry Preview
                </button>
                {canDownloadFile && (
                  <button
                    type="button"
                    onClick={() => onDownload(file)}
                    className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                  >
                    Download Instead
                  </button>
                )}
              </div>
            </div>
          ) : previewKind === 'pdf' && pdfBlob ? (
            <PdfCanvasViewer
              blob={pdfBlob}
              title={file.name}
              preventContextMenu={isDemoFile && !canDownloadFile}
            />
          ) : previewKind === 'pdf' && publicEmbedUrl ? (
            <iframe
              src={publicEmbedUrl}
              title={`PDF preview of ${file.name}`}
              allow="autoplay"
              className="w-full h-full border-0 bg-slate-100"
            />
          ) : previewKind === 'image' && objectUrl ? (
            <div className="w-full h-full p-6 flex items-center justify-center overflow-auto">
              <img
                src={objectUrl}
                alt={file.name}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-full object-contain rounded-lg shadow-xs bg-white"
              />
            </div>
          ) : (
            <div className="max-w-md mx-auto p-6 bg-white border border-slate-200 rounded-xl text-center space-y-3">
              <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                <FileText className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900">
                Inline preview is for PDF, Docs, Slides &amp; Images
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {file.extensionLabel} files cannot render directly inside the browser frame. Download it directly or open in Google Drive.
              </p>
              <div className="flex items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => onDownload(file)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download File</span>
                </button>
                {file.webViewLink && (
                  <a
                    href={file.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg"
                  >
                    <span>Open in Drive</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
