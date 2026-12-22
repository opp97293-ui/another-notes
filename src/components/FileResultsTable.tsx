import React from 'react';
import {
  Download,
  ExternalLink,
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  Archive,
  File,
  Folder,
  Check,
  Loader2,
  FolderArchive,
  SearchX,
  Eye,
  Link2,
} from 'lucide-react';
import {
  buildHighlightParts,
  formatBytes,
  formatDriveDate,
  type IndexedDriveFile,
  type IndexedDriveFolder,
  type MatchedDriveFile,
} from '../utils/driveSearch';

interface FileResultsTableProps {
  matchedFiles: MatchedDriveFile[];
  matchedFolders: IndexedDriveFolder[];
  selectedFileIds: Set<string>;
  onToggleFileSelect: (fileId: string) => void;
  onSelectAllMatched: () => void;
  onClearSelection: () => void;
  onSelectFolder: (folderId: string) => void;
  onPreviewFile: (file: IndexedDriveFile) => void;
  onDownloadSingle: (file: IndexedDriveFile) => void;
  onDownloadBatchFiles: (files: IndexedDriveFile[]) => void;
  onDownloadBatchZip: (files: IndexedDriveFile[]) => void;
  onOpenShareModal: () => void;
  downloadingFileIds: Set<string>;
  downloadedFileIds: Set<string>;
  batchProgress: {
    active: boolean;
    mode: 'files' | 'zip';
    completed: number;
    total: number;
    currentName: string;
  } | null;
  isIndexing: boolean;
  query: string;
  parsedTerms: string[];
  totalIndexedFiles: number;
  rootFolderId: string;
  onResyncFolder: () => void;
  onResetFilters: () => void;
}

function getFileIcon(file: IndexedDriveFile) {
  if (file.category === 'pdf') {
    return <FileText className="w-4 h-4 text-red-600 shrink-0" />;
  }
  if (file.extensionLabel === 'GSHEET' || file.name.toLowerCase().endsWith('.xlsx') || file.name.toLowerCase().endsWith('.csv')) {
    return <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />;
  }
  if (file.category === 'document') {
    return <FileText className="w-4 h-4 text-blue-600 shrink-0" />;
  }
  if (file.category === 'image') {
    return <ImageIcon className="w-4 h-4 text-amber-600 shrink-0" />;
  }
  if (file.category === 'archive') {
    return <Archive className="w-4 h-4 text-slate-600 shrink-0" />;
  }
  return <File className="w-4 h-4 text-slate-500 shrink-0" />;
}

function HighlightedName({ name, terms }: { name: string; terms: string[] }) {
  const parts = buildHighlightParts(name, terms);
  return (
    <span>
      {parts.map((part, i) =>
        part.matched ? (
          <mark
            key={i}
            className="bg-amber-100 text-slate-900 font-semibold rounded-xs px-0.5"
          >
            {part.text}
          </mark>
        ) : (
          <React.Fragment key={i}>{part.text}</React.Fragment>
        )
      )}
    </span>
  );
}

export const FileResultsTable: React.FC<FileResultsTableProps> = ({
  matchedFiles,
  matchedFolders,
  selectedFileIds,
  onToggleFileSelect,
  onSelectAllMatched,
  onClearSelection,
  onSelectFolder,
  onPreviewFile,
  onDownloadSingle,
  onDownloadBatchFiles,
  onDownloadBatchZip,
  onOpenShareModal,
  downloadingFileIds,
  downloadedFileIds,
  batchProgress,
  isIndexing,
  query,
  parsedTerms,
  totalIndexedFiles,
  rootFolderId,
  onResyncFolder,
  onResetFilters,
}) => {
  const allMatchedSelected =
    matchedFiles.length > 0 &&
    matchedFiles.every((m) => selectedFileIds.has(m.file.id));

  const targetBatchFiles =
    selectedFileIds.size > 0
      ? matchedFiles
          .filter((m) => selectedFileIds.has(m.file.id))
          .map((m) => m.file)
      : matchedFiles.map((m) => m.file);

  const isBatchActive = Boolean(batchProgress?.active);

  return (
    <div className="space-y-4">
      {/* Matching Subfolders Jump Strip */}
      {matchedFolders.length > 0 && (
        <section
          aria-label="Matching subfolders"
          className="bg-white border border-slate-200 rounded-xl p-4"
        >
          <h3 className="text-xs font-semibold text-slate-700 mb-2.5">
            Matching Subfolders ({matchedFolders.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            {matchedFolders.slice(0, 12).map((folder) => (
              <button
                key={folder.id}
                type="button"
                onClick={() => onSelectFolder(folder.id)}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 border border-slate-200 hover:border-blue-200 rounded-lg transition-colors cursor-pointer"
              >
                <Folder className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>{folder.path}</span>
                <span className="font-mono tabular-nums text-slate-400">
                  {folder.totalFileCount}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Batch Download Bar */}
      {matchedFiles.length > 0 && (
        <section
          aria-label="Batch download actions"
          className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 text-xs">
            <span className="font-semibold text-slate-900 tabular-nums">
              {selectedFileIds.size > 0
                ? `${selectedFileIds.size} selected`
                : `${matchedFiles.length} matched`}
            </span>
            <span aria-hidden="true" className="text-slate-300">
              |
            </span>
            {allMatchedSelected ? (
              <button
                type="button"
                onClick={onClearSelection}
                className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
              >
                Clear selection
              </button>
            ) : (
              <button
                type="button"
                onClick={onSelectAllMatched}
                className="text-blue-600 hover:underline font-medium cursor-pointer"
              >
                Select all {matchedFiles.length}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isBatchActive && batchProgress ? (
              <div className="flex items-center gap-2 text-xs text-blue-700 font-medium">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="font-mono tabular-nums">
                  {batchProgress.mode === 'zip' ? 'Packing ZIP' : 'Downloading'}{' '}
                  {batchProgress.completed}/{batchProgress.total}
                </span>
                <span className="text-slate-500 truncate max-w-[160px] hidden sm:inline">
                  {batchProgress.currentName}
                </span>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onOpenShareModal}
                  disabled={targetBatchFiles.length === 0 || isBatchActive}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-white hover:bg-blue-50 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>
                    {selectedFileIds.size > 0
                      ? `Share Link (${targetBatchFiles.length})`
                      : `Share Download Link (${targetBatchFiles.length})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onDownloadBatchFiles(targetBatchFiles)}
                  disabled={targetBatchFiles.length === 0 || isBatchActive}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {selectedFileIds.size > 0
                      ? `Download Selected (${targetBatchFiles.length})`
                      : `Download All (${targetBatchFiles.length})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onDownloadBatchZip(targetBatchFiles)}
                  disabled={targetBatchFiles.length === 0 || isBatchActive}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <FolderArchive className="w-3.5 h-3.5" />
                  <span>
                    {selectedFileIds.size > 0
                      ? `Download ZIP (${targetBatchFiles.length})`
                      : `Download All as ZIP (${targetBatchFiles.length})`}
                  </span>
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {/* Results Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {isIndexing && matchedFiles.length === 0 ? (
          <div className="p-4 space-y-3" aria-label="Loading files">
            {[1, 2, 3, 4, 5].map((idx) => (
              <div
                key={idx}
                className="h-11 bg-slate-100 rounded-lg animate-pulse"
              />
            ))}
          </div>
        ) : matchedFiles.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <SearchX className="w-5 h-5" />
            </div>
            {totalIndexedFiles === 0 && !isIndexing ? (
              <>
                <h3 className="text-sm font-semibold text-slate-900 mb-1.5">
                  No files returned by Google Drive yet
                </h3>
                <p className="text-xs text-slate-600 max-w-md mx-auto mb-5 leading-relaxed">
                  Subfolders were detected, but Google Drive API returned 0 files inside them. If this is an &ldquo;Anyone with the link&rdquo; folder owned by someone else, open the subfolders once in Google Drive (or add a shortcut to My Drive), then click Re-sync Folder.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <a
                    href={`https://drive.google.com/drive/folders/${encodeURIComponent(rootFolderId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors"
                  >
                    <span>Open Folder in Drive</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={onResyncFolder}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
                  >
                    Re-sync Folder
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3 className="text-sm font-semibold text-slate-900 mb-1">
                  No matching files found
                </h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto mb-4">
                  {query.trim()
                    ? 'Try adjusting your search keywords, switching folder scope to "All", or resetting file type filters.'
                    : 'This folder does not contain any files matching the active filter.'}
                </p>
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  Reset Search & Filters
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 pl-4 pr-2 w-10">
                    <input
                      type="checkbox"
                      checked={allMatchedSelected}
                      onChange={() =>
                        allMatchedSelected
                          ? onClearSelection()
                          : onSelectAllMatched()
                      }
                      aria-label="Select all matched files"
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-600 cursor-pointer"
                    />
                  </th>
                  <th className="py-2.5 px-3">File Name</th>
                  <th className="py-2.5 px-3 hidden md:table-cell">Folder</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    Type & Size
                  </th>
                  <th className="py-2.5 px-3 text-right hidden sm:table-cell whitespace-nowrap">
                    Modified
                  </th>
                  <th className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {matchedFiles.map(({ file, matchedTerms }) => {
                  const isSelected = selectedFileIds.has(file.id);
                  const isDownloading = downloadingFileIds.has(file.id);
                  const isDownloaded = downloadedFileIds.has(file.id);

                  return (
                    <tr
                      key={file.id}
                      className={`transition-colors ${
                        isSelected
                          ? 'bg-blue-50/40 hover:bg-blue-50/70'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-2 align-middle">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleFileSelect(file.id)}
                          aria-label={`Select ${file.name}`}
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-600 cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-3 align-middle min-w-[200px] max-w-md">
                        <div className="flex items-start gap-2.5">
                          <div className="mt-0.5">{getFileIcon(file)}</div>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onPreviewFile(file)}
                              className="text-left font-medium text-slate-900 hover:text-blue-700 hover:underline break-words leading-snug cursor-pointer"
                            >
                              <HighlightedName
                                name={file.name}
                                terms={parsedTerms}
                              />
                            </button>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 md:hidden">
                              <span>{file.folderPath}</span>
                              {matchedTerms.length > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono text-blue-700">
                                    Matched: {matchedTerms.join(', ')}
                                  </span>
                                </>
                              )}
                            </div>
                            {matchedTerms.length > 0 && (
                              <div className="hidden md:block mt-0.5 text-xs text-blue-700 font-mono">
                                Matched: {matchedTerms.join(', ')}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-middle hidden md:table-cell text-xs text-slate-600 max-w-[220px] truncate">
                        {file.folderPath}
                      </td>
                      <td className="py-2.5 px-3 align-middle text-right whitespace-nowrap">
                        <span className="text-xs font-mono tabular-nums text-slate-600">
                          {file.extensionLabel}
                          {(file.isGoogleWorkspaceDoc || file.sizeBytes > 0) && (
                            <>
                              <span aria-hidden="true" className="mx-1.5 text-slate-300">
                                ·
                              </span>
                              {file.isGoogleWorkspaceDoc
                                ? 'Export PDF'
                                : formatBytes(file.sizeBytes)}
                            </>
                          )}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 align-middle text-right hidden sm:table-cell whitespace-nowrap text-xs font-mono tabular-nums text-slate-500">
                        {formatDriveDate(file.modifiedTime)}
                      </td>
                      <td className="py-2.5 pl-3 pr-4 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onPreviewFile(file)}
                            aria-label={`Preview ${file.name}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Preview</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onDownloadSingle(file)}
                            disabled={isDownloading}
                            aria-label={`Download ${file.name}`}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-60 ${
                              isDownloaded
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-white text-slate-800 border-slate-200 hover:border-blue-600 hover:text-blue-700'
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
                                ? 'Saved'
                                : 'Download'}
                            </span>
                          </button>

                          {file.webViewLink && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open ${file.name} in Google Drive`}
                              title="Open in Google Drive"
                              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
