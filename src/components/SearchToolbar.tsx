import React from 'react';
import { Search, Layers, X, ArrowUpDown, Check, AlertCircle } from 'lucide-react';
import type { SearchMode, SearchTermStat, SortOption } from '../utils/driveSearch';

interface SearchToolbarProps {
  query: string;
  onQueryChange: (val: string) => void;
  searchMode: SearchMode;
  onSearchModeChange: (mode: SearchMode) => void;
  splitBySpaces: boolean;
  onSplitBySpacesChange: (val: boolean) => void;
  sortBy: SortOption;
  onSortChange: (val: SortOption) => void;
  termStats: SearchTermStat[];
  activeFolderName: string;
  totalInScope: number;
  matchedCount: number;
}

export const SearchToolbar: React.FC<SearchToolbarProps> = ({
  query,
  onQueryChange,
  searchMode,
  onSearchModeChange,
  splitBySpaces,
  onSplitBySpacesChange,
  sortBy,
  onSortChange,
  termStats,
  activeFolderName,
  totalInScope,
  matchedCount,
}) => {
  return (
    <section
      aria-label="Search files and codes"
      className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5"
    >
      {/* Top Row: Scope Summary + Mode Tabs + Sort */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
        <div className="flex items-center gap-2 text-xs text-slate-600 min-w-0">
          <span className="font-semibold text-slate-900 truncate max-w-[200px] sm:max-w-xs">
            {activeFolderName}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums whitespace-nowrap">
            {matchedCount} of {totalInScope} files
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Interactive Mode Switcher */}
          <div
            role="tablist"
            aria-label="Search mode"
            className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={searchMode === 'single'}
              onClick={() => onSearchModeChange('single')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                searchMode === 'single'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Instant Search</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={searchMode === 'multi'}
              onClick={() => onSearchModeChange('multi')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                searchMode === 'multi'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Multi-Code Batch</span>
            </button>
          </div>

          {/* Sort Dropdown */}
          <div className="flex items-center gap-1.5">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <label htmlFor="sort-files-select" className="sr-only">
              Sort results
            </label>
            <select
              id="sort-files-select"
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as SortOption)}
              className="text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-blue-600 cursor-pointer"
            >
              <option value="relevance">Relevance</option>
              <option value="name-asc">Name (A–Z)</option>
              <option value="name-desc">Name (Z–A)</option>
              <option value="date-desc">Recently Modified</option>
              <option value="size-desc">Largest Size</option>
            </select>
          </div>
        </div>
      </div>

      {/* Search Input Area */}
      {searchMode === 'single' ? (
        <div>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="instant-search-input" className="sr-only">
              Search files or folders in real time
            </label>
            <input
              id="instant-search-input"
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Type code or filename (e.g. mhd5, mhd 5, BANS-183, or mhd5, meg4)..."
              className="w-full pl-10 pr-10 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                aria-label="Clear search query"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Smart code search matches any spacing or hyphen format (e.g.{' '}
            <span className="font-mono text-slate-700">mhd5</span> matches{' '}
            <span className="font-mono text-slate-700">MHD 5</span> &amp;{' '}
            <span className="font-mono text-slate-700">MHD-5</span> without mixing in{' '}
            <span className="font-mono text-slate-700">MHD 15</span>).
          </p>
        </div>
      ) : (
        <div>
          <div className="relative">
            <label htmlFor="multi-code-input" className="sr-only">
              Paste multiple file codes or names
            </label>
            <textarea
              id="multi-code-input"
              rows={3}
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder={'Paste multiple codes in any format (one per line, comma, or space-separated):\nmhd5\nmhd 6\nMEG-04\nbans183'}
              className="w-full p-3 pr-10 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white transition-colors resize-y"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                aria-label="Clear multi-code list"
                className="absolute right-2.5 top-2.5 p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={splitBySpaces}
                onChange={(e) => onSplitBySpacesChange(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>Split every word by spaces (codes like &quot;mhd5 mhd 6&quot; auto-split automatically)</span>
            </label>

            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {termStats.length} {termStats.length === 1 ? 'code' : 'codes'} active
            </span>
          </div>
        </div>
      )}

      {/* Per-Code Match Summary (shown when multiple terms or in multi mode) */}
      {termStats.length > 0 && (searchMode === 'multi' || termStats.length > 1) && (
        <div className="mt-3.5 pt-3 border-t border-slate-200">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
            <span className="font-semibold text-slate-700">Code matches:</span>
            {termStats.map((stat) => (
              <span
                key={stat.term}
                className={`inline-flex items-center gap-1 font-mono tabular-nums ${
                  stat.matchCount > 0 ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {stat.matchCount > 0 ? (
                  <Check className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="font-medium">{stat.term}</span>
                <span className="text-slate-400">({stat.matchCount})</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
