import React, { useEffect, useState } from 'react';
import { Heart, Meh, RotateCcw, ThumbsDown, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { TMDB_GENRES } from '../lib/safety';
import { DiaryLog, DiaryScope, MediaDetail, MediaSummary, SentimentType } from '../types';
import { StarRatingPicker } from './ui/Primitives';

interface LogModalProps {
  open: boolean;
  item: MediaSummary | MediaDetail | null;
  existingLog?: DiaryLog | null;
  onClose: () => void;
}

export const LogModal: React.FC<LogModalProps> = ({ open, item, existingLog, onClose }) => {
  const { addDiaryLog } = useApp();
  const [watchDate, setWatchDate] = useState(new Date().toISOString().slice(0, 10));
  const [isRewatch, setIsRewatch] = useState(false);
  const [starRating, setStarRating] = useState(0);
  const [sentiment, setSentiment] = useState<SentimentType>('');
  const [tagsText, setTagsText] = useState('');
  const [review, setReview] = useState('');
  const [hasSpoilers, setHasSpoilers] = useState(false);
  const [scope, setScope] = useState<DiaryScope>('movie');
  const [seasonNumber, setSeasonNumber] = useState(1);
  const [completed, setCompleted] = useState(true);

  useEffect(() => {
    if (!open || !item) return;
    if (existingLog) {
      setWatchDate(existingLog.watchDate);
      setIsRewatch(existingLog.isRewatch);
      setStarRating(existingLog.starRating);
      setSentiment(existingLog.sentiment);
      setTagsText(existingLog.tags.join(', '));
      setReview(existingLog.review);
      setHasSpoilers(existingLog.hasSpoilers);
      setScope(existingLog.scope);
      setSeasonNumber(existingLog.seasonNumber || 1);
      setCompleted(existingLog.completed);
    } else {
      setWatchDate(new Date().toISOString().slice(0, 10));
      setIsRewatch(false);
      setStarRating(0);
      setSentiment('');
      setTagsText('');
      setReview('');
      setHasSpoilers(false);
      setScope(item.mediaType === 'tv' ? 'season' : 'movie');
      setSeasonNumber(1);
      setCompleted(item.mediaType === 'movie');
    }
  }, [open, item, existingLog]);

  if (!open || !item) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const genres =
      item.genres && item.genres.length > 0
        ? item.genres
        : (item.genreIds || []).map((id) => ({ id, name: TMDB_GENRES[id] || 'Other' }));
    const tags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 10);

    addDiaryLog({
      logId: existingLog?.logId,
      mediaKey: item.mediaKey,
      tmdbId: item.tmdbId,
      mediaType: item.mediaType,
      title: item.title,
      posterPath: item.posterPath || '',
      releaseYear: item.releaseYear || '',
      runtime: item.runtime || (item.mediaType === 'tv' ? 45 : 105),
      genres,
      watchDate,
      isRewatch,
      starRating,
      sentiment,
      tags,
      review: review.trim(),
      hasSpoilers,
      scope: item.mediaType === 'movie' ? 'movie' : scope,
      seasonNumber: item.mediaType === 'tv' && scope === 'season' ? seasonNumber : 0,
      completed: item.mediaType === 'tv' ? scope === 'show' && completed : completed,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--scrim)] backdrop-blur-sm"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[var(--surface)] border border-[var(--hairline)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-fade-in-up"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--hairline)]">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[var(--ink)] truncate">
              {existingLog ? 'Edit Diary Log' : 'Log to Diary'}
            </h2>
            <p className="text-xs text-[var(--ink-muted)] truncate">
              {item.title} {item.releaseYear ? `· ${item.releaseYear}` : ''}
            </p>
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

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-[var(--ink-muted)] block mb-1.5">Watch date</span>
              <input
                type="date"
                value={watchDate}
                onChange={(e) => setWatchDate(e.target.value)}
                required
                className="w-full rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-3 py-2 text-sm text-[var(--ink)] font-mono-num"
              />
            </label>

            <div className="flex items-end pb-1">
              <button
                type="button"
                onClick={() => setIsRewatch((v) => !v)}
                className={`w-full inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                  isRewatch
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                    : 'bg-[var(--surface-soft)] border-[var(--hairline)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                <RotateCcw className="w-4 h-4" />
                {isRewatch ? 'Marked as Rewatch' : 'Rewatch?'}
              </button>
            </div>
          </div>

          {item.mediaType === 'tv' && (
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-[var(--ink-muted)] block mb-1.5">Log scope</span>
                <select
                  value={scope}
                  onChange={(e) => setScope(e.target.value as DiaryScope)}
                  className="w-full rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-3 py-2 text-sm text-[var(--ink)]"
                >
                  <option value="season">Single season</option>
                  <option value="show">Whole show</option>
                </select>
              </label>
              {scope === 'season' && (
                <label className="block">
                  <span className="text-xs font-medium text-[var(--ink-muted)] block mb-1.5">Season #</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={seasonNumber}
                    onChange={(e) => setSeasonNumber(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-3 py-2 text-sm text-[var(--ink)] font-mono-num"
                  />
                </label>
              )}
            </div>
          )}

          <div>
            <span className="text-xs font-medium text-[var(--ink-muted)] block mb-2">Star rating</span>
            <StarRatingPicker value={starRating} onChange={setStarRating} />
          </div>

          <div>
            <span className="text-xs font-medium text-[var(--ink-muted)] block mb-2">Quick sentiment (optional)</span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'loved', label: 'Loved', icon: <Heart className="w-4 h-4" /> },
                  { id: 'meh', label: 'Meh', icon: <Meh className="w-4 h-4" /> },
                  { id: 'skip', label: 'Skip', icon: <ThumbsDown className="w-4 h-4" /> },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSentiment(sentiment === opt.id ? '' : opt.id)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                    sentiment === opt.id
                      ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-ink)]'
                      : 'bg-[var(--surface-soft)] border-[var(--hairline)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {opt.icon}
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="text-xs font-medium text-[var(--ink-muted)] block mb-1.5">
              Tags (comma-separated)
            </span>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="cozy, date night, rainy Sunday"
              className="w-full rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-3 py-2 text-sm text-[var(--ink)]"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-[var(--ink-muted)] block mb-1.5">
              Review (optional)
            </span>
            <textarea
              rows={4}
              value={review}
              onChange={(e) => setReview(e.target.value)}
              placeholder="Write your thoughts, favorite moments, or notes for later..."
              className="w-full rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-3 py-2 text-sm text-[var(--ink)] resize-none"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-sm text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={hasSpoilers}
                onChange={(e) => setHasSpoilers(e.target.checked)}
                className="accent-[var(--accent)] w-4 h-4 rounded"
              />
              Contains spoilers (blur in diary)
            </label>

            {(item.mediaType === 'movie' || scope === 'show') && (
              <label className="inline-flex items-center gap-2 text-sm text-[var(--ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={completed}
                  onChange={(e) => setCompleted(e.target.checked)}
                  className="accent-[var(--accent)] w-4 h-4 rounded"
                />
                Mark completed
              </label>
            )}
          </div>
          <p className="text-xs text-[var(--ink-subtle)]">
            Logging never automatically removes a title from your Watchlist. If you mark a movie or whole TV show completed, we'll ask first.
          </p>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-[var(--hairline)] bg-[var(--surface-soft)]/50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-soft)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-5 py-2 text-sm font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors"
          >
            {existingLog ? 'Update Log' : 'Save Log'}
          </button>
        </div>
      </form>
    </div>
  );
};
