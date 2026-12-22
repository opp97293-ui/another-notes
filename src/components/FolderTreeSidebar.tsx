import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  ChevronDown,
  Folder,
  FolderOpen,
  Search,
  Link2,
  Plus,
  Trash2,
  Bookmark,
  AlertCircle,
} from 'lucide-react';
import {
  extractDriveFolderId,
  type FileCategory,
  type IndexedDriveFolder,
} from '../utils/driveSearch';
import type { SavedDriveLink } from '../utils/savedFolders';

interface FolderTreeSidebarProps {
  tree: IndexedDriveFolder | null;
  selectedFolderId: string;
  onSelectFolder: (folderId: string) => void;
  categoryFilter: FileCategory | 'all';
  onCategoryChange: (cat: FileCategory | 'all') => void;
  categoryCounts: Record<FileCategory | 'all', number>;
  savedLinks: SavedDriveLink[];
  activeFolderUrl: string;
  onSelectSavedLink: (link: SavedDriveLink) => void;
  onAddSavedLink: (url: string, label?: string) => string | null;
  onRemoveSavedLink: (folderId: string) => void;
  isIndexing: boolean;
}

const CATEGORY_OPTIONS: Array<{ id: FileCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All File Types' },
  { id: 'pdf', label: 'PDF Documents' },
  { id: 'document', label: 'Docs, Slides & Sheets' },
  { id: 'image', label: 'Images' },
  { id: 'archive', label: 'ZIP & Archives' },
  { id: 'other', label: 'Other Files' },
];

export const FolderTreeSidebar: React.FC<FolderTreeSidebarProps> = ({
  tree,
  selectedFolderId,
  onSelectFolder,
  categoryFilter,
  onCategoryChange,
  categoryCounts,
  savedLinks,
  activeFolderUrl,
  onSelectSavedLink,
  onAddSavedLink,
  onRemoveSavedLink,
  isIndexing,
}) => {
  const [folderFilter, setFolderFilter] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [showAddForm, setShowAddForm] = useState(false);
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [addError, setAddError] = useState<string | null>(null);

  const activeFolderId = extractDriveFolderId(activeFolderUrl);

  const toggleExpand = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const isNodeExpanded = (node: IndexedDriveFolder) => {
    if (folderFilter.trim()) return true;
    if (node.depth === 0) return true;
    return expandedIds.has(node.id);
  };

  const normalizedFilter = folderFilter.trim().toLowerCase();

  const matchesFilterOrHasMatchingDescendant = useMemo(() => {
    const cache = new Map<string, boolean>();
    const check = (node: IndexedDriveFolder): boolean => {
      if (!normalizedFilter) return true;
      if (cache.has(node.id)) return cache.get(node.id)!;
      const selfMatches = node.name.toLowerCase().includes(normalizedFilter);
      const childMatches = node.children.some((c) => check(c));
      const res = selfMatches || childMatches;
      cache.set(node.id, res);
      return res;
    };
    return check;
  }, [normalizedFilter]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = onAddSavedLink(newLinkUrl, newLinkLabel);
    if (err) {
      setAddError(err);
      return;
    }
    setAddError(null);
    setNewLinkUrl('');
    setNewLinkLabel('');
    setShowAddForm(false);
  };

  const renderFolderNode = (node: IndexedDriveFolder) => {
    if (node.depth > 0 && !matchesFilterOrHasMatchingDescendant(node)) {
      return null;
    }

    const isSelected = selectedFolderId === node.id;
    const hasChildren = node.children.length > 0;
    const expanded = isNodeExpanded(node);

    return (
      <div key={node.id}>
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => onSelectFolder(node.id)}
            style={{ paddingLeft: `${Math.min(node.depth, 5) * 14 + 8}px` }}
            className={`w-full flex items-center justify-between gap-2 pr-2.5 py-2 rounded-lg text-left text-sm transition-colors cursor-pointer ${
              isSelected
                ? 'bg-blue-50 text-blue-700 font-semibold'
                : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <span className="flex items-center gap-1.5 min-w-0">
              {hasChildren ? (
                <span
                  role="button"
                  tabIndex={-1}
                  aria-label={expanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
                  onClick={(e) => toggleExpand(node.id, e)}
                  className="p-0.5 rounded hover:bg-slate-200/70 text-slate-400 shrink-0"
                >
                  {expanded ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                </span>
              ) : (
                <span className="w-4.5 shrink-0" />
              )}
              {isSelected ? (
                <FolderOpen className="w-4 h-4 text-blue-600 shrink-0" />
              ) : (
                <Folder className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <span className="truncate">
                {node.depth === 0 ? `All in ${node.name}` : node.name}
              </span>
            </span>
            <span
              className={`text-xs font-mono tabular-nums shrink-0 ${
                isSelected ? 'text-blue-600' : 'text-slate-400'
              }`}
            >
              {node.totalFileCount}
            </span>
          </button>
        </div>

        {hasChildren && expanded && (
          <div className="mt-0.5">
            {node.children.map((child) => renderFolderNode(child))}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="w-full lg:w-76 shrink-0 bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-5 self-start">
      {/* Saved Drive Links Manager */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <h2 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
            <Bookmark className="w-3.5 h-3.5 text-blue-600" />
            <span>Saved Drive Links ({savedLinks.length})</span>
          </h2>
          <button
            type="button"
            onClick={() => {
              setShowAddForm((prev) => !prev);
              setAddError(null);
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showAddForm ? 'Cancel' : 'Add Link'}</span>
          </button>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleAddSubmit}
            className="mb-3 p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2"
          >
            <div>
              <label htmlFor="new-drive-url" className="sr-only">
                Google Drive folder URL or ID
              </label>
              <div className="relative">
                <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="new-drive-url"
                  type="text"
                  value={newLinkUrl}
                  onChange={(e) => {
                    setNewLinkUrl(e.target.value);
                    if (addError) setAddError(null);
                  }}
                  placeholder="Paste Drive folder link or ID..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>
            <div>
              <label htmlFor="new-drive-label" className="sr-only">
                Folder nickname (optional)
              </label>
              <input
                id="new-drive-label"
                type="text"
                value={newLinkLabel}
                onChange={(e) => setNewLinkLabel(e.target.value)}
                placeholder="Label (optional, e.g. Sem 4 Notes)"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-blue-600"
              />
            </div>
            {addError && (
              <p className="text-xs text-red-600 flex items-center gap-1" role="alert">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{addError}</span>
              </p>
            )}
            <button
              type="submit"
              disabled={isIndexing}
              className="w-full py-1.5 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors cursor-pointer disabled:opacity-60"
            >
              Save &amp; Open Folder
            </button>
          </form>
        )}

        <div className="space-y-1 max-h-44 overflow-y-auto -mx-1 px-1">
          {savedLinks.map((link) => {
            const isActive = activeFolderId === link.folderId;
            return (
              <div
                key={link.folderId}
                className={`group flex items-center justify-between gap-1.5 rounded-lg px-2.5 py-2 text-xs transition-colors ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectSavedLink(link)}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <div className="font-semibold truncate">{link.label}</div>
                  <div
                    className={`text-[11px] font-mono tabular-nums truncate ${
                      isActive ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {typeof link.fileCount === 'number'
                      ? `${link.fileCount} files`
                      : link.folderId.slice(0, 12) + '...'}
                  </div>
                </button>
                {savedLinks.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemoveSavedLink(link.folderId)}
                    aria-label={`Remove ${link.label}`}
                    title={`Remove ${link.label}`}
                    className={`p-1 rounded transition-colors shrink-0 cursor-pointer ${
                      isActive
                        ? 'text-slate-300 hover:text-white hover:bg-slate-800'
                        : 'text-slate-400 hover:text-red-600 hover:bg-white'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Subfolder Scope Selector */}
      <div className="border-t border-slate-200 pt-4">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-xs font-semibold text-slate-900">
            Select Folder Scope
          </h2>
          {tree && selectedFolderId !== tree.id && (
            <button
              type="button"
              onClick={() => onSelectFolder(tree.id)}
              className="text-xs text-blue-600 hover:underline cursor-pointer"
            >
              Show All
            </button>
          )}
        </div>

        <div className="relative mb-2.5">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={folderFilter}
            onChange={(e) => setFolderFilter(e.target.value)}
            placeholder="Filter folders (e.g. Notes)..."
            aria-label="Filter subfolders"
            className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white transition-colors"
          />
        </div>

        <div className="max-h-64 overflow-y-auto -mx-1 px-1 space-y-0.5">
          {isIndexing && !tree ? (
            <div className="space-y-2 py-1">
              <div className="h-8 bg-slate-100 rounded-lg animate-pulse" />
              <div className="h-8 bg-slate-100 rounded-lg animate-pulse w-5/6 ml-3" />
              <div className="h-8 bg-slate-100 rounded-lg animate-pulse w-4/6 ml-3" />
            </div>
          ) : tree ? (
            renderFolderNode(tree)
          ) : (
            <p className="text-xs text-slate-500 py-2">
              No folders loaded yet.
            </p>
          )}
        </div>
      </div>

      {/* File Type Filter */}
      <div className="border-t border-slate-200 pt-4">
        <h2 className="text-xs font-semibold text-slate-900 mb-2">
          File Type
        </h2>
        <div className="space-y-0.5">
          {CATEGORY_OPTIONS.map((opt) => {
            const active = categoryFilter === opt.id;
            const count = categoryCounts[opt.id] || 0;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onCategoryChange(opt.id)}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white font-semibold'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                <span
                  className={`font-mono tabular-nums ${
                    active ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
};
