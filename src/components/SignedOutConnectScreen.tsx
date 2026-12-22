import React, { useState } from 'react';
import { FolderSearch, Layers, Download, AlertCircle, Link2, Check, ExternalLink } from 'lucide-react';
import {
  DEFAULT_DRIVE_FOLDER_URL,
  extractDriveFolderId,
} from '../utils/driveSearch';
import type { FormattedAuthNotice } from '../utils/authErrors';

interface SignedOutConnectScreenProps {
  folderUrlInput: string;
  onFolderUrlChange: (url: string) => void;
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: FormattedAuthNotice | null;
}

export const SignedOutConnectScreen: React.FC<SignedOutConnectScreenProps> = ({
  folderUrlInput,
  onFolderUrlChange,
  onSignIn,
  isSigningIn,
  notice,
}) => {
  const [urlError, setUrlError] = useState<string | null>(null);
  const parsedId = extractDriveFolderId(folderUrlInput);

  const handleUrlBlur = () => {
    if (!folderUrlInput.trim()) {
      onFolderUrlChange(DEFAULT_DRIVE_FOLDER_URL);
      setUrlError(null);
      return;
    }
    if (!extractDriveFolderId(folderUrlInput)) {
      setUrlError('Enter a valid Google Drive folder URL or folder ID.');
    } else {
      setUrlError(null);
    }
  };

  const handleConnectClick = () => {
    if (!parsedId) {
      setUrlError('Enter a valid Google Drive folder URL or folder ID before signing in.');
      return;
    }
    setUrlError(null);
    onSignIn();
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar Contract: Single-row 3-zone header */}
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            DriveVault
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#capabilities" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Folder Indexing
            </a>
            <a href="#capabilities" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Multi-Code Search
            </a>
            <a href="#capabilities" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Direct Downloads
            </a>
          </nav>
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleConnectClick}
              disabled={isSigningIn}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60 cursor-pointer"
            >
              {isSigningIn ? 'Connecting...' : 'Connect Drive'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8 lg:py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start lg:items-center">
          {/* Intro Copy */}
          <section className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-xs font-medium text-blue-700 tracking-wide mb-2.5">
              Google Drive Workspace Tool
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight mb-3.5 [text-wrap:balance]">
              Search inside your linked Drive folders and download files in seconds.
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
              Connect your Google account with read-only Drive permission to index your linked folder tree, scope searches to specific subfolders like Notes or Assignments, and batch-download matched PDFs or documents directly.
            </p>

            {/* Desktop Capabilities (shown below intro on lg+) */}
            <div id="capabilities" className="hidden lg:block space-y-5 border-t border-slate-200 pt-6 mt-8">
              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-blue-600">
                  <FolderSearch className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Folder-Scoped Real-Time Search
                  </h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Pick any subfolder inside the linked Drive directory and filter files instantly as you type without leaving the folder scope.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-blue-600">
                  <Layers className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Multi-Code Batch Matching
                  </h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Paste multiple course codes or filenames separated by commas or new lines to pull all matching files at once.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-blue-600">
                  <Download className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Direct File & ZIP Downloads
                  </h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Download individual PDFs in one click or bundle every matched file into a single organized ZIP archive.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Connect Card (above mobile capabilities, right column on desktop) */}
          <section className="lg:col-span-5 flex flex-col justify-center">
            <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-xs">
              <h2 className="font-display text-xl font-bold text-slate-900 mb-1.5">
                Connect Google Drive
              </h2>
              <p className="text-sm text-slate-600 mb-6">
                Sign in with Google to access the linked folder in read-only mode.
              </p>

              <div className="mb-6">
                <label
                  htmlFor="connect-folder-url"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Target Google Drive Folder Link
                </label>
                <div className="relative">
                  <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="connect-folder-url"
                    type="url"
                    value={folderUrlInput}
                    onChange={(e) => {
                      onFolderUrlChange(e.target.value);
                      if (urlError) setUrlError(null);
                    }}
                    onBlur={handleUrlBlur}
                    placeholder={DEFAULT_DRIVE_FOLDER_URL}
                    className="w-full pl-9 pr-3 py-2.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-blue-600 focus:bg-white transition-colors"
                  />
                </div>

                <div className="mt-2 flex items-start justify-between gap-2 text-xs">
                  {urlError ? (
                    <p className="text-red-600 flex items-center gap-1.5" role="alert">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{urlError}</span>
                    </p>
                  ) : parsedId ? (
                    <span className="flex items-center gap-1 text-emerald-700 font-medium">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Folder ID: <span className="font-mono">{parsedId}</span>
                      </span>
                    </span>
                  ) : (
                    <span className="text-slate-500">
                      Paste a Google Drive folder link or ID.
                    </span>
                  )}
                  {folderUrlInput !== DEFAULT_DRIVE_FOLDER_URL && (
                    <button
                      type="button"
                      onClick={() => {
                        onFolderUrlChange(DEFAULT_DRIVE_FOLDER_URL);
                        setUrlError(null);
                      }}
                      className="text-blue-600 hover:underline font-medium shrink-0 cursor-pointer"
                    >
                      Reset default
                    </button>
                  )}
                </div>
              </div>

              {notice && (
                <div
                  className="mb-5 p-3.5 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900 flex items-start gap-2.5"
                  role="alert"
                >
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1.5">
                    <p className="leading-relaxed">{notice.message}</p>
                    {notice.showOpenInNewTabHint && typeof window !== 'undefined' && (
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
              )}

              <div className="flex flex-col items-stretch">
                <button
                  type="button"
                  onClick={handleConnectClick}
                  disabled={isSigningIn}
                  className="gsi-material-button w-full"
                  aria-label="Sign in with Google"
                >
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        style={{ display: 'block' }}
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">
                      {isSigningIn ? 'Signing in...' : 'Sign in with Google'}
                    </span>
                  </div>
                </button>
              </div>

              <p className="mt-4 text-xs text-slate-500 text-center leading-relaxed">
                Read-only access (<span className="font-mono">drive.readonly</span>). Only files inside the folder you select are indexed and downloaded.
              </p>
            </div>
          </section>

          {/* Mobile Capabilities (shown below connect card on <lg) */}
          <section className="lg:hidden space-y-5 border-t border-slate-200 pt-6">
            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-blue-600">
                <FolderSearch className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Folder-Scoped Real-Time Search
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  Pick any subfolder inside the linked Drive directory and filter files instantly as you type without leaving the folder scope.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-blue-600">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Multi-Code Batch Matching
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  Paste multiple course codes or filenames separated by commas or new lines to pull all matching files at once.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-blue-600">
                <Download className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Direct File & ZIP Downloads
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  Download individual PDFs in one click or bundle every matched file into a single organized ZIP archive.
                </p>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
