import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Grid,
  Heart,
  Layers,
  List,
  NotebookPen,
  Pin,
  Play,
  Search,
  Shuffle,
  Square,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ALL_GENRE_NAMES, formatRuntime, tmdbImg } from '../lib/safety';
import { MediaSummary, SafetyStatus, WatchlistItem } from '../types';
import { PosterCard } from '../components/PosterCard';
import { PosterFallback, SafetyBadge } from '../components/ui/Primitives';

interface WatchlistViewProps {
  onOpenDetail: (item: MediaSummary) => void;
  onPlay: (item: MediaSummary) => void;
  onLog: (item: MediaSummary) => void;
  onOpenSearch: () => void;
}

type SortKey = 'addedAt' | 'releaseYear' | 'title' | 'rating' | 'runtime';
type GroupKey = 'none' | 'genre' | 'type' | 'safety' | 'decade' | 'runtime' | 'service' | 'priority';
type QuickTab = 'all' | 'shared' | 'pinned' | 'movie' | 'tv' | 'safe' | 'short';

function bucketRuntime(runtime: number): string {
  if (!runtime || runtime <= 0) return 'Runtime TBA';
  if (runtime <= 95) return 'Quick Watch (≤ 95m)';
  if (runtime <= 125) return 'Standard (96m – 2h 5m)';
  return 'Feature / Epic (> 2h 5m)';
}

function bucketDecade(yearStr: string): string {
  const y = Number(yearStr);
  if (!Number.isFinite(y) || y < 1900) return 'Year TBA';
  return `${Math.floor(y / 10) * 10}s`;
}

export const WatchlistView: React.FC<WatchlistViewProps> = ({
  onOpenDetail,
  onPlay,
  onLog,
  onOpenSearch,
}) => {
  const {
    workspace,
    getSafety,
    updateWatchlistItem,
    removeFromWatchlist,
    activeProfile,
    otherWatchlistKeys,
    otherProfileName,
    addItemToList,
    pushToast,
  } = useApp();

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [groupBy, setGroupBy] = useState<GroupKey>('genre');
  const [quickTab, setQuickTab] = useState<QuickTab>('all');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('addedAt');
  const [typeFilter, setTypeFilter] = useState<'all' | 'movie' | 'tv'>('all');
  const [genreFilter, setGenreFilter] = useState('');
  const [decadeFilter, setDecadeFilter] = useState('');
  const [maxRuntime, setMaxRuntime] = useState(0);
  const [serviceFilter, setServiceFilter] = useState('');
  const [safetyFilter, setSafetyFilter] = useState<'all' | SafetyStatus>('all');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [bulkListId, setBulkListId] = useState('');
  const [pickedItem, setPickedItem] = useState<WatchlistItem | null>(null);

  const rawItems = Object.values(workspace.watchlist);
  const customLists = Object.values(workspace.lists);

  const availableServices = useMemo(() => {
    const s = new Set<string>();
    rawItems.forEach((item) => item.providers?.forEach((p) => s.add(p)));
    return Array.from(s).sort();
  }, [rawItems]);

  const sharedCount = useMemo(
    () => rawItems.filter((item) => otherWatchlistKeys.has(item.mediaKey)).length,
    [rawItems, otherWatchlistKeys]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return rawItems
      .filter((item) => {
        if (quickTab === 'shared' && !otherWatchlistKeys.has(item.mediaKey)) return false;
        if (quickTab === 'pinned' && !item.priorityPinned) return false;
        if (quickTab === 'movie' && item.mediaType !== 'movie') return false;
        if (quickTab === 'tv' && item.mediaType !== 'tv') return false;
        if (quickTab === 'safe' && getSafety(item.mediaKey).status !== 'safe') return false;
        if (quickTab === 'short' && (!item.runtime || item.runtime > 100)) return false;

        if (q && !item.title.toLowerCase().includes(q) && !item.note.toLowerCase().includes(q)) return false;
        if (typeFilter !== 'all' && item.mediaType !== typeFilter) return false;
        if (genreFilter && !item.genres?.some((g) => g.name === genreFilter)) return false;
        if (decadeFilter) {
          const y = Number(item.releaseYear);
          const d = Number(decadeFilter);
          if (!y || y < d || y > d + 9) return false;
        }
        if (maxRuntime > 0 && item.runtime > 0 && item.runtime > maxRuntime) return false;
        if (serviceFilter && !item.providers?.includes(serviceFilter)) return false;
        if (safetyFilter !== 'all' && getSafety(item.mediaKey).status !== safetyFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.priorityPinned !== b.priorityPinned) return a.priorityPinned ? -1 : 1;
        switch (sortBy) {
          case 'title':
            return a.title.localeCompare(b.title);
          case 'releaseYear':
            return (b.releaseYear || '').localeCompare(a.releaseYear || '');
          case 'rating':
            return (b.rating || 0) - (a.rating || 0);
          case 'runtime':
            return (a.runtime || 999) - (b.runtime || 999);
          case 'addedAt':
          default:
            return b.addedAt.localeCompare(a.addedAt);
        }
      });
  }, [
    rawItems,
    quickTab,
    otherWatchlistKeys,
    searchQuery,
    typeFilter,
    genreFilter,
    decadeFilter,
    maxRuntime,
    serviceFilter,
    safetyFilter,
    sortBy,
    getSafety,
  ]);

  const summaryStats = useMemo(() => {
    const mins = filtered.reduce((acc, i) => acc + (i.runtime || 0), 0);
    const movies = filtered.filter((i) => i.mediaType === 'movie').length;
    const tv = filtered.length - movies;
    const safe = filtered.filter((i) => getSafety(i.mediaKey).status === 'safe').length;
    const blocked = filtered.filter((i) => getSafety(i.mediaKey).status === 'blocked').length;
    const unknown = filtered.filter((i) => getSafety(i.mediaKey).status === 'unknown').length;
    return {
      hours: Math.round(mins / 60),
      movies,
      tv,
      safe,
      blocked,
      unknown,
    };
  }, [filtered, getSafety]);

  const groupedSections = useMemo(() => {
    if (groupBy === 'none') {
      return [{ label: 'All Saved', items: filtered }];
    }
    const map = new Map<string, WatchlistItem[]>();
    const addToGroup = (label: string, item: WatchlistItem) => {
      const list = map.get(label) || [];
      list.push(item);
      map.set(label, list);
    };

    for (const item of filtered) {
      switch (groupBy) {
        case 'genre': {
          const primaryGenre = item.genres?.[0]?.name || 'Uncategorized';
          addToGroup(primaryGenre, item);
          break;
        }
        case 'type':
          addToGroup(item.mediaType === 'tv' ? 'TV Series' : 'Movies', item);
          break;
        case 'safety': {
          const st = getSafety(item.mediaKey).status;
          const label =
            st === 'safe'
              ? 'Safe'
              : st === 'warn'
              ? 'Warn'
              : st === 'blocked'
              ? 'Blocked'
              : 'Unknown';
          addToGroup(label, item);
          break;
        }
        case 'decade':
          addToGroup(bucketDecade(item.releaseYear), item);
          break;
        case 'runtime':
          addToGroup(bucketRuntime(item.runtime), item);
          break;
        case 'service': {
          const srv = item.providers?.[0] || 'Other / TBA';
          addToGroup(srv, item);
          break;
        }
        case 'priority':
          addToGroup(item.priorityPinned ? 'Pinned Priority' : 'Up Next Queue', item);
          break;
      }
    }

    const entries = Array.from(map.entries()).map(([label, items]) => ({ label, items }));
    if (groupBy === 'priority') {
      entries.sort((a, b) => (a.label === 'Pinned Priority' ? -1 : b.label === 'Pinned Priority' ? 1 : 0));
    } else if (groupBy === 'safety') {
      const order: Record<string, number> = { Safe: 0, Warn: 1, Unknown: 2, Blocked: 3 };
      entries.sort((a, b) => (order[a.label] ?? 9) - (order[b.label] ?? 9));
    } else if (groupBy === 'decade') {
      entries.sort((a, b) => b.label.localeCompare(a.label));
    } else {
      entries.sort((a, b) => b.items.length - a.items.length || a.label.localeCompare(b.label));
    }
    return entries;
  }, [filtered, groupBy, getSafety]);

  const toSummary = (w: WatchlistItem): MediaSummary => ({
    mediaKey: w.mediaKey,
    tmdbId: w.tmdbId,
    imdbId: w.imdbId,
    mediaType: w.mediaType,
    title: w.title,
    overview: w.note || '',
    posterPath: w.posterPath,
    backdropPath: w.backdropPath,
    releaseDate: w.releaseYear,
    releaseYear: w.releaseYear,
    voteAverage: w.rating,
    voteCount: 0,
    genreIds: w.genres?.map((g) => g.id) || [],
    genres: w.genres,
    runtime: w.runtime,
  });

  const toggleGroup = (label: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  const toggleSelect = (mediaKey: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(mediaKey)) next.delete(mediaKey);
      else next.add(mediaKey);
      return next;
    });
  };

  const handleBulkPin = (pin: boolean) => {
    selectedKeys.forEach((key) => updateWatchlistItem(key, { priorityPinned: pin }));
    pushToast(`${pin ? 'Pinned' : 'Unpinned'} ${selectedKeys.size} titles.`, 'success');
    setSelectedKeys(new Set());
  };

  const handleBulkAddToList = () => {
    if (!bulkListId) return;
    selectedKeys.forEach((key) => {
      const item = workspace.watchlist[key];
      if (!item) return;
      addItemToList(bulkListId, {
        mediaKey: item.mediaKey,
        tmdbId: item.tmdbId,
        mediaType: item.mediaType,
        title: item.title,
        posterPath: item.posterPath,
        releaseYear: item.releaseYear,
      });
    });
    const listName = workspace.lists[bulkListId]?.name || 'list';
    pushToast(`Added ${selectedKeys.size} titles to "${listName}".`, 'success');
    setSelectedKeys(new Set());
    setBulkListId('');
  };

  const handleBulkRemove = () => {
    const count = selectedKeys.size;
    Array.from(selectedKeys).forEach((key) => removeFromWatchlist(key));
    setSelectedKeys(new Set());
    setSelectMode(false);
    pushToast(`Removed ${count} titles.`, 'info');
  };

  const handlePickRandom = () => {
    const safePool = filtered.filter((i) => getSafety(i.mediaKey).status !== 'blocked');
    const source = safePool.length > 0 ? safePool : filtered;
    if (source.length === 0) return;
    const choice = source[Math.floor(Math.random() * source.length)];
    setPickedItem(choice);
  };

  const renderItemCard = (item: WatchlistItem) => {
    const isShared = otherWatchlistKeys.has(item.mediaKey);
    const isSelected = selectedKeys.has(item.mediaKey);
    return (
      <div key={item.mediaKey} className="space-y-1.5 relative">
        {selectMode && (
          <button
            type="button"
            onClick={() => toggleSelect(item.mediaKey)}
            aria-label={`Select ${item.title}`}
            className={`absolute top-2 right-2 z-20 p-1 rounded-md border ${
              isSelected
                ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-ink)]'
                : 'bg-black/70 border-white/40 text-white'
            }`}
          >
            {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
          </button>
        )}
        <PosterCard
          item={toSummary(item)}
          fluid
          pinned={item.priorityPinned && !selectMode}
          onOpenDetail={selectMode ? () => toggleSelect(item.mediaKey) : onOpenDetail}
          onPlay={onPlay}
          onLog={onLog}
        />
        <div className="flex items-center gap-1 px-0.5">
          <button
            type="button"
            onClick={() => updateWatchlistItem(item.mediaKey, { priorityPinned: !item.priorityPinned })}
            className={`p-1 rounded text-xs ${item.priorityPinned ? 'text-[var(--accent)]' : 'text-[var(--ink-subtle)] hover:text-[var(--ink)]'}`}
            title={item.priorityPinned ? 'Unpin' : 'Pin priority'}
          >
            <Pin className="w-3.5 h-3.5" />
          </button>
          {isShared && (
            <span title={`Also on ${otherProfileName}'s watchlist`} className="text-[var(--accent)] shrink-0">
              <Heart className="w-3 h-3 fill-current" />
            </span>
          )}
          <input
            type="text"
            value={item.note}
            onChange={(e) => updateWatchlistItem(item.mediaKey, { note: e.target.value })}
            placeholder="Short note..."
            className="flex-1 min-w-0 bg-transparent text-[11px] text-[var(--ink-muted)] placeholder:text-[var(--ink-subtle)] focus:outline-none focus:text-[var(--ink)]"
          />
          <button
            type="button"
            onClick={() => removeFromWatchlist(item.mediaKey)}
            className="p-1 rounded text-[var(--ink-subtle)] hover:text-[var(--block)]"
            title="Remove"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 pb-24">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--hairline)] pb-4">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold text-[var(--ink)] tracking-tight">
            {activeProfile.name}&apos;s Watchlist
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-[var(--ink-muted)] font-mono-num">
            <span>{filtered.length} of {rawItems.length} saved</span>
            {summaryStats.hours > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>~{summaryStats.hours}h total</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{summaryStats.movies} films / {summaryStats.tv} TV</span>
            {summaryStats.safe > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[var(--safe)]">{summaryStats.safe} safe</span>
              </>
            )}
            {summaryStats.blocked > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[var(--block)]">{summaryStats.blocked} blocked</span>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {filtered.length > 0 && (
            <button
              type="button"
              onClick={handlePickRandom}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--hairline)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-soft)] whitespace-nowrap"
            >
              <Shuffle className="w-3.5 h-3.5 text-[var(--accent)]" />
              Pick Tonight
            </button>
          )}
          {rawItems.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectMode((s) => !s);
                setSelectedKeys(new Set());
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium whitespace-nowrap ${
                selectMode
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                  : 'bg-[var(--surface)] border-[var(--hairline)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              {selectMode ? 'Done' : 'Select'}
            </button>
          )}
          <div className="flex items-center p-1 rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)]">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`p-1.5 rounded-md transition-colors ${
                viewMode === 'grid' ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm' : 'text-[var(--ink-muted)]'
              }`}
            >
              <Grid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`p-1.5 rounded-md transition-colors ${
                viewMode === 'list' ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm' : 'text-[var(--ink-muted)]'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={onOpenSearch}
            className="px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
          >
            + Add Titles
          </button>
        </div>
      </div>

      {/* Random Watchlist Pick Spotlight */}
      {pickedItem && (
        <div className="p-4 rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-16 rounded-lg overflow-hidden shrink-0 border border-[var(--hairline)]">
              {pickedItem.posterPath ? (
                <img
                  src={tmdbImg(pickedItem.posterPath, 'w185')}
                  alt={pickedItem.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <PosterFallback title={pickedItem.title} />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-[var(--accent)]">Tonight&apos;s Watchlist Pick</div>
              <div className="text-base font-bold text-[var(--ink)] truncate">{pickedItem.title}</div>
              <div className="text-xs text-[var(--ink-muted)] font-mono-num">
                {pickedItem.releaseYear || 'TBA'} · {pickedItem.mediaType === 'tv' ? 'TV' : 'Film'}
                {pickedItem.runtime ? ` · ${formatRuntime(pickedItem.runtime)}` : ''}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePickRandom}
              className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--hairline)] text-xs font-medium text-[var(--ink)]"
            >
              Re-roll
            </button>
            <button
              type="button"
              onClick={() => onPlay(toSummary(pickedItem))}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Play
            </button>
            <button
              type="button"
              onClick={() => setPickedItem(null)}
              className="px-2 py-1.5 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Quick Filter Tabs (includes Chelsea + Haron Shared Overlap!) */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'shared', label: `Both Want (${sharedCount})` },
            { id: 'pinned', label: 'Pinned' },
            { id: 'movie', label: 'Movies' },
            { id: 'tv', label: 'TV Shows' },
            { id: 'safe', label: 'Safe Only' },
            { id: 'short', label: 'Under 100m' },
          ] as Array<{ id: QuickTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setQuickTab(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
              quickTab === tab.id
                ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-ink)]'
                : 'bg-[var(--surface)] border-[var(--hairline)] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-soft)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filters, Grouping & Sorting Toolbar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-9 gap-2.5">
        <div className="col-span-2 relative">
          <Search className="w-4 h-4 text-[var(--ink-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search watchlist or notes..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[var(--surface)] border border-[var(--hairline)] text-xs text-[var(--ink)]"
          />
        </div>
        <select
          aria-label="Group watchlist by"
          value={groupBy}
          onChange={(e) => setGroupBy(e.target.value as GroupKey)}
          className="rounded-lg bg-[var(--surface)] border border-[var(--accent)]/40 px-2.5 py-2 text-xs font-medium text-[var(--ink)]"
        >
          <option value="genre">Group: Genre</option>
          <option value="type">Group: Movie / TV</option>
          <option value="safety">Group: Safety</option>
          <option value="decade">Group: Decade</option>
          <option value="runtime">Group: Runtime</option>
          <option value="service">Group: Service</option>
          <option value="priority">Group: Priority</option>
          <option value="none">Group: None</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          className="rounded-lg bg-[var(--surface)] border border-[var(--hairline)] px-2.5 py-2 text-xs text-[var(--ink)]"
        >
          <option value="addedAt">Sort: Date added</option>
          <option value="releaseYear">Sort: Release date</option>
          <option value="title">Sort: Title</option>
          <option value="rating">Sort: Rating</option>
          <option value="runtime">Sort: Runtime</option>
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | 'movie' | 'tv')}
          className="rounded-lg bg-[var(--surface)] border border-[var(--hairline)] px-2.5 py-2 text-xs text-[var(--ink)]"
        >
          <option value="all">Movie & TV</option>
          <option value="movie">Movies</option>
          <option value="tv">TV Shows</option>
        </select>
        <select
          value={genreFilter}
          onChange={(e) => setGenreFilter(e.target.value)}
          className="rounded-lg bg-[var(--surface)] border border-[var(--hairline)] px-2.5 py-2 text-xs text-[var(--ink)]"
        >
          <option value="">All genres</option>
          {ALL_GENRE_NAMES.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        <select
          value={decadeFilter}
          onChange={(e) => setDecadeFilter(e.target.value)}
          className="rounded-lg bg-[var(--surface)] border border-[var(--hairline)] px-2.5 py-2 text-xs text-[var(--ink)]"
        >
          <option value="">All decades</option>
          {[2020, 2010, 2000, 1990, 1980, 1970].map((d) => (
            <option key={d} value={d}>
              {d}s
            </option>
          ))}
        </select>
        <select
          value={maxRuntime}
          onChange={(e) => setMaxRuntime(Number(e.target.value))}
          className="rounded-lg bg-[var(--surface)] border border-[var(--hairline)] px-2.5 py-2 text-xs text-[var(--ink)]"
        >
          <option value={0}>Any runtime</option>
          <option value={95}>Max 95m</option>
          <option value={120}>Max 2h</option>
          <option value={150}>Max 2h 30m</option>
        </select>
        <select
          value={safetyFilter}
          onChange={(e) => setSafetyFilter(e.target.value as 'all' | SafetyStatus)}
          className="rounded-lg bg-[var(--surface)] border border-[var(--hairline)] px-2.5 py-2 text-xs text-[var(--ink)]"
        >
          <option value="all">All safety</option>
          <option value="safe">Safe only</option>
          <option value="warn">Warn</option>
          <option value="unknown">Unknown</option>
          <option value="blocked">Blocked</option>
        </select>
      </div>

      {/* Bulk Action Bar */}
      {selectMode && selectedKeys.size > 0 && (
        <div className="p-3 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-semibold text-[var(--ink)] font-mono-num">
            {selectedKeys.size} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleBulkPin(true)}
              className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--hairline)] font-medium text-[var(--ink)]"
            >
              Pin
            </button>
            <button
              type="button"
              onClick={() => handleBulkPin(false)}
              className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--hairline)] font-medium text-[var(--ink)]"
            >
              Unpin
            </button>
            {customLists.length > 0 && (
              <div className="flex items-center gap-1">
                <select
                  value={bulkListId}
                  onChange={(e) => setBulkListId(e.target.value)}
                  className="rounded-lg bg-[var(--surface)] border border-[var(--hairline)] px-2 py-1.5 text-xs text-[var(--ink)]"
                >
                  <option value="">Add to list...</option>
                  {customLists.map((l) => (
                    <option key={l.listId} value={l.listId}>
                      {l.name}
                    </option>
                  ))}
                </select>
                {bulkListId && (
                  <button
                    type="button"
                    onClick={handleBulkAddToList}
                    className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] font-semibold"
                  >
                    Add
                  </button>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={handleBulkRemove}
              className="px-3 py-1.5 rounded-lg bg-[var(--block-soft)] text-[var(--block)] font-semibold"
            >
              Remove
            </button>
          </div>
        </div>
      )}

      {availableServices.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[var(--ink-muted)]">Streaming on:</span>
          <button
            type="button"
            onClick={() => setServiceFilter('')}
            className={`px-2.5 py-1 rounded-md border ${
              !serviceFilter ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-ink)]' : 'border-[var(--hairline)] text-[var(--ink-muted)]'
            }`}
          >
            Any
          </button>
          {availableServices.map((srv) => (
            <button
              key={srv}
              type="button"
              onClick={() => setServiceFilter(srv === serviceFilter ? '' : srv)}
              className={`px-2.5 py-1 rounded-md border ${
                serviceFilter === srv ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-ink)]' : 'border-[var(--hairline)] text-[var(--ink-muted)]'
              }`}
            >
              {srv}
            </button>
          ))}
        </div>
      )}

      {/* Empty State */}
      {rawItems.length === 0 ? (
        <div className="py-20 text-center space-y-3 border border-dashed border-[var(--hairline-strong)] rounded-2xl">
          <Bookmark className="w-8 h-8 mx-auto text-[var(--accent)] opacity-70" />
          <h3 className="text-lg font-semibold text-[var(--ink)]">
            {activeProfile.name}&apos;s watchlist is empty
          </h3>
          <p className="text-sm text-[var(--ink-muted)] max-w-sm mx-auto">
            Browse trending movies and shows or use live search to save titles to this profile.
          </p>
          <button
            type="button"
            onClick={onOpenSearch}
            className="mt-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-semibold"
          >
            Search Movies & TV
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-16 text-center text-sm text-[var(--ink-muted)]">
          No watchlist items match your active filters.
        </div>
      ) : (
        <div className="space-y-8">
          {groupedSections.map((section) => {
            const isCollapsed = Boolean(collapsedGroups[section.label]);
            const showHeader = groupBy !== 'none';
            const sectionHours = Math.round(section.items.reduce((sum, i) => sum + (i.runtime || 0), 0) / 60);
            return (
              <section key={section.label} className="space-y-4 lazy-shelf">
                {showHeader && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(section.label)}
                    className="w-full flex items-center justify-between gap-3 py-2 border-b border-[var(--hairline)] text-left group"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4 text-[var(--ink-muted)]" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[var(--accent)]" />
                      )}
                      <Layers className="w-4 h-4 text-[var(--accent)] shrink-0" />
                      <h2 className="text-lg font-semibold text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors truncate">
                        {section.label}
                      </h2>
                      <span className="text-xs font-mono-num text-[var(--ink-muted)]">
                        ({section.items.length}{sectionHours > 0 ? ` · ~${sectionHours}h` : ''})
                      </span>
                    </div>
                    <span className="text-[11px] text-[var(--ink-subtle)]">
                      {isCollapsed ? 'Show' : 'Hide'}
                    </span>
                  </button>
                )}

                {!isCollapsed &&
                  (viewMode === 'grid' ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
                      {section.items.map(renderItemCard)}
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--hairline)] border border-[var(--hairline)] rounded-2xl bg-[var(--surface)] overflow-hidden">
                      {section.items.map((item) => {
                        const safety = getSafety(item.mediaKey);
                        const poster = tmdbImg(item.posterPath, 'w185');
                        const isShared = otherWatchlistKeys.has(item.mediaKey);
                        return (
                          <div key={item.mediaKey} className="flex items-center gap-3 sm:gap-4 p-3 sm:p-4 hover:bg-[var(--surface-soft)]/60 transition-colors">
                            {selectMode && (
                              <button
                                type="button"
                                onClick={() => toggleSelect(item.mediaKey)}
                                className={selectedKeys.has(item.mediaKey) ? 'text-[var(--accent)]' : 'text-[var(--ink-subtle)]'}
                              >
                                {selectedKeys.has(item.mediaKey) ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenDetail(toSummary(item))}
                              className="w-11 h-16 rounded-lg overflow-hidden shrink-0 border border-[var(--hairline)]"
                            >
                              {poster ? (
                                <img
                                  src={poster}
                                  alt={item.title}
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <PosterFallback title={item.title} />
                              )}
                            </button>
                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onOpenDetail(toSummary(item))}
                                  className="text-sm font-semibold text-[var(--ink)] hover:text-[var(--accent)] truncate"
                                >
                                  {item.title}
                                </button>
                                <SafetyBadge status={safety.status} compact />
                                {isShared && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)]">
                                    <Heart className="w-3 h-3 fill-current" />
                                    Both want
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-[var(--ink-muted)] font-mono-num">
                                {item.releaseYear || 'TBA'} · {item.mediaType === 'tv' ? 'TV' : 'Film'}
                                {item.genres?.[0]?.name ? ` · ${item.genres[0].name}` : ''}
                                {item.runtime ? ` · ${formatRuntime(item.runtime)}` : ''}
                                {item.rating ? ` · TMDB ${item.rating.toFixed(1)}` : ''}
                              </div>
                              <input
                                type="text"
                                value={item.note}
                                onChange={(e) => updateWatchlistItem(item.mediaKey, { note: e.target.value })}
                                placeholder="Add a personal note..."
                                className="w-full max-w-md bg-transparent text-xs text-[var(--ink-muted)] placeholder:text-[var(--ink-subtle)] border-b border-transparent focus:border-[var(--hairline-strong)] focus:outline-none py-0.5"
                              />
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => updateWatchlistItem(item.mediaKey, { priorityPinned: !item.priorityPinned })}
                                className={`p-2 rounded-lg ${item.priorityPinned ? 'text-[var(--accent)] bg-[var(--accent-soft)]' : 'text-[var(--ink-subtle)] hover:text-[var(--ink)]'}`}
                                title="Toggle priority pin"
                              >
                                <Pin className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onPlay(toSummary(item))}
                                className="p-2 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"
                                title="Play"
                              >
                                <Play className="w-4 h-4 fill-current" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onLog(toSummary(item))}
                                className="p-2 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-soft)]"
                                title="Log"
                              >
                                <NotebookPen className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeFromWatchlist(item.mediaKey)}
                                className="p-2 rounded-lg text-[var(--ink-subtle)] hover:text-[var(--block)]"
                                title="Remove"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
