import React, { useEffect, useRef, useState } from 'react';
import { Bookmark, Check, Loader2, Play, Search, User, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { searchMultiGrouped } from '../lib/api';
import { tmdbImg } from '../lib/safety';
import { MediaSummary, PersonResult } from '../types';
import { PosterFallback, SafetyBadge } from './ui/Primitives';

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
  onSelectTitle: (item: MediaSummary) => void;
  onPlayTitle: (item: MediaSummary) => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({ open, onClose, onSelectTitle, onPlayTitle }) => {
  const { health, isInWatchlist, toggleWatchlist, getSafety, ensureDtddLookup } = useApp();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [movies, setMovies] = useState<MediaSummary[]>([]);
  const [tv, setTv] = useState<MediaSummary[]>([]);
  const [people, setPeople] = useState<PersonResult[]>([]);
  const [correctedFrom, setCorrectedFrom] = useState<string | undefined>();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 60);
    } else {
      setQuery('');
      setMovies([]);
      setTv([]);
      setPeople([]);
      setError(null);
      setCorrectedFrom(undefined);
    }
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (open && e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) {
      requestIdRef.current += 1;
      setLoading(false);
      return;
    }
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      requestIdRef.current += 1;
      setMovies([]);
      setTv([]);
      setPeople([]);
      setError(null);
      setCorrectedFrom(undefined);
      setLoading(false);
      return;
    }
    const reqId = ++requestIdRef.current;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await searchMultiGrouped(trimmed);
        if (requestIdRef.current !== reqId) return;
        setMovies(res.movies);
        setTv(res.tv);
        setPeople(res.people);
        setCorrectedFrom(res.correctedFrom);
        // Kick off DTDD lookups only for top few visible matches
        [...res.movies.slice(0, 4), ...res.tv.slice(0, 4)].forEach((item) => {
          void ensureDtddLookup(item);
        });
      } catch (err) {
        if (requestIdRef.current !== reqId) return;
        setError(err instanceof Error ? err.message : 'Search failed.');
      } finally {
        if (requestIdRef.current === reqId) setLoading(false);
      }
    }, 280);
    return () => window.clearTimeout(timer);
  }, [query, open, ensureDtddLookup]);

  if (!open) return null;

  const hasResults = movies.length > 0 || tv.length > 0 || people.length > 0;

  const renderRow = (item: MediaSummary) => {
    const saved = isInWatchlist(item.mediaKey);
    const safety = getSafety(item.mediaKey);
    const poster = tmdbImg(item.posterPath, 'w185');
    return (
      <div
        key={item.mediaKey}
        className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-[var(--surface-soft)] transition-colors group"
      >
        <button
          type="button"
          onClick={() => {
            onSelectTitle(item);
            onClose();
          }}
          className="w-11 h-16 rounded-lg overflow-hidden shrink-0 border border-[var(--hairline)] bg-[var(--surface-soft)]"
        >
          {poster ? (
            <img src={poster} alt={item.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
          ) : (
            <PosterFallback title={item.title} />
          )}
        </button>
        <button
          type="button"
          onClick={() => {
            onSelectTitle(item);
            onClose();
          }}
          className="flex-1 min-w-0 text-left"
        >
          <div className="font-medium text-sm text-[var(--ink)] truncate group-hover:text-[var(--accent)] transition-colors">
            {item.title}
          </div>
          <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)] mt-0.5 font-mono-num">
            <span>{item.releaseYear || 'TBA'}</span>
            <span>·</span>
            <span>{item.mediaType === 'tv' ? 'TV Series' : 'Movie'}</span>
            {item.voteAverage > 0 && (
              <>
                <span>·</span>
                <span>{item.voteAverage.toFixed(1)}</span>
              </>
            )}
          </div>
          <div className="mt-1">
            <SafetyBadge status={safety.status} compact />
          </div>
        </button>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              onPlayTitle(item);
              onClose();
            }}
            className="p-2 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] transition-colors"
            title={`Play ${item.title}`}
          >
            <Play className="w-4 h-4 fill-current" />
          </button>
          <button
            type="button"
            onClick={() => toggleWatchlist(item)}
            className={`p-2 rounded-lg border transition-colors ${
              saved
                ? 'border-[var(--safe)]/40 bg-[var(--safe-soft)] text-[var(--safe)]'
                : 'border-[var(--hairline)] hover:bg-[var(--surface)] text-[var(--ink-muted)]'
            }`}
            title={saved ? 'Remove from Watchlist' : 'Add to Watchlist'}
          >
            {saved ? <Check className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-12 sm:pt-20 px-4 bg-[var(--scrim)] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-[var(--surface)] border border-[var(--hairline)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh] animate-fade-in-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--hairline)]">
          <Search className="w-5 h-5 text-[var(--accent)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search movies, TV shows, or cast & crew..."
            className="flex-1 bg-transparent text-base text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:outline-none"
          />
          {loading && <Loader2 className="w-4 h-4 text-[var(--accent)] animate-spin shrink-0" />}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-soft)] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {!health.tmdbConfigured && (
            <div className="p-4 rounded-xl bg-[var(--warn-soft)] text-[var(--warn)] text-sm">
              Add <span className="font-mono-num font-semibold">TMDB_API_KEY</span> in the AI Studio Secrets panel to enable live movie, TV, and cast search.
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-xl bg-[var(--block-soft)] text-[var(--block)] text-sm">
              {error}
            </div>
          )}

          {correctedFrom && (
            <p className="text-xs text-[var(--ink-muted)]">
              Showing closest typo-tolerant matches for <span className="font-medium text-[var(--ink)]">"{correctedFrom}"</span>
            </p>
          )}

          {query.trim().length < 2 && !error && (
            <div className="py-12 text-center text-sm text-[var(--ink-muted)]">
              Start typing a movie, TV show, actor, or director name to search live.
            </div>
          )}

          {query.trim().length >= 2 && !loading && !hasResults && !error && (
            <div className="py-12 text-center text-sm text-[var(--ink-muted)]">
              No matches found for "{query}". Try a shorter keyword or alternate spelling.
            </div>
          )}

          {movies.length > 0 && (
            <section>
              <h3 className="text-xs font-semibold text-[var(--ink-muted)] px-2.5 mb-2">
                Movies ({movies.length})
              </h3>
              <div className="space-y-1">{movies.slice(0, 8).map(renderRow)}</div>
            </section>
          )}

          {tv.length > 0 && (
            <section>
              <h3 className="text-xs font-semibold text-[var(--ink-muted)] px-2.5 mb-2">
                TV Shows ({tv.length})
              </h3>
              <div className="space-y-1">{tv.slice(0, 8).map(renderRow)}</div>
            </section>
          )}

          {people.length > 0 && (
            <section>
              <h3 className="text-xs font-semibold text-[var(--ink-muted)] px-2.5 mb-2">
                Cast & Crew ({people.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {people.slice(0, 6).map((person) => {
                  const avatar = tmdbImg(person.profilePath, 'w185');
                  return (
                    <div
                      key={person.id}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-[var(--surface-soft)]/70"
                    >
                      <div className="w-10 h-10 rounded-full overflow-hidden bg-[var(--hairline)] flex items-center justify-center shrink-0">
                        {avatar ? (
                          <img src={avatar} alt={person.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                        ) : (
                          <User className="w-4 h-4 text-[var(--ink-muted)]" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[var(--ink)] truncate">{person.name}</div>
                        <div className="text-xs text-[var(--ink-muted)] truncate">
                          {person.department}
                          {person.knownFor.length > 0 ? ` · ${person.knownFor.slice(0, 2).join(', ')}` : ''}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
