import React, { useEffect, useRef, useState } from 'react';
import { Bookmark, Check, NotebookPen, Pin, Play } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatRuntime, tmdbImg } from '../lib/safety';
import { scoreCandidate } from '../lib/recommender';
import { MediaSummary } from '../types';
import { PosterFallback, SafetyBadge } from './ui/Primitives';

interface PosterCardProps {
  item: MediaSummary;
  onOpenDetail: (item: MediaSummary) => void;
  onPlay: (item: MediaSummary) => void;
  onLog: (item: MediaSummary) => void;
  progressFraction?: number;
  subtitle?: string;
  pinned?: boolean;
  fluid?: boolean;
  rankNumber?: number;
  matchScore?: number;
  matchReason?: string;
}

export const PosterCard: React.FC<PosterCardProps> = ({
  item,
  onOpenDetail,
  onPlay,
  onLog,
  progressFraction,
  subtitle,
  pinned,
  fluid = false,
  rankNumber,
  matchScore,
  matchReason,
}) => {
  const { getSafety, ensureDtddLookup, isInWatchlist, toggleWatchlist, tasteProfile } = useApp();
  const [imgError, setImgError] = useState(false);
  const [hovered, setHovered] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const safety = getSafety(item.mediaKey);
  const saved = isInWatchlist(item.mediaKey);

  // Lazy-trigger DTDD safety lookup once per mediaKey when card enters viewport
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    let triggered = false;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !triggered) {
          triggered = true;
          void ensureDtddLookup({
            mediaKey: item.mediaKey,
            tmdbId: item.tmdbId,
            mediaType: item.mediaType,
            title: item.title,
            releaseYear: item.releaseYear,
            imdbId: item.imdbId,
          });
          obs.disconnect();
        }
      },
      { rootMargin: '40px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.mediaKey]);

  // Real multi-signal match score + explanation (uses collaborative override when provided)
  const scoredMatch = React.useMemo(() => {
    if (typeof matchScore === 'number') {
      return { matchPercent: matchScore, reason: matchReason || '' };
    }
    const res = scoreCandidate(item, tasteProfile, safety.status);
    return { matchPercent: res.matchPercent, reason: matchReason || res.reason };
  }, [item, tasteProfile, safety.status, matchScore, matchReason]);

  const posterUrl = tmdbImg(item.posterPath, 'w342');
  const runtimeLabel = item.mediaType === 'tv'
    ? item.numberOfSeasons
      ? `${item.numberOfSeasons}S`
      : 'TV'
    : formatRuntime(item.runtime);

  return (
    <div
      ref={cardRef}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`group relative flex flex-col ${
        fluid ? 'w-full' : 'shrink-0 w-[156px] sm:w-[172px] lg:w-[184px]'
      }`}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpenDetail(item)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenDetail(item);
          }
        }}
        className="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-[var(--surface-soft)] border border-[var(--hairline)] cursor-pointer transition-transform duration-200 ease-out group-hover:-translate-y-1 group-hover:shadow-lg focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
      >
        {posterUrl && !imgError ? (
          <img
            src={posterUrl}
            alt={item.title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <PosterFallback title={item.title} />
        )}

        {/* Top-left Safety Badge on EVERY poster */}
        <div className="absolute top-2 left-2 z-10 flex items-center gap-1">
          <SafetyBadge status={safety.status} compact onOverlay />
        </div>

        {/* Top-right pin or rank */}
        {(pinned || rankNumber !== undefined) && (
          <div className="absolute top-2 right-2 z-10">
            {rankNumber !== undefined ? (
              <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-md bg-[var(--accent)] text-[var(--accent-ink)] font-mono-num text-xs font-semibold shadow-sm">
                #{rankNumber}
              </span>
            ) : (
              <span
                className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-black/70 text-[#f9a8d4] backdrop-blur-sm"
                title="Pinned priority"
              >
                <Pin className="w-3.5 h-3.5" />
              </span>
            )}
          </div>
        )}

        {/* Hover preview overlay */}
        <div
          className={`hidden sm:flex flex-col justify-end absolute inset-0 p-3 bg-gradient-to-t from-[#160f15]/95 via-[#160f15]/70 to-transparent text-white transition-opacity duration-200 ${
            hovered ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-mono-num text-[#f9a8d4] mb-0.5">
            <span>{scoredMatch.matchPercent}% match</span>
            {runtimeLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span>{runtimeLabel}</span>
              </>
            )}
          </div>
          {scoredMatch.reason && (
            <div className="text-[10px] font-medium text-white/90 truncate mb-1">
              {scoredMatch.reason}
            </div>
          )}
          {item.overview && (
            <p className="text-[11px] leading-snug text-white/80 line-clamp-2 mb-2.5">
              {item.overview}
            </p>
          )}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPlay(item);
              }}
              aria-label={`Play ${item.title}`}
              className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md bg-[var(--accent)] text-[var(--accent-ink)] text-[11px] font-semibold hover:brightness-110 transition whitespace-nowrap"
            >
              <Play className="w-3 h-3 fill-current" />
              Play
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleWatchlist(item);
              }}
              aria-label={saved ? `Remove ${item.title} from list` : `Add ${item.title} to list`}
              className="p-1.5 rounded-md bg-white/15 hover:bg-white/25 text-white transition"
              title={saved ? 'In Watchlist' : 'Add to Watchlist'}
            >
              {saved ? <Check className="w-3.5 h-3.5 text-[#86efac]" /> : <Bookmark className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onLog(item);
              }}
              aria-label={`Log ${item.title}`}
              className="p-1.5 rounded-md bg-white/15 hover:bg-white/25 text-white transition"
              title="Log in Diary"
            >
              <NotebookPen className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Continue Watching progress strip */}
        {typeof progressFraction === 'number' && progressFraction > 0 && (
          <div className="absolute bottom-0 inset-x-0 h-1 bg-black/50">
            <div
              className="h-full bg-[var(--accent)]"
              style={{ width: `${Math.min(100, Math.max(4, progressFraction * 100))}%` }}
            />
          </div>
        )}
      </div>

      {/* Unboxed clean metadata below poster (zero pill sandwiches) */}
      <div className="mt-2 px-0.5 min-w-0">
        <button
          type="button"
          onClick={() => onOpenDetail(item)}
          className="block w-full text-left text-sm font-medium text-[var(--ink)] truncate hover:text-[var(--accent)] transition-colors"
        >
          {item.title}
        </button>
        <div className="flex items-center gap-1.5 text-xs text-[var(--ink-muted)] mt-0.5 truncate font-mono-num">
          <span>{subtitle || item.releaseYear || 'TBA'}</span>
          <span aria-hidden="true">·</span>
          <span>{item.mediaType === 'tv' ? 'TV' : 'Film'}</span>
          {item.voteAverage > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>{item.voteAverage.toFixed(1)}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
