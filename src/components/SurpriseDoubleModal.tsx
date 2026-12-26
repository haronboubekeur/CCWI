import React, { useMemo, useState } from 'react';
import { Bookmark, Clock, Play, Shuffle, Sparkles, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ALL_GENRE_NAMES, formatRuntime, TMDB_GENRES, tmdbImg } from '../lib/safety';
import { MediaSummary } from '../types';
import { PosterFallback, SafetyBadge } from './ui/Primitives';

interface SurpriseDoubleModalProps {
  open: boolean;
  onClose: () => void;
  pool: MediaSummary[];
  onPlay: (item: MediaSummary) => void;
  onOpenDetail: (item: MediaSummary) => void;
}

export const SurpriseDoubleModal: React.FC<SurpriseDoubleModalProps> = ({
  open,
  onClose,
  pool,
  onPlay,
  onOpenDetail,
}) => {
  const { workspace, getSafety, toggleWatchlist, isInWatchlist, createList, addItemToList } = useApp();
  const [mode, setMode] = useState<'surprise' | 'double'>('surprise');
  const [mediaFilter, setMediaFilter] = useState<'all' | 'movie' | 'tv'>('all');
  const [genreFilter, setGenreFilter] = useState('');
  const [maxRuntime, setMaxRuntime] = useState(0);
  const [hideBlocked, setHideBlocked] = useState(true);
  const [picked, setPicked] = useState<MediaSummary | null>(null);
  const [pair, setPair] = useState<[MediaSummary, MediaSummary] | null>(null);

  const candidates = useMemo(() => {
    const byKey = new Map<string, MediaSummary>();
    pool.forEach((p) => byKey.set(p.mediaKey, p));
    Object.values(workspace.watchlist).forEach((w) => {
      if (!byKey.has(w.mediaKey)) {
        byKey.set(w.mediaKey, {
          mediaKey: w.mediaKey,
          tmdbId: w.tmdbId,
          imdbId: w.imdbId,
          mediaType: w.mediaType,
          title: w.title,
          overview: '',
          posterPath: w.posterPath,
          backdropPath: w.backdropPath,
          releaseDate: w.releaseYear,
          releaseYear: w.releaseYear,
          voteAverage: w.rating,
          voteCount: 100,
          genreIds: w.genres.map((g) => g.id),
          genres: w.genres,
          runtime: w.runtime,
        });
      }
    });

    return Array.from(byKey.values()).filter((item) => {
      if (mediaFilter !== 'all' && item.mediaType !== mediaFilter) return false;
      if (genreFilter) {
        const names = item.genres?.map((g) => g.name) || item.genreIds.map((id) => TMDB_GENRES[id] || '');
        if (!names.includes(genreFilter)) return false;
      }
      if (maxRuntime > 0 && item.runtime && item.runtime > maxRuntime) return false;
      if (hideBlocked && getSafety(item.mediaKey).status === 'blocked') return false;
      return true;
    });
  }, [pool, workspace.watchlist, mediaFilter, genreFilter, maxRuntime, hideBlocked, getSafety]);

  if (!open) return null;

  const rollSurprise = () => {
    if (candidates.length === 0) return;
    const idx = Math.floor(Math.random() * candidates.length);
    setPicked(candidates[idx]);
  };

  const rollDoubleFeature = () => {
    if (candidates.length < 2) return;
    const first = candidates[Math.floor(Math.random() * candidates.length)];
    const rest = candidates.filter((c) => c.mediaKey !== first.mediaKey);
    const second = rest[Math.floor(Math.random() * rest.length)];
    setPair([first, second]);
  };

  const saveDoubleAsList = () => {
    if (!pair) return;
    const id = createList(
      `Double Feature: ${new Date().toLocaleDateString()}`,
      `${pair[0].title} + ${pair[1].title}`,
      true
    );
    pair.forEach((p) =>
      addItemToList(id, {
        mediaKey: p.mediaKey,
        tmdbId: p.tmdbId,
        mediaType: p.mediaType,
        title: p.title,
        posterPath: p.posterPath,
        releaseYear: p.releaseYear,
      })
    );
  };

  const totalPairMinutes = pair
    ? (pair[0].runtime || 105) + (pair[1].runtime || 105)
    : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--scrim)] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[var(--surface)] border border-[var(--hairline)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh] animate-fade-in-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--hairline)]">
          <div className="flex items-center gap-2 p-1 rounded-lg bg-[var(--surface-soft)]">
            <button
              type="button"
              onClick={() => setMode('surprise')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'surprise'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              Surprise Me
            </button>
            <button
              type="button"
              onClick={() => setMode('double')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'double'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              Double Feature
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-soft)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {/* Shared Filters */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <select
              value={mediaFilter}
              onChange={(e) => setMediaFilter(e.target.value as 'all' | 'movie' | 'tv')}
              className="rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-2.5 py-2 text-xs text-[var(--ink)]"
            >
              <option value="all">Movies & TV</option>
              <option value="movie">Movies only</option>
              <option value="tv">TV only</option>
            </select>
            <select
              value={genreFilter}
              onChange={(e) => setGenreFilter(e.target.value)}
              className="rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-2.5 py-2 text-xs text-[var(--ink)]"
            >
              <option value="">Any genre</option>
              {ALL_GENRE_NAMES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
            <select
              value={maxRuntime}
              onChange={(e) => setMaxRuntime(Number(e.target.value))}
              className="rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-2.5 py-2 text-xs text-[var(--ink)]"
            >
              <option value={0}>Any runtime</option>
              <option value={95}>Under 95m</option>
              <option value={120}>Under 2h</option>
              <option value={150}>Under 2h 30m</option>
            </select>
            <label className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] text-xs text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={hideBlocked}
                onChange={(e) => setHideBlocked(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              Safe filter
            </label>
          </div>

          <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
            <span className="font-mono-num">{candidates.length} eligible titles in pool</span>
            <button
              type="button"
              onClick={mode === 'surprise' ? rollSurprise : rollDoubleFeature}
              disabled={mode === 'surprise' ? candidates.length === 0 : candidates.length < 2}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold hover:bg-[var(--accent-hover)] disabled:opacity-40 transition-colors"
            >
              <Shuffle className="w-3.5 h-3.5" />
              {mode === 'surprise' ? 'Pick for Us' : 'Plan Double Feature'}
            </button>
          </div>

          {mode === 'surprise' && (
            picked ? (
              <div className="flex flex-col sm:flex-row gap-4 p-4 rounded-xl border border-[var(--hairline)] bg-[var(--surface-soft)]/50">
                <button
                  type="button"
                  onClick={() => {
                    onOpenDetail(picked);
                    onClose();
                  }}
                  className="w-32 aspect-[2/3] rounded-xl overflow-hidden shrink-0 border border-[var(--hairline)] mx-auto sm:mx-0"
                >
                  {picked.posterPath ? (
                    <img
                      src={tmdbImg(picked.posterPath, 'w342')}
                      alt={picked.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <PosterFallback title={picked.title} />
                  )}
                </button>
                <div className="flex-1 space-y-2.5">
                  <SafetyBadge status={getSafety(picked.mediaKey).status} />
                  <h3 className="text-xl font-bold text-[var(--ink)]">{picked.title}</h3>
                  <p className="text-xs font-mono-num text-[var(--ink-muted)]">
                    {picked.releaseYear} · {picked.mediaType === 'tv' ? 'TV Series' : 'Movie'}
                    {picked.voteAverage ? ` · ${picked.voteAverage.toFixed(1)}` : ''}
                  </p>
                  <p className="text-sm text-[var(--ink-muted)] line-clamp-3">
                    {picked.overview || 'Ready for movie night.'}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        onPlay(picked);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Play Now
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleWatchlist(picked)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--hairline)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)]"
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      {isInWatchlist(picked.mediaKey) ? 'In Watchlist' : 'Add to Watchlist'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-10 text-center text-sm text-[var(--ink-muted)] flex flex-col items-center gap-2">
                <Sparkles className="w-6 h-6 text-[var(--accent)] opacity-70" />
                Click <strong>Pick for Us</strong> to draw a random safe pick matching your filters.
              </div>
            )
          )}

          {mode === 'double' && (
            pair ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {pair.map((p, idx) => (
                    <div
                      key={p.mediaKey}
                      className="flex gap-3 p-3 rounded-xl border border-[var(--hairline)] bg-[var(--surface-soft)]/50"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onOpenDetail(p);
                          onClose();
                        }}
                        className="w-20 aspect-[2/3] rounded-lg overflow-hidden shrink-0 border border-[var(--hairline)]"
                      >
                        {p.posterPath ? (
                          <img
                            src={tmdbImg(p.posterPath, 'w185')}
                            alt={p.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <PosterFallback title={p.title} />
                        )}
                      </button>
                      <div className="min-w-0 flex-1 space-y-1">
                        <span className="text-[11px] font-mono-num text-[var(--accent)] font-semibold">
                          Feature {idx + 1}
                        </span>
                        <div className="text-sm font-semibold text-[var(--ink)] truncate">{p.title}</div>
                        <div className="text-xs font-mono-num text-[var(--ink-muted)]">
                          {p.releaseYear} · {p.runtime ? formatRuntime(p.runtime) : 'est. 1h 45m'}
                        </div>
                        <div className="pt-1">
                          <SafetyBadge status={getSafety(p.mediaKey).status} compact />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono-num text-[var(--ink-muted)]">
                    <Clock className="w-3.5 h-3.5" />
                    Combined runtime ≈ {formatRuntime(totalPairMinutes)}
                  </span>
                  <button
                    type="button"
                    onClick={saveDoubleAsList}
                    className="px-4 py-2 rounded-lg border border-[var(--hairline)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-soft)]"
                  >
                    Save Pair as List
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-10 text-center text-sm text-[var(--ink-muted)]">
                Click <strong>Plan Double Feature</strong> to pair two titles for tonight's lineup.
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
