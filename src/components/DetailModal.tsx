import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  Film,
  ListPlus,
  Loader2,
  NotebookPen,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { fetchDtddLookup, fetchMediaDetail, fetchSeasonEpisodes } from '../lib/api';
import { formatClock, formatRuntime, getEffectiveRuleLevel, parseClockInput, tmdbImg } from '../lib/safety';
import { DtddLookupResult, EpisodeItem, MediaDetail, MediaSummary } from '../types';
import { PosterCard } from './PosterCard';
import { PosterFallback, SafetyBadge } from './ui/Primitives';

interface DetailModalProps {
  item: MediaSummary | null;
  onClose: () => void;
  onPlay: (item: MediaSummary | MediaDetail, season?: number, episode?: number, useTrailer?: boolean) => void;
  onLog: (item: MediaSummary | MediaDetail) => void;
  onOpenDetail: (item: MediaSummary) => void;
  onLinkWatchTime: (item: MediaSummary | MediaDetail, season?: number, episode?: number) => void;
}

export const DetailModal: React.FC<DetailModalProps> = ({
  item,
  onClose,
  onPlay,
  onLog,
  onOpenDetail,
  onLinkWatchTime,
}) => {
  const {
    workspace,
    isInWatchlist,
    toggleWatchlist,
    ensureDtddLookup,
    getSafety,
    getDtddLookup,
    setSafetyOverride,
    addSkipTimestamp,
    removeSkipTimestamp,
    addItemToList,
    isEpisodeWatched,
    toggleEpisodeWatched,
    pushToast,
  } = useApp();

  const [detail, setDetail] = useState<MediaDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dtddChecking, setDtddChecking] = useState(false);
  const [dtddErrorMsg, setDtddErrorMsg] = useState<string | null>(null);
  const [selectedSeason, setSelectedSeason] = useState(1);
  const [episodes, setEpisodes] = useState<EpisodeItem[]>([]);
  const [loadingEps, setLoadingEps] = useState(false);
  const [epSafetyMap, setEpSafetyMap] = useState<Record<string, { loading?: boolean; result?: DtddLookupResult }>>({});
  const [showListPicker, setShowListPicker] = useState(false);
  const [showSpoilers, setShowSpoilers] = useState(false);
  const [topicFilter, setTopicFilter] = useState<'flagged' | 'animals' | 'all'>('flagged');
  const [topicSearch, setTopicSearch] = useState('');

  // Override & Skip form states
  const currentOverride = item ? workspace.overrides[item.mediaKey] : undefined;
  const [overrideNote, setOverrideNote] = useState('');
  const [skipLabel, setSkipLabel] = useState('Skip Intro');
  const [skipStart, setSkipStart] = useState('00:00');
  const [skipEnd, setSkipEnd] = useState('01:25');
  const [skipCategory, setSkipCategory] = useState('Intro');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (item && e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  // Fetch title details strictly once per mediaKey (no flicker loop!)
  const itemKey = item?.mediaKey || '';
  useEffect(() => {
    if (!item) {
      setDetail(null);
      setEpSafetyMap({});
      setDtddErrorMsg(null);
      return;
    }
    let cancelled = false;
    setOverrideNote(workspace.overrides[item.mediaKey]?.note || '');
    setLoading(true);
    setError(null);
    setDetail(null);
    setDtddChecking(true);
    setDtddErrorMsg(null);
    setTopicSearch('');
    setTopicFilter('flagged');

    fetchMediaDetail(item.mediaType, item.tmdbId)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        if (d.mediaType === 'tv' && d.seasons.length > 0) {
          const firstRegular = d.seasons.find((s) => s.season_number >= 1) || d.seasons[0];
          setSelectedSeason(firstRegular.season_number);
        }
        return ensureDtddLookup({
          mediaKey: d.mediaKey,
          tmdbId: d.tmdbId,
          mediaType: d.mediaType,
          title: d.title,
          releaseYear: d.releaseYear,
          imdbId: d.imdbId,
          priority: true,
        });
      })
      .then((res) => {
        if (cancelled) return;
        if (res?.error) setDtddErrorMsg(res.error);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load details.');
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setDtddChecking(false);
        }
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemKey]);

  useEffect(() => {
    if (!detail || detail.mediaType !== 'tv') return;
    let cancelled = false;
    setLoadingEps(true);
    fetchSeasonEpisodes(detail.tmdbId, selectedSeason)
      .then((eps) => {
        if (!cancelled) setEpisodes(eps);
      })
      .catch(() => {
        if (!cancelled) setEpisodes([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingEps(false);
      });
    return () => {
      cancelled = true;
    };
  }, [detail, selectedSeason]);

  const active = detail || item;
  const lookup = active ? getDtddLookup(active.mediaKey) : undefined;

  const filteredTopics = useMemo(() => {
    if (!lookup?.matched || !lookup.topics.length) return [];
    const q = topicSearch.toLowerCase().trim();
    const minVotes = workspace.settings.minVoteThreshold;

    return lookup.topics
      .filter((t) => showSpoilers || !t.isSpoiler)
      .filter((t) => {
        if (q && !t.name.toLowerCase().includes(q) && !t.category.toLowerCase().includes(q)) return false;
        const level = getEffectiveRuleLevel(t.name, t.category, t.isAnimal, workspace.settings.categoryRules, t.topicId);
        const total = t.yesSum + t.noSum;
        const isFlagged = total >= minVotes && (t.yesSum > t.noSum || (t.yesSum >= 2 && t.yesSum / total >= 0.4));
        if (topicFilter === 'animals') return t.isAnimal;
        if (topicFilter === 'flagged') return isFlagged || (level !== 'off' && t.yesSum > 0);
        return true;
      })
      .sort((a, b) => {
        const la = getEffectiveRuleLevel(a.name, a.category, a.isAnimal, workspace.settings.categoryRules, a.topicId);
        const lb = getEffectiveRuleLevel(b.name, b.category, b.isAnimal, workspace.settings.categoryRules, b.topicId);
        const rank = (l: string) => (l === 'block' ? 0 : l === 'warn' ? 1 : 2);
        if (rank(la) !== rank(lb)) return rank(la) - rank(lb);
        if (a.isAnimal !== b.isAnimal) return a.isAnimal ? -1 : 1;
        return b.yesSum - a.yesSum;
      });
  }, [lookup, topicSearch, topicFilter, showSpoilers, workspace.settings.categoryRules, workspace.settings.minVoteThreshold]);

  if (!item || !active) return null;

  const saved = isInWatchlist(active.mediaKey);
  const safety = getSafety(active.mediaKey);
  const customLists = Object.values(workspace.lists);
  const backdropUrl = tmdbImg(active.backdropPath || active.posterPath, 'w1280');
  const posterUrl = tmdbImg(active.posterPath, 'w500');
  const hasTrailer = Boolean(detail?.videos?.some((v) => v.type === 'Trailer' || v.type === 'Teaser'));

  const handleForceRecheckDtdd = async () => {
    setDtddChecking(true);
    setDtddErrorMsg(null);
    const res = await ensureDtddLookup({
      mediaKey: active.mediaKey,
      tmdbId: active.tmdbId,
      mediaType: active.mediaType,
      title: active.title,
      releaseYear: active.releaseYear,
      imdbId: detail?.imdbId || active.imdbId,
      priority: true,
      force: true,
    });
    setDtddChecking(false);
    if (res?.error) {
      setDtddErrorMsg(res.error);
      pushToast(res.error, 'error');
    } else if (res?.matched) {
      pushToast(`Updated DTDD warnings (${res.topics.length} topics).`, 'success');
    } else {
      pushToast('No verified DTDD match found for this title.', 'info');
    }
  };

  const handleCheckEpisodeSafety = async (ep: EpisodeItem) => {
    if (!detail) return;
    const epKey = `S${ep.season_number}E${ep.episode_number}`;
    setEpSafetyMap((prev) => ({ ...prev, [epKey]: { loading: true } }));
    try {
      const res = await fetchDtddLookup({
        imdbId: detail.imdbId,
        title: detail.title,
        year: detail.releaseYear,
        season: ep.season_number,
        episode: ep.episode_number,
        priority: true,
      });
      setEpSafetyMap((prev) => ({ ...prev, [epKey]: { loading: false, result: res } }));
    } catch {
      setEpSafetyMap((prev) => ({ ...prev, [epKey]: { loading: false } }));
      pushToast('Could not check episode warnings.', 'error');
    }
  };

  const handleAddSkip = (e: React.FormEvent) => {
    e.preventDefault();
    const startSec = parseClockInput(skipStart);
    const endSec = parseClockInput(skipEnd);
    if (endSec <= startSec) return;
    addSkipTimestamp(active.mediaKey, {
      label: skipLabel.trim() || 'Skip scene',
      startSeconds: startSec,
      endSeconds: endSec,
      category: skipCategory,
    });
    setSkipLabel('Sensitive scene');
    setSkipStart('00:00');
    setSkipEnd('00:30');
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-0 sm:p-4 bg-[var(--scrim)] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl bg-[var(--surface)] sm:border border-[var(--hairline)] sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-screen sm:max-h-[92vh] animate-fade-in-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Hero Backdrop */}
        <div className="relative h-56 sm:h-72 shrink-0 bg-[var(--surface-soft)] overflow-hidden">
          {backdropUrl ? (
            <img
              src={backdropUrl}
              alt={active.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[var(--accent-soft)] to-[var(--surface-soft)]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--surface)] via-[var(--surface)]/45 to-black/30" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close title details"
            className="absolute top-4 right-4 z-10 p-2 rounded-full bg-black/55 text-white hover:bg-black/75 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="absolute bottom-4 left-5 right-5 flex items-end gap-4 sm:gap-6">
            <div className="hidden sm:block w-28 lg:w-32 aspect-[2/3] rounded-xl overflow-hidden border-2 border-[var(--surface)] shadow-xl shrink-0 bg-[var(--surface-soft)]">
              {posterUrl ? (
                <img src={posterUrl} alt={active.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              ) : (
                <PosterFallback title={active.title} />
              )}
            </div>
            <div className="min-w-0 flex-1 pb-1">
              <div className="mb-1.5 flex items-center gap-2">
                <SafetyBadge status={safety.status} label={safety.label} />
                {detail?.certification && (
                  <span className="text-xs font-mono-num text-[var(--ink-muted)] font-medium">
                    {detail.certification}
                  </span>
                )}
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[var(--ink)] leading-tight text-balance">
                {active.title}
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-[var(--ink-muted)] mt-1 font-mono-num">
                <span>{active.releaseYear || 'TBA'}</span>
                <span>·</span>
                <span>{active.mediaType === 'tv' ? 'TV Series' : 'Movie'}</span>
                {detail?.runtime ? (
                  <>
                    <span>·</span>
                    <span>{formatRuntime(detail.runtime)}</span>
                  </>
                ) : detail?.numberOfSeasons ? (
                  <>
                    <span>·</span>
                    <span>{detail.numberOfSeasons} season{detail.numberOfSeasons === 1 ? '' : 's'}</span>
                  </>
                ) : null}
                {active.voteAverage > 0 && (
                  <>
                    <span>·</span>
                    <span>TMDB {active.voteAverage.toFixed(1)}</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-8">
          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onPlay(active, selectedSeason, 1, false)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-semibold hover:bg-[var(--accent-hover)] transition-colors"
            >
              <Play className="w-4 h-4 fill-current" />
              Play Now
            </button>
            {hasTrailer && (
              <button
                type="button"
                onClick={() => onPlay(active, selectedSeason, 1, true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--surface-soft)] text-[var(--ink)] text-sm font-medium hover:bg-[var(--hairline)] transition-colors"
              >
                <Film className="w-4 h-4" />
                Trailer
              </button>
            )}
            <button
              type="button"
              onClick={() => onLinkWatchTime(active, selectedSeason, 1)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-sm font-medium hover:brightness-95 transition-colors"
            >
              <Users className="w-4 h-4" />
              Watch Together
            </button>
            <button
              type="button"
              onClick={() => toggleWatchlist(active)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-medium transition-colors ${
                saved
                  ? 'border-[var(--safe)]/40 bg-[var(--safe-soft)] text-[var(--safe)]'
                  : 'border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-soft)]'
              }`}
            >
              {saved ? <Check className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
              {saved ? 'In Watchlist' : 'My List'}
            </button>
            <button
              type="button"
              onClick={() => onLog(active)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink)] text-sm font-medium hover:bg-[var(--surface-soft)] transition-colors"
            >
              <NotebookPen className="w-4 h-4" />
              Log
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowListPicker((v) => !v)}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-soft)] text-sm transition-colors"
                title="Add to custom list"
              >
                <ListPlus className="w-4 h-4" />
                List
              </button>
              {showListPicker && (
                <div className="absolute left-0 top-full mt-2 w-56 rounded-xl bg-[var(--surface)] border border-[var(--hairline)] shadow-xl p-2 z-20">
                  {customLists.length === 0 ? (
                    <p className="text-xs text-[var(--ink-muted)] p-2">Create a custom list in the Lists tab first.</p>
                  ) : (
                    customLists.map((list) => (
                      <button
                        key={list.listId}
                        type="button"
                        onClick={() => {
                          addItemToList(list.listId, {
                            mediaKey: active.mediaKey,
                            tmdbId: active.tmdbId,
                            mediaType: active.mediaType,
                            title: active.title,
                            posterPath: active.posterPath || '',
                            releaseYear: active.releaseYear || '',
                          });
                          setShowListPicker(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg text-sm text-[var(--ink)] hover:bg-[var(--surface-soft)] truncate"
                      >
                        {list.name}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-[var(--block-soft)] text-[var(--block)] text-sm">{error}</div>
          )}

          {/* Overview + Metadata */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="md:col-span-2 space-y-2.5">
              {detail?.tagline && (
                <p className="text-sm italic text-[var(--ink-muted)]">"{detail.tagline}"</p>
              )}
              <p className="text-sm sm:text-base leading-relaxed text-[var(--ink)] max-w-2xl">
                {active.overview || (loading ? 'Loading synopsis...' : 'No synopsis available.')}
              </p>
              {detail?.genres && detail.genres.length > 0 && (
                <p className="text-xs text-[var(--ink-muted)] pt-1">
                  {detail.genres.map((g) => g.name).join(' · ')}
                </p>
              )}
            </div>
            <div className="space-y-3 text-sm border-t md:border-t-0 md:border-l border-[var(--hairline)] pt-4 md:pt-0 md:pl-6">
              <div>
                <span className="text-xs text-[var(--ink-muted)] block mb-1">Streaming availability (US)</span>
                <p className="text-[var(--ink)]">
                  {detail?.watchProviderNames?.length
                    ? detail.watchProviderNames.slice(0, 5).join(', ')
                    : loading
                    ? 'Checking providers...'
                    : 'Not listed on US subscription platforms'}
                </p>
              </div>
              {detail?.imdbId && (
                <div>
                  <span className="text-xs text-[var(--ink-muted)] block mb-1">Match IDs</span>
                  <p className="font-mono-num text-xs text-[var(--ink-muted)]">
                    TMDB {detail.tmdbId} · IMDb {detail.imdbId}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* DoesTheDogDie Content Warnings + Overrides + Custom Skips */}
          <section className="border-t border-[var(--hairline)] pt-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-[var(--ink)] flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[var(--accent)]" />
                  Content Warnings & Safety
                </h3>
                <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                  {safety.reason}
                  {lookup?.matchMethod && lookup.matchMethod !== 'none'
                    ? ` · Matched via ${lookup.matchMethod === 'imdb' ? 'IMDb ID' : 'Exact Title & Year'}`
                    : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleForceRecheckDtdd()}
                  disabled={dtddChecking}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--hairline)] bg-[var(--surface-soft)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--hairline)] disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${dtddChecking ? 'animate-spin' : ''}`} />
                  {dtddChecking ? 'Checking...' : 'Recheck DTDD'}
                </button>
                {lookup?.dtddId && (
                  <a
                    href={lookup.dtddUrl || `https://www.doesthedogdie.com/media/${lookup.dtddId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--hairline)] text-xs text-[var(--accent)] hover:underline"
                  >
                    DTDD <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                <SafetyBadge status={safety.status} label={safety.label} />
              </div>
            </div>

            {dtddErrorMsg && (
              <div className="p-3 rounded-xl bg-[var(--warn-soft)] text-[var(--warn)] text-xs">
                {dtddErrorMsg}
              </div>
            )}

            {/* Searchable & Filterable Automated DTDD Topic Votes */}
            {lookup?.matched && lookup.topics.length > 0 ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)]">
                    {(
                      [
                        { id: 'flagged', label: 'Flagged & Active' },
                        { id: 'animals', label: 'Animals' },
                        { id: 'all', label: `All (${lookup.topics.length})` },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setTopicFilter(tab.id)}
                        className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                          topicFilter === tab.id
                            ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[var(--ink-subtle)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={topicSearch}
                        onChange={(e) => setTopicSearch(e.target.value)}
                        placeholder="Search warnings..."
                        className="pl-8 pr-2.5 py-1.5 rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] text-xs text-[var(--ink)] w-44"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSpoilers((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:underline whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {showSpoilers ? 'Hide spoilers' : 'Show spoilers'}
                    </button>
                  </div>
                </div>

                {filteredTopics.length === 0 ? (
                  <p className="text-xs text-[var(--ink-muted)] py-4 text-center rounded-xl bg-[var(--surface-soft)]/60">
                    No topics in this filter. Switch to <strong>All</strong> or <strong>Animals</strong> to inspect every vote count.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
                    {filteredTopics.slice(0, 60).map((t) => {
                      const level = getEffectiveRuleLevel(
                        t.name,
                        t.category,
                        t.isAnimal,
                        workspace.settings.categoryRules,
                        t.topicId
                      );
                      const total = t.yesSum + t.noSum;
                      const yesPct = total > 0 ? Math.round((t.yesSum / total) * 100) : 0;
                      const isFlagged = total >= workspace.settings.minVoteThreshold && (t.yesSum > t.noSum || (t.yesSum >= 2 && yesPct >= 40));
                      return (
                        <div
                          key={t.topicId || t.name}
                          className={`p-3 rounded-xl border space-y-1.5 ${
                            isFlagged && level === 'block'
                              ? 'bg-[var(--block-soft)]/60 border-[var(--block)]/30'
                              : isFlagged && level === 'warn'
                              ? 'bg-[var(--warn-soft)]/60 border-[var(--warn)]/30'
                              : 'bg-[var(--surface-soft)]/70 border-[var(--hairline)]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-[var(--ink)]">{t.name}</div>
                              <div className="text-[11px] text-[var(--ink-muted)]">
                                {t.category} · rule: <span className="capitalize">{level}</span>
                              </div>
                            </div>
                            <span
                              className={`font-mono-num text-[11px] shrink-0 font-medium ${
                                isFlagged && level !== 'off' ? 'text-[var(--block)]' : 'text-[var(--ink-muted)]'
                              }`}
                            >
                              {t.yesSum}Y / {t.noSum}N
                            </span>
                          </div>
                          {total > 0 && (
                            <div className="h-1.5 rounded-full bg-[var(--hairline)] overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  isFlagged ? 'bg-[var(--block)]' : 'bg-[var(--safe)]'
                                }`}
                                style={{ width: `${yesPct}%` }}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : dtddChecking ? (
              <div className="flex items-center gap-2 p-4 rounded-xl bg-[var(--surface-soft)] text-sm text-[var(--ink-muted)]">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                Checking DoesTheDogDie community warnings...
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-[var(--unknown-soft)] text-sm text-[var(--ink-muted)]">
                Status is <strong className="text-[var(--ink)]">Unknown</strong> — titles without a verified DoesTheDogDie match or enough votes are never marked Safe.
              </div>
            )}

            {/* Manual Override & Custom Skip Timestamps */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-[var(--ink)]">Manual Safety Override</h4>
                <p className="text-xs text-[var(--ink-muted)]">
                  Overrides always take priority over automated DoesTheDogDie warnings.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(['safe', 'warn', 'blocked', ''] as const).map((ov) => (
                    <button
                      key={ov || 'auto'}
                      type="button"
                      onClick={() => setSafetyOverride(active.mediaKey, ov, overrideNote)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        (currentOverride?.overrideStatus || '') === ov
                          ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-ink)]'
                          : 'bg-[var(--surface-soft)] border-[var(--hairline)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {ov === '' ? 'Use Automated' : ov.charAt(0).toUpperCase() + ov.slice(1)}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={overrideNote}
                  onChange={(e) => setOverrideNote(e.target.value)}
                  onBlur={() => {
                    if (currentOverride?.overrideStatus) {
                      setSafetyOverride(active.mediaKey, currentOverride.overrideStatus, overrideNote);
                    }
                  }}
                  placeholder="Optional reason (e.g., dog survives at 1:12:00)"
                  className="w-full rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-3 py-2 text-xs text-[var(--ink)]"
                />
              </div>

              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-[var(--ink)]">Custom Scene Skip Timestamps</h4>
                <form onSubmit={handleAddSkip} className="grid grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={skipLabel}
                    onChange={(e) => setSkipLabel(e.target.value)}
                    placeholder="Label"
                    className="col-span-5 rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-2.5 py-1.5 text-xs text-[var(--ink)]"
                  />
                  <input
                    type="text"
                    value={skipStart}
                    onChange={(e) => setSkipStart(e.target.value)}
                    placeholder="MM:SS"
                    className="col-span-3 rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-2 py-1.5 text-xs font-mono-num text-[var(--ink)]"
                  />
                  <input
                    type="text"
                    value={skipEnd}
                    onChange={(e) => setSkipEnd(e.target.value)}
                    placeholder="MM:SS"
                    className="col-span-3 rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-2 py-1.5 text-xs font-mono-num text-[var(--ink)]"
                  />
                  <button
                    type="submit"
                    aria-label="Add skip timestamp"
                    className="col-span-1 flex items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-ink)]"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </form>
                <div className="flex gap-1.5 text-[11px]">
                  {['Intro', 'Animal scene', 'Jump scare', 'Gore'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        setSkipCategory(c);
                        setSkipLabel(`Skip ${c}`);
                      }}
                      className={`px-2 py-0.5 rounded border ${
                        skipCategory === c
                          ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--hairline)] text-[var(--ink-muted)]'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                {(currentOverride?.skips || []).length > 0 && (
                  <div className="space-y-1.5 max-h-28 overflow-y-auto">
                    {currentOverride!.skips.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-[var(--surface-soft)]"
                      >
                        <span className="truncate text-[var(--ink)]">
                          {s.label} ·{' '}
                          <span className="font-mono-num text-[var(--ink-muted)]">
                            {formatClock(s.startSeconds)}–{formatClock(s.endSeconds)}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => removeSkipTimestamp(active.mediaKey, s.id)}
                          aria-label="Remove skip"
                          className="text-[var(--ink-subtle)] hover:text-[var(--block)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* TV Seasons & Episodes with Episode-Level Safety Checks */}
          {detail?.mediaType === 'tv' && detail.seasons.length > 0 && (
            <section className="border-t border-[var(--hairline)] pt-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-lg font-semibold text-[var(--ink)]">Seasons & Episodes</h3>
                <select
                  value={selectedSeason}
                  onChange={(e) => setSelectedSeason(Number(e.target.value))}
                  className="rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-3 py-1.5 text-sm text-[var(--ink)]"
                >
                  {detail.seasons.map((s) => (
                    <option key={s.id} value={s.season_number}>
                      {s.name} ({s.episode_count} eps)
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-xs text-[var(--ink-subtle)]">
                Check an episode for watched status (Continue Watching only) or tap the shield icon to inspect episode-specific DoesTheDogDie warnings.
              </p>

              {loadingEps ? (
                <div className="flex items-center gap-2 text-sm text-[var(--ink-muted)] py-6">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                  Loading episodes...
                </div>
              ) : (
                <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                  {episodes.map((ep) => {
                    const epKey = `S${ep.season_number}E${ep.episode_number}`;
                    const watched = isEpisodeWatched(detail.mediaKey, ep.season_number, ep.episode_number);
                    const epCheck = epSafetyMap[epKey];
                    const epFlagged =
                      epCheck?.result?.matched
                        ? epCheck.result.topics.filter((t) => {
                            const total = t.yesSum + t.noSum;
                            const isFlagged =
                              total >= workspace.settings.minVoteThreshold &&
                              (t.yesSum > t.noSum || (t.yesSum >= 2 && t.yesSum / total >= 0.4));
                            return (
                              isFlagged &&
                              getEffectiveRuleLevel(t.name, t.category, t.isAnimal, workspace.settings.categoryRules, t.topicId) !== 'off'
                            );
                          })
                        : [];
                    const thumb = tmdbImg(ep.still_path, 'w342');
                    return (
                      <div
                        key={ep.id}
                        className="p-2.5 rounded-xl border border-[var(--hairline)] bg-[var(--surface-soft)]/50 hover:bg-[var(--surface-soft)] transition-colors space-y-2"
                      >
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => onPlay(detail, ep.season_number, ep.episode_number, false)}
                            className="relative w-28 sm:w-36 aspect-video rounded-lg overflow-hidden bg-[var(--hairline)] shrink-0 group"
                          >
                            {thumb ? (
                              <img src={thumb} alt={ep.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[var(--ink-muted)]">
                                <Film className="w-5 h-5" />
                              </div>
                            )}
                            <span className="absolute inset-0 bg-black/35 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                              <Play className="w-6 h-6 text-white fill-current" />
                            </span>
                          </button>
                          <div className="flex-1 min-w-0">
                            <button
                              type="button"
                              onClick={() => onPlay(detail, ep.season_number, ep.episode_number, false)}
                              className="text-sm font-medium text-[var(--ink)] hover:text-[var(--accent)] text-left truncate block w-full"
                            >
                              <span className="font-mono-num text-[var(--ink-muted)] mr-1.5">
                                E{ep.episode_number}
                              </span>
                              {ep.name}
                            </button>
                            <p className="text-xs text-[var(--ink-muted)] line-clamp-2 mt-0.5">
                              {ep.overview || 'No episode summary available.'}
                            </p>
                            {ep.runtime && (
                              <span className="text-[11px] font-mono-num text-[var(--ink-subtle)]">
                                {ep.runtime}m
                              </span>
                            )}
                          </div>
                          <div className="flex flex-col gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                toggleEpisodeWatched({
                                  mediaKey: detail.mediaKey,
                                  tmdbId: detail.tmdbId,
                                  title: detail.title,
                                  posterPath: detail.posterPath,
                                  backdropPath: detail.backdropPath,
                                  seasonNumber: ep.season_number,
                                  episodeNumber: ep.episode_number,
                                  episodeTitle: ep.name,
                                })
                              }
                              title={watched ? 'Mark unwatched' : 'Mark episode watched'}
                              className={`p-2 rounded-lg transition-colors ${
                                watched
                                  ? 'bg-[var(--safe-soft)] text-[var(--safe)]'
                                  : 'bg-[var(--surface)] border border-[var(--hairline)] text-[var(--ink-subtle)] hover:text-[var(--ink)]'
                              }`}
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCheckEpisodeSafety(ep)}
                              title="Check episode DTDD warnings"
                              className="p-2 rounded-lg bg-[var(--surface)] border border-[var(--hairline)] text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors"
                            >
                              {epCheck?.loading ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <ShieldAlert className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>
                        {epCheck?.result && (
                          <div className="text-[11px] px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--hairline)] text-[var(--ink-muted)]">
                            {!epCheck.result.matched ? (
                              <span>Episode warning status: <strong>Unknown</strong> (no episode match on DTDD).</span>
                            ) : epFlagged.length > 0 ? (
                              <span className="text-[var(--block)] font-medium">
                                Flagged in {epKey}: {epFlagged.slice(0, 3).map((t) => `${t.name} (${t.yesSum}Y/${t.noSum}N)`).join(', ')}
                              </span>
                            ) : (
                              <span>{epKey}: No active blocked/warned triggers flagged by community votes (check show-level warnings too).</span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Cast */}
          {detail?.cast && detail.cast.length > 0 && (
            <section className="border-t border-[var(--hairline)] pt-6 space-y-3">
              <h3 className="text-lg font-semibold text-[var(--ink)]">Cast</h3>
              <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">
                {detail.cast.map((c) => {
                  const avatar = tmdbImg(c.profilePath, 'w185');
                  return (
                    <div key={c.id} className="shrink-0 w-24 text-center">
                      <div className="w-20 h-20 mx-auto rounded-full overflow-hidden bg-[var(--surface-soft)] border border-[var(--hairline)]">
                        {avatar ? (
                          <img src={avatar} alt={c.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs text-[var(--ink-muted)]">
                            {c.name.slice(0, 1)}
                          </div>
                        )}
                      </div>
                      <div className="text-xs font-medium text-[var(--ink)] mt-1.5 truncate">{c.name}</div>
                      <div className="text-[11px] text-[var(--ink-muted)] truncate">{c.character}</div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Recommendations */}
          {detail?.recommendations && detail.recommendations.length > 0 && (
            <section className="border-t border-[var(--hairline)] pt-6 space-y-3">
              <h3 className="text-lg font-semibold text-[var(--ink)]">More Like This</h3>
              <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                {detail.recommendations.slice(0, 10).map((rec) => (
                  <PosterCard
                    key={rec.mediaKey}
                    item={rec}
                    onOpenDetail={onOpenDetail}
                    onPlay={(i) => onPlay(i, 1, 1, false)}
                    onLog={onLog}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
