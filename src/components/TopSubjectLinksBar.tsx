import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  History,
  MessageCircle,
  Pin,
  Sparkles,
  ChevronRight,
} from 'lucide-react';
import { getTopSubjectLinks, type LinkHistoryItem } from '../utils/linkHistory';

interface TopSubjectLinksBarProps {
  links: LinkHistoryItem[];
  onCopyLink: (item: LinkHistoryItem) => void;
  onTogglePin: (id: string) => void;
  onOpenHistory: () => void;
}

export const TopSubjectLinksBar: React.FC<TopSubjectLinksBarProps> = ({
  links,
  onCopyLink,
  onTogglePin,
  onOpenHistory,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const topLinks = useMemo(() => getTopSubjectLinks(links, 6), [links]);

  if (topLinks.length === 0) return null;

  const handleCopy = async (item: LinkHistoryItem) => {
    const url = item.shortUrl || item.longUrl;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Fallback ignored if clipboard blocked
    }
    setCopiedId(item.id);
    setTimeout(() => {
      setCopiedId((prev) => (prev === item.id ? null : prev));
    }, 2000);
    onCopyLink(item);
  };

  return (
    <section
      aria-label="Top Subject Links"
      className="mb-5 bg-white border border-slate-200 rounded-xl p-4 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <h2 className="font-display text-sm font-bold text-slate-900">
            Top Subject Links
          </h2>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            · Instant reuse without creating duplicates
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenHistory}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <History className="w-3.5 h-3.5" />
          <span>All History ({links.length})</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {topLinks.map((item) => {
          const shareUrl = item.shortUrl || item.longUrl;
          const isCopied = copiedId === item.id;
          const whatsappHref = `https://wa.me/?text=${encodeURIComponent(
            `${item.title}\nDownload files (${item.fileCount}): ${shareUrl}`
          )}`;

          return (
            <div
              key={item.id}
              className="group flex flex-col justify-between gap-2 p-3 rounded-lg bg-slate-50 hover:bg-white border border-slate-200 hover:border-blue-300 transition-colors min-w-0"
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {item.pinned && (
                      <Pin
                        className="w-3 h-3 text-amber-600 fill-amber-500 shrink-0"
                        aria-label="Pinned link"
                      />
                    )}
                    <h3
                      className="text-xs font-semibold text-slate-900 truncate"
                      title={item.title}
                    >
                      {item.title}
                    </h3>
                  </div>
                  <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 truncate">
                    {item.fileCount} {item.fileCount === 1 ? 'file' : 'files'} · Copied{' '}
                    {item.copyCount}×
                    {item.packMode === 'demo' ? ` · Demo (${item.demoPages ?? 2}p)` : ''}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onTogglePin(item.id)}
                  title={item.pinned ? 'Unpin from top' : 'Pin to top'}
                  aria-label={item.pinned ? `Unpin ${item.title}` : `Pin ${item.title}`}
                  className={`p-1 rounded transition-colors shrink-0 cursor-pointer ${
                    item.pinned
                      ? 'text-amber-600 bg-amber-50 hover:bg-amber-100'
                      : 'text-slate-400 hover:text-slate-700 hover:bg-slate-200/70'
                  }`}
                >
                  <Pin className="w-3 h-3" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
                <span
                  className="text-[11px] font-mono text-slate-600 truncate min-w-0"
                  title={shareUrl}
                >
                  {item.shortUrl
                    ? item.shortUrl.replace(/^https?:\/\//, '')
                    : 'Direct pack link'}
                </span>

                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onCopyLink(item)}
                    title="Share on WhatsApp"
                    aria-label={`Share ${item.title} on WhatsApp`}
                    className="p-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors"
                  >
                    <MessageCircle className="w-3 h-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopy(item)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      isCopied
                        ? 'bg-emerald-600 text-white'
                        : 'bg-blue-600 hover:bg-blue-700 text-white'
                    }`}
                  >
                    {isCopied ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{isCopied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
