import React, { useMemo, useState } from 'react';
import { Calendar, Eye, Heart, Meh, Pencil, RotateCcw, ThumbsDown, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { tmdbImg } from '../lib/safety';
import { DiaryLog, MediaSummary } from '../types';
import { PosterFallback, StarRatingDisplay } from '../components/ui/Primitives';

interface DiaryViewProps {
  onEditLog: (log: DiaryLog) => void;
  onOpenDetail: (item: MediaSummary) => void;
  onOpenSearch: () => void;
}

export const DiaryView: React.FC<DiaryViewProps> = ({ onEditLog, onOpenDetail, onOpenSearch }) => {
  const { workspace, deleteDiaryLog } = useApp();
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<string>>(new Set());

  const logs = useMemo(
    () => Object.values(workspace.diary).sort((a, b) => b.watchDate.localeCompare(a.watchDate)),
    [workspace.diary]
  );

  const groupedByMonth = useMemo(() => {
    const groups = new Map<string, { label: string; entries: DiaryLog[] }>();
    for (const log of logs) {
      const monthKey = log.watchDate.slice(0, 7) || 'unknown';
      if (!groups.has(monthKey)) {
        const dt = new Date(`${monthKey}-01T12:00:00`);
        const label = Number.isNaN(dt.getTime())
          ? monthKey
          : dt.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
        groups.set(monthKey, { label, entries: [] });
      }
      groups.get(monthKey)!.entries.push(log);
    }
    return Array.from(groups.entries());
  }, [logs]);

  const toggleReveal = (logId: string) => {
    setRevealedSpoilers((prev) => {
      const next = new Set(prev);
      if (next.has(logId)) next.delete(logId);
      else next.add(logId);
      return next;
    });
  };

  const renderSentiment = (s: DiaryLog['sentiment']) => {
    if (s === 'loved') return <span className="inline-flex items-center gap-1 text-[var(--accent)]"><Heart className="w-3.5 h-3.5 fill-current" />Loved</span>;
    if (s === 'meh') return <span className="inline-flex items-center gap-1 text-[var(--warn)]"><Meh className="w-3.5 h-3.5" />Meh</span>;
    if (s === 'skip') return <span className="inline-flex items-center gap-1 text-[var(--block)]"><ThumbsDown className="w-3.5 h-3.5" />Skip</span>;
    return null;
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 pb-20">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--hairline)] pb-4">
        <div>
          <h1 className="text-3xl font-bold text-[var(--ink)] tracking-tight">Diary</h1>
          <p className="text-sm text-[var(--ink-muted)] mt-0.5 font-mono-num">
            {logs.length} watch {logs.length === 1 ? 'entry' : 'entries'} grouped by month
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenSearch}
          className="px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold hover:bg-[var(--accent-hover)] transition-colors"
        >
          + Log a Title
        </button>
      </div>

      {logs.length === 0 ? (
        <div className="py-20 text-center space-y-3 border border-dashed border-[var(--hairline-strong)] rounded-2xl">
          <Calendar className="w-8 h-8 mx-auto text-[var(--accent)] opacity-70" />
          <h3 className="text-lg font-semibold text-[var(--ink)]">No diary logs yet</h3>
          <p className="text-sm text-[var(--ink-muted)] max-w-sm mx-auto">
            Click <strong>Log</strong> on any movie or TV show to record dates, star ratings, tags, and reviews.
          </p>
        </div>
      ) : (
        <div className="space-y-10">
          {groupedByMonth.map(([monthKey, group]) => (
            <section key={monthKey} className="space-y-3">
              <div className="flex items-baseline justify-between border-b border-[var(--hairline)] pb-2">
                <h2 className="text-xl font-semibold text-[var(--ink)]">{group.label}</h2>
                <span className="text-xs font-mono-num text-[var(--ink-muted)]">
                  {group.entries.length} {group.entries.length === 1 ? 'watch' : 'watches'}
                </span>
              </div>
              <div className="space-y-3">
                {group.entries.map((log) => {
                  const poster = tmdbImg(log.posterPath, 'w185');
                  const spoilerHidden = log.hasSpoilers && !revealedSpoilers.has(log.logId);
                  const dayNum = log.watchDate.slice(8, 10) || '--';
                  const summary: MediaSummary = {
                    mediaKey: log.mediaKey,
                    tmdbId: log.tmdbId,
                    mediaType: log.mediaType,
                    title: log.title,
                    overview: '',
                    posterPath: log.posterPath,
                    backdropPath: '',
                    releaseDate: log.releaseYear,
                    releaseYear: log.releaseYear,
                    voteAverage: 0,
                    voteCount: 0,
                    genreIds: log.genres?.map((g) => g.id) || [],
                    genres: log.genres,
                    runtime: log.runtime,
                  };
                  return (
                    <article
                      key={log.logId}
                      className="flex gap-3 sm:gap-4 p-3.5 sm:p-4 rounded-2xl border border-[var(--hairline)] bg-[var(--surface)]"
                    >
                      <div className="w-10 shrink-0 text-center pt-1 font-mono-num">
                        <div className="text-lg font-bold text-[var(--ink)] leading-none">{dayNum}</div>
                        <div className="text-[11px] text-[var(--ink-subtle)] mt-1">
                          {log.isRewatch ? <RotateCcw className="w-3.5 h-3.5 mx-auto text-[var(--accent)]" aria-label="Rewatch" /> : null}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenDetail(summary)}
                        className="w-12 sm:w-14 aspect-[2/3] rounded-lg overflow-hidden border border-[var(--hairline)] shrink-0 bg-[var(--surface-soft)]"
                      >
                        {poster ? (
                          <img src={poster} alt={log.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                        ) : (
                          <PosterFallback title={log.title} />
                        )}
                      </button>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <div className="flex flex-wrap items-baseline gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => onOpenDetail(summary)}
                              className="text-base font-semibold text-[var(--ink)] hover:text-[var(--accent)] truncate"
                            >
                              {log.title}
                            </button>
                            <span className="text-xs font-mono-num text-[var(--ink-muted)]">
                              {log.releaseYear}
                              {log.mediaType === 'tv'
                                ? log.scope === 'season'
                                  ? ` · Season ${log.seasonNumber}`
                                  : ' · Whole series'
                                : ''}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onEditLog(log)}
                              className="p-1.5 rounded-lg text-[var(--ink-subtle)] hover:text-[var(--ink)] hover:bg-[var(--surface-soft)]"
                              title="Edit log"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteDiaryLog(log.logId)}
                              className="p-1.5 rounded-lg text-[var(--ink-subtle)] hover:text-[var(--block)] hover:bg-[var(--block-soft)]"
                              title="Delete log"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          {log.starRating > 0 && <StarRatingDisplay value={log.starRating} />}
                          {renderSentiment(log.sentiment)}
                          {log.completed && (
                            <span className="text-[var(--safe)] font-medium">Completed</span>
                          )}
                          {log.tags.length > 0 && (
                            <span className="text-[var(--ink-muted)]">
                              {log.tags.join(' · ')}
                            </span>
                          )}
                        </div>

                        {log.review && (
                          <div className="pt-1">
                            {spoilerHidden ? (
                              <button
                                type="button"
                                onClick={() => toggleReveal(log.logId)}
                                className="inline-flex items-center gap-1.5 text-xs text-[var(--accent)] px-3 py-1.5 rounded-lg bg-[var(--accent-soft)] hover:brightness-95"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Spoiler warning — click to reveal review
                              </button>
                            ) : (
                              <p className="text-sm text-[var(--ink)] leading-relaxed whitespace-pre-wrap">
                                {log.review}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
