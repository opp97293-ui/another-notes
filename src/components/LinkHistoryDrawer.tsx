import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileText,
  History,
  MessageCircle,
  Pin,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  filterHistoryLinks,
  type HistorySortTab,
  type LinkHistoryItem,
} from '../utils/linkHistory';

interface LinkHistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  links: LinkHistoryItem[];
  onCopyLink: (item: LinkHistoryItem) => void;
  onTogglePin: (id: string) => void;
  onDeleteLink: (id: string) => void;
}

function formatRelativeTime(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  if (diffMs < 60_000) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

export const LinkHistoryDrawer: React.FC<LinkHistoryDrawerProps> = ({
  isOpen,
  onClose,
  links,
  onCopyLink,
  onTogglePin,
  onDeleteLink,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<HistorySortTab>('top');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedFileListId, setExpandedFileListId] = useState<string | null>(null);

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

  const filteredLinks = useMemo(
    () => filterHistoryLinks(links, searchQuery, activeTab),
    [links, searchQuery, activeTab]
  );

  const pinnedCount = useMemo(
    () => links.filter((item) => item.pinned).length,
    [links]
  );

  if (!isOpen) return null;

  const handleCopy = async (item: LinkHistoryItem) => {
    const shareUrl = item.shortUrl || item.longUrl;
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // Clipboard API fallback ignored
    }
    setCopiedId(item.id);
    setTimeout(() => {
      setCopiedId((prev) => (prev === item.id ? null : prev));
    }, 2000);
    onCopyLink(item);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="link-history-drawer-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <History className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="link-history-drawer-title"
                className="font-display text-base font-bold text-slate-900 truncate"
              >
                Team Link History
              </h2>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {links.length} saved {links.length === 1 ? 'link' : 'links'} · Auto-reused for repeat codes
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close link history"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Tabs */}
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search subject code (e.g. mhd5), title, or file name..."
              className="w-full pl-9 pr-8 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear history search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'top', label: 'Top Used' },
                { id: 'recent', label: 'Recent' },
                { id: 'pinned', label: `Pinned (${pinnedCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50">
          {filteredLinks.length === 0 ? (
            <div className="py-12 px-4 text-center bg-white border border-slate-200 rounded-xl">
              <History className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
              <p className="text-sm font-semibold text-slate-800">
                {links.length === 0
                  ? 'No shared student links yet'
                  : 'No matching links found'}
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                {links.length === 0
                  ? 'When your team creates a student download link, it is saved here and reused automatically next time.'
                  : 'Try clearing the search query or switching tabs.'}
              </p>
            </div>
          ) : (
            filteredLinks.map((item) => {
              const shareUrl = item.shortUrl || item.longUrl;
              const isCopied = copiedId === item.id;
              const isExpanded = expandedFileListId === item.id;
              const whatsappHref = `https://wa.me/?text=${encodeURIComponent(
                `${item.title}\nDownload files (${item.fileCount}): ${shareUrl}`
              )}`;

              return (
                <article
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {item.pinned && (
                          <Pin className="w-3.5 h-3.5 text-amber-600 fill-amber-500 shrink-0" />
                        )}
                        <h3 className="text-sm font-semibold text-slate-900 truncate">
                          {item.title}
                        </h3>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
                        {item.fileCount} {item.fileCount === 1 ? 'file' : 'files'} · Copied{' '}
                        {item.copyCount}× · {formatRelativeTime(item.lastUsedAt)}
                        {item.packMode === 'demo' ? ` · Demo (${item.demoPages ?? 2}p)` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onTogglePin(item.id)}
                        title={item.pinned ? 'Unpin from Top Subject Links' : 'Pin to Top Subject Links'}
                        aria-label={item.pinned ? `Unpin ${item.title}` : `Pin ${item.title}`}
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                          item.pinned
                            ? 'text-amber-600 bg-amber-50 hover:bg-amber-100'
                            : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteLink(item.id)}
                        title="Remove from history"
                        aria-label={`Delete ${item.title} from history`}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* URL Display */}
                  <div className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2">
                    <span
                      className="text-xs font-mono text-slate-700 truncate"
                      title={shareUrl}
                    >
                      {item.shortUrl || item.longUrl}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedFileListId(isExpanded ? null : item.id)
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Files</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3 h-3" />
                      ) : (
                        <ChevronDown className="w-3 h-3" />
                      )}
                    </button>
                  </div>

                  {/* Expandable File Names */}
                  {isExpanded && item.fileNames.length > 0 && (
                    <ul className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1 max-h-32 overflow-y-auto text-xs text-slate-600">
                      {item.fileNames.map((name, idx) => (
                        <li key={`${item.id}_f_${idx}`} className="flex items-center gap-1.5 truncate">
                          <FileText className="w-3 h-3 text-red-500 shrink-0" />
                          <span className="truncate">{name}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopy(item)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                          isCopied
                            ? 'bg-emerald-600 text-white'
                            : 'bg-blue-600 hover:bg-blue-700 text-white'
                        }`}
                      >
                        {isCopied ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{isCopied ? 'Copied' : 'Copy Link'}</span>
                      </button>

                      <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => onCopyLink(item)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    </div>

                    <a
                      href={shareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-blue-700"
                    >
                      <span>Open Student Page</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
