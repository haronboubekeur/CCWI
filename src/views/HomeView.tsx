import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Check, ChevronLeft, ChevronRight, Info, Play, RefreshCw, Shuffle, SlidersHorizontal, Sparkles, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { fetchCatalogPage, fetchRecommendations, fetchSimilar } from '../lib/api';
import {
  buildHiddenGemQuery,
  CandidateSignals,
  diversifyRecommendations,
  RecTuningMode,
  scoreCandidate,
  ScoredRecommendation,
} from '../lib/recommender';
import { formatClock, tmdbImg } from '../lib/safety';
import { BrowseParams, MediaSummary, MediaType } from '../types';
import { PosterCard } from '../components/PosterCard';
import { SafetyBadge, SkeletonPosterRow } from '../components/ui/Primitives';

interface RowSpec {
  id: string;
  title: string;
  endpoint: string;
  mediaType: MediaType;
  query?: Record<string, string | number>;
}

const CATALOG_ROWS: RowSpec[] = [
  { id: 'trending', title: 'Trending Now', endpoint: 'trending/all/week', mediaType: 'movie' },
  { id: 'now-playing', title: 'Now Playing', endpoint: 'movie/now_playing', mediaType: 'movie' },
  { id: 'popular-tv', title: 'Popular TV', endpoint: 'tv/popular', mediaType: 'tv' },
  { id: 'top-rated', title: 'Top Rated', endpoint: 'movie/top_rated', mediaType: 'movie' },
  { id: 'animation', title: 'Animation & Anime', endpoint: 'discover/tv', mediaType: 'tv', query: { with_genres: 16, sort_by: 'popularity.desc' } },
  { id: 'romance', title: 'Romance', endpoint: 'discover/movie', mediaType: 'movie', query: { with_genres: 10749, sort_by: 'popularity.desc' } },
  { id: 'comedy', title: 'Comedy', endpoint: 'discover/movie', mediaType: 'movie', query: { with_genres: 35, sort_by: 'popularity.desc' } },
  { id: 'mystery', title: 'Mystery', endpoint: 'discover/movie', mediaType: 'movie', query: { with_genres: 9648, sort_by: 'popularity.desc' } },
  { id: 'comfort', title: 'Comfort Watches', endpoint: 'discover/movie', mediaType: 'movie', query: { with_genres: '10751|16', sort_by: 'vote_average.desc', 'vote_count.gte': 600 } },
  { id: 'scifi', title: 'Sci-Fi & Fantasy', endpoint: 'discover/movie', mediaType: 'movie', query: { with_genres: '878|14', sort_by: 'popularity.desc' } },
];

const MOOD_PRESETS: Array<{ id: string; label: string; endpoint: string; mediaType: MediaType; query: Record<string, string | number> }> = [
  { id: 'cozy', label: 'Cozy & Warm', endpoint: 'discover/movie', mediaType: 'movie', query: { with_genres: '10751|35', 'vote_average.gte': 7, 'vote_count.gte': 400, sort_by: 'popularity.desc' } },
  { id: 'date', label: 'Date Night', endpoint: 'discover/movie', mediaType: 'movie', query: { with_genres: '10749,35', 'vote_average.gte': 6.8, 'vote_count.gte': 300, sort_by: 'popularity.desc' } },
  { id: 'short', label: 'Under 95m', endpoint: 'discover/movie', mediaType: 'movie', query: { 'with_runtime.lte': 95, 'with_runtime.gte': 65, 'vote_count.gte': 500, sort_by: 'vote_average.desc' } },
  { id: 'twist', label: 'Plot Twists', endpoint: 'discover/movie', mediaType: 'movie', query: { with_genres: '9648,53', 'vote_average.gte': 7.2, 'vote_count.gte': 800, sort_by: 'popularity.desc' } },
  { id: 'laugh', label: 'Laugh Out Loud', endpoint: 'discover/movie', mediaType: 'movie', query: { with_genres: 35, 'vote_average.gte': 7, 'vote_count.gte': 700, sort_by: 'vote_average.desc' } },
  { id: 'dreamy', label: 'Dreamy Animation', endpoint: 'discover/movie', mediaType: 'movie', query: { with_genres: 16, 'vote_average.gte': 7.5, 'vote_count.gte': 400, sort_by: 'vote_average.desc' } },
];

const STREAMING_PROVIDERS: Array<{ id: number; name: string }> = [
  { id: 8, name: 'Netflix' },
  { id: 337, name: 'Disney+' },
  { id: 1899, name: 'Max' },
  { id: 15, name: 'Hulu' },
  { id: 9, name: 'Prime Video' },
  { id: 350, name: 'Apple TV+' },
];

const HERO_FALLBACK_DAY = '/src/assets/images/hero_cinema_blush_1798253011901.jpg';
const HERO_FALLBACK_NIGHT = '/src/assets/images/hero_cinema_night_1798253012549.jpg';

interface HomeViewProps {
  onOpenDetail: (item: MediaSummary) => void;
  onPlay: (item: MediaSummary, season?: number, episode?: number) => void;
  onLog: (item: MediaSummary) => void;
  onSeeAll: (params: BrowseParams) => void;
  onOpenSurprise: (pool: MediaSummary[]) => void;
  onOpenWatchTogether: () => void;
  onOpenSettings: () => void;
}

const TUNING_MODES: Array<{ id: RecTuningMode; label: string }> = [
  { id: 'balanced', label: 'Balanced' },
  { id: 'safe', label: 'Safe Verified' },
  { id: 'gems', label: 'Hidden Gems' },
  { id: 'comfort', label: 'Comfort' },
];

const ScrollableShelf: React.FC<{
  title: string;
  subtitle?: string;
  items: MediaSummary[];
  scoredMap?: Record<string, { matchPercent: number; reason: string }>;
  headerExtra?: React.ReactNode;
  loading: boolean;
  error?: string;
  onSeeAll?: () => void;
  onOpenDetail: (item: MediaSummary) => void;
  onPlay: (item: MediaSummary) => void;
  onLog: (item: MediaSummary) => void;
}> = ({ title, subtitle, items, scoredMap, headerExtra, loading, error, onSeeAll, onOpenDetail, onPlay, onLog }) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const scrollByDir = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(420, el.clientWidth * 0.78), behavior: 'smooth' });
  };

  return (
    <section className="space-y-3 lazy-shelf">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-semibold text-[var(--ink)] tracking-tight">{title}</h2>
          {subtitle && (
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">{subtitle}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {headerExtra}
          {items.length > 4 && (
            <div className="hidden sm:flex items-center gap-1">
              <button
                type="button"
                onClick={() => scrollByDir(-1)}
                aria-label={`Scroll ${title} left`}
                className="p-1.5 rounded-lg border border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-soft)] transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollByDir(1)}
                aria-label={`Scroll ${title} right`}
                className="p-1.5 rounded-lg border border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-soft)] transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
          {onSeeAll && (
            <button
              type="button"
              onClick={onSeeAll}
              className="text-xs sm:text-sm font-medium text-[var(--accent)] hover:underline whitespace-nowrap"
            >
              See All
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <SkeletonPosterRow />
      ) : error ? (
        <div className="p-4 rounded-xl border border-[var(--hairline)] bg-[var(--surface-soft)] text-sm text-[var(--ink-muted)]">
          {error}
        </div>
      ) : items.length === 0 ? null : (
        <div ref={scrollerRef} className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
          {items.map((item) => {
            const meta = scoredMap?.[item.mediaKey];
            return (
              <PosterCard
                key={item.mediaKey}
                item={item}
                matchScore={meta?.matchPercent}
                matchReason={meta?.reason}
                onOpenDetail={onOpenDetail}
                onPlay={onPlay}
                onLog={onLog}
              />
            );
          })}
        </div>
      )}
    </section>
  );
};

export const HomeView: React.FC<HomeViewProps> = ({
  onOpenDetail,
  onPlay,
  onLog,
  onSeeAll,
  onOpenSurprise,
  onOpenWatchTogether,
  onOpenSettings,
}) => {
  const { health, refreshHealth, theme, workspace, getSafety, isInWatchlist, toggleWatchlist, tasteProfile, liteMode, activeProfile } = useApp();
  const [rows, setRows] = useState<Record<string, MediaSummary[]>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [loadingRows, setLoadingRows] = useState(true);
  const [visibleRowCount, setVisibleRowCount] = useState<number>(liteMode ? 3 : 5);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const [tuningMode, setTuningMode] = useState<RecTuningMode>('balanced');
  const [showTasteDna, setShowTasteDna] = useState(false);
  const [recLoading, setRecLoading] = useState(false);
  const [seedShelfRaw, setSeedShelfRaw] = useState<Array<{ title: string; sourceLabel: string; items: MediaSummary[] }>>([]);
  const [collaborativePool, setCollaborativePool] = useState<Array<{ item: MediaSummary; signals: CandidateSignals }>>([]);
  const [hiddenGemsRaw, setHiddenGemsRaw] = useState<MediaSummary[]>([]);
  const [activeMoodId, setActiveMoodId] = useState<string>('');
  const [activeProviderId, setActiveProviderId] = useState<number>(0);
  const [moodItems, setMoodItems] = useState<MediaSummary[]>([]);
  const [moodLoading, setMoodLoading] = useState(false);
  const catalogReqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Progressively mount lower catalog shelves as user scrolls (keeps Xbox / TV RAM & DOM light)
  useEffect(() => {
    if (visibleRowCount >= CATALOG_ROWS.length) return;
    const el = sentinelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleRowCount((c) => Math.min(CATALOG_ROWS.length, c + (liteMode ? 2 : 3)));
        }
      },
      { rootMargin: '260px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visibleRowCount, liteMode]);

  const selectedMood = MOOD_PRESETS.find((m) => m.id === activeMoodId) || null;
  const selectedProvider = STREAMING_PROVIDERS.find((p) => p.id === activeProviderId) || null;

  useEffect(() => {
    if ((!selectedMood && !selectedProvider) || !health.tmdbConfigured) {
      setMoodItems([]);
      setMoodLoading(false);
      return;
    }
    let cancelled = false;
    setMoodLoading(true);
    const endpoint = selectedMood?.endpoint || 'discover/movie';
    const mediaType: MediaType = selectedMood?.mediaType || 'movie';
    const query: Record<string, string | number> = {
      ...(selectedMood?.query || { sort_by: 'popularity.desc', 'vote_count.gte': 200 }),
    };
    if (selectedProvider) {
      query.with_watch_providers = selectedProvider.id;
      query.watch_region = 'US';
    }
    fetchCatalogPage(endpoint, 1, mediaType, query)
      .then((res) => {
        if (!cancelled) setMoodItems(res.items);
      })
      .catch(() => {
        if (!cancelled) setMoodItems([]);
      })
      .finally(() => {
        if (!cancelled) setMoodLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedMood, selectedProvider, health.tmdbConfigured]);

  const loadCatalog = async () => {
    const reqId = ++catalogReqRef.current;
    setLoadingRows(true);
    setRowErrors({});
    const nextRows: Record<string, MediaSummary[]> = {};
    const nextErrs: Record<string, string> = {};
    await Promise.all(
      CATALOG_ROWS.map(async (row) => {
        try {
          const res = await fetchCatalogPage(row.endpoint, 1, row.mediaType, row.query);
          nextRows[row.id] = res.items;
        } catch (err) {
          nextErrs[row.id] = err instanceof Error ? err.message : 'Unable to load catalog.';
        }
      })
    );
    if (!mountedRef.current || catalogReqRef.current !== reqId) return;
    setRows(nextRows);
    setRowErrors(nextErrs);
    setLoadingRows(false);
  };

  useEffect(() => {
    void loadCatalog();
  }, [health.tmdbConfigured]);

  // Multi-seed collaborative + negative-seed + hidden-gems candidate engine
  const seedSignature = useMemo(() => {
    const pos = tasteProfile.positiveSeeds.map((s) => s.mediaKey).join(',');
    const neg = tasteProfile.negativeSeeds.map((s) => s.mediaKey).join(',');
    const topG = tasteProfile.topGenres.map((g) => g.id).join(',');
    return `${pos}|${neg}|${topG}`;
  }, [tasteProfile]);

  useEffect(() => {
    if (!health.tmdbConfigured) {
      setCollaborativePool([]);
      setSeedShelfRaw([]);
      setHiddenGemsRaw([]);
      return;
    }

    let cancelled = false;
    const loadPersonalizedPools = async () => {
      setRecLoading(true);
      try {
        const candidateMap = new Map<string, { item: MediaSummary; posSeeds: Set<string>; negSeeds: Set<string>; fromSimilar: boolean }>();
        const upsert = (
          item: MediaSummary,
          kind: 'pos' | 'neg',
          seedTitle: string,
          fromSimilar = false
        ) => {
          const existing = candidateMap.get(item.mediaKey);
          if (existing) {
            if (kind === 'pos') existing.posSeeds.add(seedTitle);
            else existing.negSeeds.add(seedTitle);
            if (!fromSimilar) existing.fromSimilar = false;
          } else {
            candidateMap.set(item.mediaKey, {
              item,
              posSeeds: kind === 'pos' ? new Set([seedTitle]) : new Set(),
              negSeeds: kind === 'neg' ? new Set([seedTitle]) : new Set(),
              fromSimilar,
            });
          }
        };

        const shelves: Array<{ title: string; sourceLabel: string; items: MediaSummary[] }> = [];

        // Fan out up to 4 positive seeds (recommendations + similar on top 2)
        await Promise.all(
          tasteProfile.positiveSeeds.slice(0, 4).map(async (seed, idx) => {
            const [recs, sims] = await Promise.all([
              fetchRecommendations(seed.mediaType, seed.tmdbId).catch(() => []),
              idx < 2 ? fetchSimilar(seed.mediaType, seed.tmdbId).catch(() => []) : Promise.resolve([]),
            ]);
            recs.forEach((item) => upsert(item, 'pos', seed.title, false));
            sims.forEach((item) => upsert(item, 'pos', seed.title, true));
            if (idx < 2 && recs.length > 0) {
              const verb = seed.source === 'favorite' || seed.source === 'loved' ? 'loved' : seed.source === 'pinned' ? 'pinned' : 'watched';
              shelves.push({ title: seed.title, sourceLabel: `Because you ${verb} ${seed.title}`, items: recs });
            }
          })
        );

        // Fetch negative seeds to actively penalize recommendations linked to disliked/skipped titles
        await Promise.all(
          tasteProfile.negativeSeeds.slice(0, 2).map(async (seed) => {
            const recs = await fetchRecommendations(seed.mediaType, seed.tmdbId).catch(() => []);
            recs.forEach((item) => upsert(item, 'neg', seed.title, false));
          })
        );

        // Hidden gems discovery targeted to learned top genres (excluding avoided genres)
        const gemQuery = buildHiddenGemQuery(tasteProfile);
        const gemsPage = await fetchCatalogPage('discover/' + gemQuery.mediaType, 1, gemQuery.mediaType, gemQuery.query).catch(() => ({
          items: [],
          page: 1,
          totalPages: 1,
        }));

        if (cancelled) return;
        setCollaborativePool(
          Array.from(candidateMap.values()).map((entry) => ({
            item: entry.item,
            signals: {
              recommendedBySeeds: Array.from(entry.posSeeds),
              dislikedBySeeds: Array.from(entry.negSeeds),
              fromSimilar: entry.fromSimilar,
            },
          }))
        );
        // Preserve deterministic order of seed shelves
        const orderedShelves = shelves.sort((a, b) => {
          const idxA = tasteProfile.positiveSeeds.findIndex((s) => s.title === a.title);
          const idxB = tasteProfile.positiveSeeds.findIndex((s) => s.title === b.title);
          return idxA - idxB;
        });
        setSeedShelfRaw(orderedShelves);
        setHiddenGemsRaw(gemsPage.items);
      } finally {
        if (!cancelled) setRecLoading(false);
      }
    };

    void loadPersonalizedPools();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedSignature, health.tmdbConfigured]);

  const continueWatching = useMemo(() => {
    return Object.values(workspace.progress)
      .sort((a, b) => b.lastWatchedAt.localeCompare(a.lastWatchedAt))
      .slice(0, 12);
  }, [workspace.progress]);

  const heroItem = rows.trending?.[0] || rows['now-playing']?.[0] || null;
  const heroSafety = heroItem ? getSafety(heroItem.mediaKey) : null;
  const heroSaved = heroItem ? isInWatchlist(heroItem.mediaKey) : false;
  const heroBackdrop = heroItem
    ? tmdbImg(heroItem.backdropPath || heroItem.posterPath, 'w1280')
    : theme === 'dark'
    ? HERO_FALLBACK_NIGHT
    : HERO_FALLBACK_DAY;

  const fullPool = useMemo(() => {
    const map = new Map<string, MediaSummary>();
    Object.values(rows).forEach((arr) => arr.forEach((item) => map.set(item.mediaKey, item)));
    return Array.from(map.values());
  }, [rows]);

  // Rank & MMR-diversify Top Picks For You (blends collaborative multi-seed pool + hidden gems + catalog)
  const topPicks = useMemo(() => {
    const merged = new Map<string, { item: MediaSummary; signals: CandidateSignals }>();
    collaborativePool.forEach((c) => merged.set(c.item.mediaKey, c));
    hiddenGemsRaw.forEach((item) => {
      if (!merged.has(item.mediaKey)) merged.set(item.mediaKey, { item, signals: {} });
    });
    fullPool.forEach((item) => {
      if (!merged.has(item.mediaKey)) merged.set(item.mediaKey, { item, signals: {} });
    });

    let blockedHidden = 0;
    const scored: ScoredRecommendation[] = [];
    for (const { item, signals } of merged.values()) {
      if (tasteProfile.watchedKeys.has(item.mediaKey)) continue;
      if (tasteProfile.favoriteKeys.has(item.mediaKey)) continue;
      const safetyStatus = getSafety(item.mediaKey).status;
      if (safetyStatus === 'blocked') {
        blockedHidden += 1;
        continue;
      }
      if (tuningMode === 'safe' && safetyStatus === 'warn') continue;
      scored.push(scoreCandidate(item, tasteProfile, safetyStatus, signals, tuningMode));
    }

    const diversified = diversifyRecommendations(scored, 18);
    const metaMap: Record<string, { matchPercent: number; reason: string }> = {};
    diversified.forEach((s) => {
      metaMap[s.item.mediaKey] = { matchPercent: s.matchPercent, reason: s.reason };
    });
    return {
      items: diversified.map((s) => s.item),
      metaMap,
      blockedHidden,
    };
  }, [collaborativePool, hiddenGemsRaw, fullPool, tasteProfile, getSafety, tuningMode]);

  // Rerank secondary seed shelves (filters watched & blocked titles)
  const rankedSeedShelves = useMemo(() => {
    return seedShelfRaw
      .map((shelf) => {
        const scored: ScoredRecommendation[] = [];
        for (const item of shelf.items) {
          if (tasteProfile.watchedKeys.has(item.mediaKey) || tasteProfile.favoriteKeys.has(item.mediaKey)) continue;
          const safetyStatus = getSafety(item.mediaKey).status;
          if (safetyStatus === 'blocked') continue;
          scored.push(scoreCandidate(item, tasteProfile, safetyStatus, { recommendedBySeeds: [shelf.title] }, tuningMode));
        }
        const sorted = scored.sort((a, b) => b.rawScore - a.rawScore).slice(0, 16);
        const metaMap: Record<string, { matchPercent: number; reason: string }> = {};
        sorted.forEach((s) => {
          metaMap[s.item.mediaKey] = { matchPercent: s.matchPercent, reason: s.reason };
        });
        return {
          title: shelf.sourceLabel,
          items: sorted.map((s) => s.item),
          metaMap,
        };
      })
      .filter((s) => s.items.length >= 3);
  }, [seedShelfRaw, tasteProfile, getSafety, tuningMode]);

  // Hidden Gems shelf ranked against taste vector
  const hiddenGemsShelf = useMemo(() => {
    const scored: ScoredRecommendation[] = [];
    for (const item of hiddenGemsRaw) {
      if (tasteProfile.watchedKeys.has(item.mediaKey) || tasteProfile.favoriteKeys.has(item.mediaKey)) continue;
      const safetyStatus = getSafety(item.mediaKey).status;
      if (safetyStatus === 'blocked') continue;
      scored.push(scoreCandidate(item, tasteProfile, safetyStatus, {}, 'gems'));
    }
    const sorted = diversifyRecommendations(scored, 16);
    const metaMap: Record<string, { matchPercent: number; reason: string }> = {};
    sorted.forEach((s) => {
      metaMap[s.item.mediaKey] = { matchPercent: s.matchPercent, reason: s.reason };
    });
    return { items: sorted.map((s) => s.item), metaMap };
  }, [hiddenGemsRaw, tasteProfile, getSafety]);

  // Watchlist picks ranked for tonight (excludes blocked titles)
  const watchlistPicks = useMemo(() => {
    const list = Object.values(workspace.watchlist);
    if (list.length < 2) return { items: [], metaMap: {} as Record<string, { matchPercent: number; reason: string }> };
    const scored: ScoredRecommendation[] = [];
    for (const w of list) {
      if (tasteProfile.watchedKeys.has(w.mediaKey)) continue;
      const safetyStatus = getSafety(w.mediaKey).status;
      if (safetyStatus === 'blocked') continue;
      const summary: MediaSummary = {
        mediaKey: w.mediaKey,
        tmdbId: w.tmdbId,
        imdbId: w.imdbId || undefined,
        mediaType: w.mediaType,
        title: w.title,
        overview: w.note || '',
        posterPath: w.posterPath,
        backdropPath: w.backdropPath,
        releaseDate: '',
        releaseYear: w.releaseYear,
        voteAverage: w.rating,
        voteCount: 300,
        genreIds: (w.genres || []).map((g) => g.id),
        genres: w.genres,
        runtime: w.runtime || undefined,
      };
      const base = scoreCandidate(summary, tasteProfile, safetyStatus, { fromWatchlist: true }, tuningMode);
      if (w.priorityPinned) base.rawScore += 14;
      scored.push(base);
    }
    const sorted = scored.sort((a, b) => b.rawScore - a.rawScore).slice(0, 14);
    const metaMap: Record<string, { matchPercent: number; reason: string }> = {};
    sorted.forEach((s) => {
      metaMap[s.item.mediaKey] = { matchPercent: s.matchPercent, reason: s.reason };
    });
    return { items: sorted.map((s) => s.item), metaMap };
  }, [workspace.watchlist, tasteProfile, getSafety, tuningMode]);

  return (
    <div className="space-y-10 sm:space-y-12 pb-16">
      {/* Full-bleed Hero Spotlight */}
      <section className="relative w-full min-h-[460px] sm:min-h-[540px] lg:min-h-[600px] flex items-end overflow-hidden border-b border-[var(--hairline)]">
        <img
          src={heroBackdrop}
          alt={heroItem ? heroItem.title : 'Can Chelsea Watch It home cinema sanctuary'}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              theme === 'dark'
                ? 'linear-gradient(to top, #160f15 0%, rgba(22,15,21,0.78) 42%, rgba(22,15,21,0.22) 100%), linear-gradient(to right, rgba(22,15,21,0.92) 0%, rgba(22,15,21,0.45) 55%, transparent 100%)'
                : 'linear-gradient(to top, #fff7fa 0%, rgba(255,247,250,0.82) 38%, rgba(58,35,48,0.18) 100%), linear-gradient(to right, rgba(255,247,250,0.92) 0%, rgba(255,247,250,0.52) 50%, transparent 100%)',
          }}
        />

        <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pb-10 sm:pb-14 pt-24">
          {heroItem ? (
            <div className="max-w-2xl space-y-4">
              <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm font-medium text-[var(--ink-muted)]">
                <span className="text-[var(--accent)] font-semibold">#1 Trending Today</span>
                {heroSafety && <SafetyBadge status={heroSafety.status} label={heroSafety.label} />}
              </div>
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-[var(--ink)] tracking-tight leading-[1.06] text-balance">
                {heroItem.title}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-mono-num text-[var(--ink-muted)]">
                <span>{heroItem.releaseYear || 'New'}</span>
                <span aria-hidden="true">·</span>
                <span>{heroItem.mediaType === 'tv' ? 'TV Series' : 'Feature Film'}</span>
                {heroItem.voteAverage > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>TMDB {heroItem.voteAverage.toFixed(1)}</span>
                  </>
                )}
              </div>
              <p className="text-sm sm:text-base text-[var(--ink-muted)] leading-relaxed line-clamp-3 max-w-xl">
                {heroItem.overview}
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => onPlay(heroItem)}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-semibold hover:bg-[var(--accent-hover)] transition-colors shadow-sm"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Play
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDetail(heroItem)}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[var(--surface)]/90 border border-[var(--hairline-strong)] text-[var(--ink)] text-sm font-medium hover:bg-[var(--surface)] transition-colors backdrop-blur-sm"
                >
                  <Info className="w-4 h-4" />
                  More Info
                </button>
                <button
                  type="button"
                  onClick={() => toggleWatchlist(heroItem)}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[var(--surface)]/90 border border-[var(--hairline-strong)] text-[var(--ink)] text-sm font-medium hover:bg-[var(--surface)] transition-colors backdrop-blur-sm"
                >
                  {heroSaved ? <Check className="w-4 h-4 text-[var(--safe)]" /> : <Bookmark className="w-4 h-4" />}
                  {heroSaved ? 'In My List' : '+ My List'}
                </button>
              </div>
            </div>
          ) : (
            <div className="max-w-2xl space-y-4">
              <p className="text-xs sm:text-sm font-semibold text-[var(--accent)]">
                Cozy Cinema Sanctuary
              </p>
              <h1 className="text-4xl sm:text-5xl font-bold text-[var(--ink)] tracking-tight leading-[1.08] text-balance">
                Can Chelsea Watch It
              </h1>
              <p className="text-sm sm:text-base text-[var(--ink-muted)] leading-relaxed max-w-xl">
                {!health.tmdbConfigured
                  ? 'Your shared cloud library, safety rules, and Watch Together rooms are ready. Add your TMDB_API_KEY and DTDD_API_KEY in the AI Studio Secrets panel to load live catalogs and community warnings.'
                  : 'Loading trending movies, TV shows, and community safety data...'}
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    void refreshHealth();
                    void loadCatalog();
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-semibold hover:bg-[var(--accent-hover)] transition-colors"
                >
                  <RefreshCw className="w-4 h-4" />
                  Refresh Catalog
                </button>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--hairline-strong)] text-[var(--ink)] text-sm font-medium hover:bg-[var(--surface-soft)] transition-colors"
                >
                  Safety & Server Settings
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Main Content Container */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        {/* Workspace Utility Strip (clean actions below the fold) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--hairline)]">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
            <span>Animal triggers default to <strong className="text-[var(--block)]">Block</strong></span>
            <span aria-hidden="true">·</span>
            <span>Unverified titles always show <strong className="text-[var(--ink)]">Unknown</strong></span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenSurprise(fullPool)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--hairline)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-soft)] transition-colors whitespace-nowrap"
            >
              <Shuffle className="w-3.5 h-3.5 text-[var(--accent)]" />
              Surprise Me / Double Feature
            </button>
            <button
              type="button"
              onClick={onOpenWatchTogether}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold hover:brightness-95 transition-colors whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5" />
              Link Watch Time
            </button>
          </div>
        </div>

        {/* Missing Key Notice (compact & honest) */}
        {(!health.tmdbConfigured || !health.dtddConfigured) && (
          <div className="p-4 rounded-xl border border-[var(--hairline)] bg-[var(--surface-soft)] flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="space-y-0.5">
              <div className="font-semibold text-[var(--ink)]">Live API Keys Needed</div>
              <p className="text-xs text-[var(--ink-muted)]">
                {!health.tmdbConfigured && !health.dtddConfigured
                  ? 'Add TMDB_API_KEY and DTDD_API_KEY in the AI Studio Secrets panel (never in chat).'
                  : !health.tmdbConfigured
                  ? 'Add TMDB_API_KEY in the AI Studio Secrets panel to load posters, search, and trailers.'
                  : 'Add DTDD_API_KEY in the AI Studio Secrets panel to populate live DoesTheDogDie warnings.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                void refreshHealth();
                void loadCatalog();
              }}
              className="px-3.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--hairline-strong)] text-xs font-medium text-[var(--ink)]"
            >
              Recheck Keys
            </button>
          </div>
        )}

        {/* Continue Watching Row */}
        {continueWatching.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-xl sm:text-2xl font-semibold text-[var(--ink)] tracking-tight">
              Continue Watching
            </h2>
            <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
              {continueWatching.map((p) => {
                const frac = p.durationSeconds > 0 ? p.progressSeconds / p.durationSeconds : 0.08;
                const summary: MediaSummary = {
                  mediaKey: p.mediaKey,
                  tmdbId: p.tmdbId,
                  mediaType: p.mediaType,
                  title: p.title,
                  overview: '',
                  posterPath: p.posterPath,
                  backdropPath: p.backdropPath,
                  releaseDate: '',
                  releaseYear: '',
                  voteAverage: 0,
                  voteCount: 0,
                  genreIds: [],
                };
                const sub =
                  p.mediaType === 'tv'
                    ? `S${p.seasonNumber}E${p.episodeNumber} · ${formatClock(p.progressSeconds)}`
                    : `Resume ${formatClock(p.progressSeconds)}`;
                return (
                  <PosterCard
                    key={p.mediaKey}
                    item={summary}
                    progressFraction={frac}
                    subtitle={sub}
                    onOpenDetail={onOpenDetail}
                    onPlay={(i) => onPlay(i, p.seasonNumber || 1, p.episodeNumber || 1)}
                    onLog={onLog}
                  />
                );
              })}
            </div>
          </section>
        )}

        {/* Top Picks For You — Multi-Seed Taste Engine */}
        {(topPicks.items.length > 0 || recLoading) && (
          <div className="space-y-3">
            <ScrollableShelf
              title={`Top Picks For ${activeProfile.name}`}
              subtitle={
                tasteProfile.signalCount > 0
                  ? `Ranked from ${tasteProfile.positiveSeeds.length} favorite seed${tasteProfile.positiveSeeds.length === 1 ? '' : 's'}, ratings & safety rules${
                      topPicks.blockedHidden > 0 ? ` · ${topPicks.blockedHidden} blocked hidden` : ''
                    }`
                  : `Quality-ranked & safety-filtered${topPicks.blockedHidden > 0 ? ` · ${topPicks.blockedHidden} blocked hidden` : ''} — log or favorite titles to sharpen matches`
              }
              items={topPicks.items}
              scoredMap={topPicks.metaMap}
              loading={recLoading && topPicks.items.length === 0}
              headerExtra={
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="inline-flex items-center rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-0.5">
                    {TUNING_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setTuningMode(m.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                          tuningMode === m.id
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTasteDna((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap ${
                      showTasteDna
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                        : 'bg-[var(--surface)] border-[var(--hairline)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    Taste DNA
                  </button>
                </div>
              }
              onOpenDetail={onOpenDetail}
              onPlay={(i) => onPlay(i, 1, 1)}
              onLog={onLog}
            />

            {showTasteDna && (
              <div className="p-4 rounded-xl border border-[var(--hairline)] bg-[var(--surface-soft)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                    <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
                    Top Learned Genres
                  </div>
                  <p className="text-[var(--ink-muted)] leading-relaxed">
                    {tasteProfile.topGenres.length > 0
                      ? tasteProfile.topGenres.map((g) => g.name).join(', ')
                      : 'Rate or favorite a few titles to learn genre affinities.'}
                  </p>
                </div>
                <div className="space-y-1">
                  <div className="font-semibold text-[var(--ink)]">Active Seeds</div>
                  <p className="text-[var(--ink-muted)] leading-relaxed">
                    {tasteProfile.positiveSeeds.length > 0
                      ? tasteProfile.positiveSeeds.map((s) => s.title).join(' · ')
                      : 'None yet — add Four Favorites or log a 4★+ title.'}
                  </p>
                  {tasteProfile.negativeSeeds.length > 0 && (
                    <p className="text-[11px] text-[var(--block)]">
                      Steering away from: {tasteProfile.negativeSeeds.map((s) => s.title).join(', ')}
                    </p>
                  )}
                </div>
                <div className="space-y-1">
                  <div className="font-semibold text-[var(--ink)]">Era & Format Tilt</div>
                  <p className="text-[var(--ink-muted)] font-mono-num">
                    {tasteProfile.topDecade ? `Favorite era: ${tasteProfile.topDecade}` : 'Era: Open to all decades'}
                  </p>
                  <p className="text-[var(--ink-muted)] font-mono-num">
                    {tasteProfile.tvAffinity > 0.2
                      ? 'Leans toward TV Series'
                      : tasteProfile.tvAffinity < -0.2
                      ? 'Leans toward Feature Films'
                      : 'Balanced Film & TV'}
                    {tasteProfile.preferredRuntime ? ` · ~${tasteProfile.preferredRuntime}m` : ''}
                  </p>
                </div>
                <div className="space-y-1">
                  <div className="font-semibold text-[var(--ink)]">Signals Learned</div>
                  <p className="text-[var(--ink-muted)] font-mono-num">
                    {tasteProfile.diaryCount} logs · {tasteProfile.favoriteCount} favorites · {tasteProfile.watchlistCount} saved
                  </p>
                  {tasteProfile.avgRating > 0 && (
                    <p className="text-[var(--ink-muted)] font-mono-num">
                      Mean rating: {tasteProfile.avgRating.toFixed(2)}★
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Watchlist Ranked For Tonight */}
        {watchlistPicks.items.length >= 2 && (
          <ScrollableShelf
            title="From Your Watchlist Tonight"
            subtitle="Your saved titles ranked by match score, pins, and safety status"
            items={watchlistPicks.items}
            scoredMap={watchlistPicks.metaMap}
            loading={false}
            onOpenDetail={onOpenDetail}
            onPlay={(i) => onPlay(i, 1, 1)}
            onLog={onLog}
          />
        )}

        {/* Seed-based Personalized Rows (up to 2 distinct favorites/recent titles) */}
        {rankedSeedShelves.map((shelf) => (
          <ScrollableShelf
            key={shelf.title}
            title={shelf.title}
            items={shelf.items}
            scoredMap={shelf.metaMap}
            loading={false}
            onOpenDetail={onOpenDetail}
            onPlay={(i) => onPlay(i, 1, 1)}
            onLog={onLog}
          />
        ))}

        {/* Hidden Gems Row tailored to learned genres */}
        {hiddenGemsShelf.items.length >= 4 && (
          <ScrollableShelf
            title="Hidden Gems For You"
            subtitle={
              tasteProfile.topGenres.length > 0
                ? `High-rated under-the-radar picks in ${tasteProfile.topGenres.slice(0, 2).map((g) => g.name).join(' & ')}`
                : 'Critically acclaimed under-the-radar discoveries'
            }
            items={hiddenGemsShelf.items}
            scoredMap={hiddenGemsShelf.metaMap}
            loading={false}
            onOpenDetail={onOpenDetail}
            onPlay={(i) => onPlay(i, 1, 1)}
            onLog={onLog}
          />
        )}

        {/* Mood & Streaming Provider Quick Discovery Strip */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-[var(--ink-muted)] mr-1">Tonight's vibe:</span>
              {MOOD_PRESETS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setActiveMoodId((cur) => (cur === m.id ? '' : m.id))}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                    activeMoodId === m.id
                      ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-ink)]'
                      : 'bg-[var(--surface)] border-[var(--hairline)] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-soft)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <select
              aria-label="Filter by streaming service"
              value={activeProviderId}
              onChange={(e) => setActiveProviderId(Number(e.target.value))}
              className="rounded-lg bg-[var(--surface)] border border-[var(--hairline)] px-3 py-1.5 text-xs text-[var(--ink)]"
            >
              <option value={0}>Any Streaming Service</option>
              {STREAMING_PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  On {p.name}
                </option>
              ))}
            </select>
          </div>

          {(selectedMood || selectedProvider) && (
            <ScrollableShelf
              title={`${selectedMood ? selectedMood.label : 'Popular'}${selectedProvider ? ` on ${selectedProvider.name}` : ''}`}
              items={moodItems}
              loading={moodLoading}
              onSeeAll={() => {
                const query: Record<string, string | number> = {
                  ...(selectedMood?.query || { sort_by: 'popularity.desc', 'vote_count.gte': 200 }),
                };
                if (selectedProvider) {
                  query.with_watch_providers = selectedProvider.id;
                  query.watch_region = 'US';
                }
                onSeeAll({
                  title: `${selectedMood ? selectedMood.label : 'Popular'}${selectedProvider ? ` on ${selectedProvider.name}` : ''}`,
                  endpoint: selectedMood?.endpoint || 'discover/movie',
                  mediaType: selectedMood?.mediaType || 'movie',
                  query,
                });
              }}
              onOpenDetail={onOpenDetail}
              onPlay={(i) => onPlay(i, 1, 1)}
              onLog={onLog}
            />
          )}
        </section>

        {/* Netflix-grade Catalog Rows (progressively mounted for Xbox/TV speed) */}
        {CATALOG_ROWS.slice(0, visibleRowCount).map((row) => (
          <ScrollableShelf
            key={row.id}
            title={row.title}
            items={rows[row.id] || []}
            loading={loadingRows}
            error={rowErrors[row.id]}
            onSeeAll={() =>
              onSeeAll({
                title: row.title,
                endpoint: row.endpoint,
                mediaType: row.mediaType,
                query: row.query,
              })
            }
            onOpenDetail={onOpenDetail}
            onPlay={(i) => onPlay(i, 1, 1)}
            onLog={onLog}
          />
        ))}
        {visibleRowCount < CATALOG_ROWS.length && (
          <div ref={sentinelRef} className="flex justify-center py-6">
            <button
              type="button"
              onClick={() => setVisibleRowCount((c) => Math.min(CATALOG_ROWS.length, c + 3))}
              className="px-5 py-2 rounded-xl border border-[var(--hairline)] bg-[var(--surface)] text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-soft)]"
            >
              Load More Shelves ({CATALOG_ROWS.length - visibleRowCount} remaining)
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
