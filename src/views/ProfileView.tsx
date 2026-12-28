import React, { useMemo, useState } from 'react';
import { LogIn, LogOut, Plus, Settings, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { tmdbImg } from '../lib/safety';
import { FavoriteSlot, MediaSummary } from '../types';
import { PosterFallback } from '../components/ui/Primitives';

const PROFILE_EMBLEM = '/src/assets/images/profile_emblem_bow_1798253012932.jpg';

interface ProfileViewProps {
  onOpenDetail: (item: MediaSummary) => void;
  onOpenSettings: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({ onOpenDetail, onOpenSettings }) => {
  const { user, signIn, signOut, workspace, setFourFavorites, activeProfile, setProfilePickerOpen } = useApp();
  const [pickingSlot, setPickingSlot] = useState<number | null>(null);

  const logs = Object.values(workspace.diary);
  const watchlistCount = Object.keys(workspace.watchlist).length;

  const stats = useMemo(() => {
    const uniqueTitles = new Set(logs.map((l) => l.mediaKey)).size;
    const totalMinutes = logs.reduce((sum, l) => sum + (l.runtime || (l.mediaType === 'tv' ? 45 : 100)), 0);
    const totalHours = Math.round(totalMinutes / 60);
    const rated = logs.filter((l) => l.starRating > 0);
    const avgRating = rated.length > 0 ? rated.reduce((s, l) => s + l.starRating, 0) / rated.length : 0;

    const genreCounts = new Map<string, number>();
    logs.forEach((l) => {
      l.genres?.forEach((g) => {
        if (g.name) genreCounts.set(g.name, (genreCounts.get(g.name) || 0) + 1);
      });
    });
    const topGenres = Array.from(genreCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    // 0.5 to 5.0 star rating histogram
    const ratingBins = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((score) => ({
      score,
      count: logs.filter((l) => l.starRating === score).length,
    }));

    // Monthly activity (last 6 months with entries)
    const monthMap = new Map<string, number>();
    logs.forEach((l) => {
      const m = l.watchDate.slice(0, 7);
      if (m) monthMap.set(m, (monthMap.get(m) || 0) + 1);
    });
    const monthlyActivity = Array.from(monthMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-6)
      .map(([key, count]) => {
        const dt = new Date(`${key}-01T12:00:00`);
        return {
          key,
          label: Number.isNaN(dt.getTime()) ? key : dt.toLocaleDateString(undefined, { month: 'short' }),
          count,
        };
      });

    const sentimentCounts = {
      loved: logs.filter((l) => l.sentiment === 'loved').length,
      meh: logs.filter((l) => l.sentiment === 'meh').length,
      skip: logs.filter((l) => l.sentiment === 'skip').length,
      rewatches: logs.filter((l) => l.isRewatch).length,
    };

    return {
      uniqueTitles,
      totalHours,
      avgRating,
      ratedCount: rated.length,
      topGenres,
      ratingBins,
      monthlyActivity,
      sentimentCounts,
    };
  }, [logs]);

  const candidateFavorites = useMemo(() => {
    const map = new Map<string, FavoriteSlot>();
    Object.values(workspace.watchlist).forEach((w) => {
      map.set(w.mediaKey, {
        mediaKey: w.mediaKey,
        tmdbId: w.tmdbId,
        mediaType: w.mediaType,
        title: w.title,
        posterPath: w.posterPath,
        releaseYear: w.releaseYear,
      });
    });
    logs.forEach((l) => {
      if (!map.has(l.mediaKey)) {
        map.set(l.mediaKey, {
          mediaKey: l.mediaKey,
          tmdbId: l.tmdbId,
          mediaType: l.mediaType,
          title: l.title,
          posterPath: l.posterPath,
          releaseYear: l.releaseYear,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.title.localeCompare(b.title));
  }, [workspace.watchlist, logs]);

  const favorites = workspace.settings.fourFavorites || [];
  const maxGenreCount = stats.topGenres[0]?.[1] || 1;

  const chooseFavorite = (slotIndex: number, fav: FavoriteSlot) => {
    const next = [...favorites];
    const existingIdx = next.findIndex((f) => f.mediaKey === fav.mediaKey);
    if (existingIdx !== -1) {
      setPickingSlot(null);
      return;
    }
    if (slotIndex < next.length) {
      next[slotIndex] = fav;
    } else {
      next.push(fav);
    }
    setFourFavorites(next.slice(0, 4));
    setPickingSlot(null);
  };

  const removeFavorite = (slotIndex: number) => {
    setFourFavorites(favorites.filter((_, i) => i !== slotIndex));
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10 pb-20">
      {/* Active Profile Header */}
      <section className="flex flex-wrap items-center justify-between gap-6 border-b border-[var(--hairline)] pb-6">
        <div className="flex items-center gap-4">
          <div
            className="w-20 h-20 rounded-2xl overflow-hidden border-2 flex items-center justify-center text-4xl shrink-0"
            style={{ backgroundColor: `${activeProfile.accentColor}20`, borderColor: activeProfile.accentColor }}
          >
            {activeProfile.avatarEmoji || (
              <img
                src={PROFILE_EMBLEM}
                alt="Profile emblem"
                className="w-full h-full object-cover"
              />
            )}
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[var(--ink)] tracking-tight">
              {activeProfile.name}
            </h1>
            <p className="text-sm text-[var(--ink-muted)] mt-0.5">
              {activeProfile.tagline ? `${activeProfile.tagline} · ` : ''}
              {user ? `Cloud synced (${user.email})` : 'Local mode'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setProfilePickerOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold hover:brightness-95"
          >
            Switch Profile
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--hairline)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-soft)]"
          >
            <Settings className="w-4 h-4" />
            Settings
          </button>
          {user ? (
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--surface-soft)] text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void signIn()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold"
            >
              <LogIn className="w-4 h-4" />
              Sign in with Google
            </button>
          )}
        </div>
      </section>

      {/* Stats Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'Titles Watched', value: stats.uniqueTitles, sub: `${logs.length} total logs` },
          { label: 'Hours Logged', value: stats.totalHours, sub: 'Estimated runtime' },
          { label: 'Average Rating', value: stats.avgRating > 0 ? stats.avgRating.toFixed(2) : '—', sub: `${stats.ratedCount} rated` },
          { label: 'Watchlist Saved', value: watchlistCount, sub: `${Object.keys(workspace.lists).length} custom lists` },
        ].map((stat) => (
          <div
            key={stat.label}
            className="p-4 rounded-2xl border border-[var(--hairline)] bg-[var(--surface)]"
          >
            <div className="text-xs text-[var(--ink-muted)]">{stat.label}</div>
            <div className="text-3xl font-bold font-mono-num text-[var(--ink)] mt-1">{stat.value}</div>
            <div className="text-xs text-[var(--ink-subtle)] mt-0.5">{stat.sub}</div>
          </div>
        ))}
      </section>

      {/* Four Favorites */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-xl font-semibold text-[var(--ink)]">Four Favorites</h2>
          <span className="text-xs text-[var(--ink-muted)]">Click any slot to curate</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((slotIdx) => {
            const fav = favorites[slotIdx];
            if (!fav) {
              return (
                <button
                  key={slotIdx}
                  type="button"
                  onClick={() => setPickingSlot(slotIdx)}
                  className="aspect-[2/3] rounded-xl border border-dashed border-[var(--hairline-strong)] bg-[var(--surface-soft)]/60 flex flex-col items-center justify-center gap-2 text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
                >
                  <Plus className="w-6 h-6" />
                  <span className="text-xs font-medium">Add Favorite #{slotIdx + 1}</span>
                </button>
              );
            }
            const poster = tmdbImg(fav.posterPath, 'w342');
            return (
              <div key={slotIdx} className="group relative">
                <button
                  type="button"
                  onClick={() =>
                    onOpenDetail({
                      mediaKey: fav.mediaKey,
                      tmdbId: fav.tmdbId,
                      mediaType: fav.mediaType,
                      title: fav.title,
                      overview: '',
                      posterPath: fav.posterPath,
                      backdropPath: '',
                      releaseDate: fav.releaseYear,
                      releaseYear: fav.releaseYear,
                      voteAverage: 0,
                      voteCount: 0,
                      genreIds: [],
                    })
                  }
                  className="w-full aspect-[2/3] rounded-xl overflow-hidden border border-[var(--hairline)] bg-[var(--surface-soft)]"
                >
                  {poster ? (
                    <img src={poster} alt={fav.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    <PosterFallback title={fav.title} />
                  )}
                </button>
                <div className="flex items-center justify-between gap-1 mt-1.5 px-0.5">
                  <span className="text-xs font-medium text-[var(--ink)] truncate">{fav.title}</span>
                  <button
                    type="button"
                    onClick={() => removeFavorite(slotIdx)}
                    className="text-[var(--ink-subtle)] hover:text-[var(--block)] shrink-0"
                    title="Remove favorite"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Top Genres */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-[var(--ink)]">Top Genres</h2>
        {stats.topGenres.length === 0 ? (
          <p className="text-sm text-[var(--ink-muted)]">Log a few watches to see your genre breakdown.</p>
        ) : (
          <div className="space-y-3 p-5 rounded-2xl border border-[var(--hairline)] bg-[var(--surface)]">
            {stats.topGenres.map(([genre, count]) => (
              <div key={genre} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[var(--ink)]">{genre}</span>
                  <span className="font-mono-num text-[var(--ink-muted)]">{count}</span>
                </div>
                <div className="h-2 rounded-full bg-[var(--surface-soft)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--accent)]"
                    style={{ width: `${Math.max(6, (count / maxGenreCount) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Rating Distribution & Monthly Watch Activity */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-5 rounded-2xl border border-[var(--hairline)] bg-[var(--surface)] space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold text-[var(--ink)]">Rating Distribution</h2>
            <span className="text-xs font-mono-num text-[var(--ink-muted)]">{stats.ratedCount} rated</span>
          </div>
          {stats.ratedCount === 0 ? (
            <p className="text-sm text-[var(--ink-muted)] py-6 text-center">Rate a title to build your histogram.</p>
          ) : (
            <div className="h-32 flex items-end gap-1.5 pt-4">
              {stats.ratingBins.map((bin) => {
                const maxBin = Math.max(1, ...stats.ratingBins.map((b) => b.count));
                const pct = bin.count > 0 ? Math.max(12, Math.round((bin.count / maxBin) * 100)) : 4;
                return (
                  <div key={bin.score} className="flex-1 flex flex-col items-center gap-1 h-full justify-end" title={`${bin.score} stars: ${bin.count}`}>
                    <div
                      className={`w-full rounded-t transition-all ${bin.count > 0 ? 'bg-[var(--accent)]' : 'bg-[var(--surface-soft)]'}`}
                      style={{ height: `${pct}%` }}
                    />
                    <span className="text-[10px] font-mono-num text-[var(--ink-subtle)]">{bin.score}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="p-5 rounded-2xl border border-[var(--hairline)] bg-[var(--surface)] space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold text-[var(--ink)]">Monthly Activity</h2>
            <span className="text-xs font-mono-num text-[var(--ink-muted)]">{stats.sentimentCounts.rewatches} rewatches</span>
          </div>
          {stats.monthlyActivity.length === 0 ? (
            <p className="text-sm text-[var(--ink-muted)] py-6 text-center">Your monthly watch streak will show here.</p>
          ) : (
            <div className="h-32 flex items-end gap-3 pt-4">
              {stats.monthlyActivity.map((m) => {
                const maxM = Math.max(1, ...stats.monthlyActivity.map((x) => x.count));
                const pct = Math.max(14, Math.round((m.count / maxM) * 100));
                return (
                  <div key={m.key} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                    <span className="text-[10px] font-mono-num text-[var(--ink-muted)]">{m.count}</span>
                    <div className="w-full max-w-[36px] rounded-t bg-[var(--accent)]/85" style={{ height: `${pct}%` }} />
                    <span className="text-[11px] text-[var(--ink-subtle)]">{m.label}</span>
                  </div>
                );
              })}
            </div>
          )}
          <div className="flex items-center justify-between text-xs text-[var(--ink-muted)] pt-2 border-t border-[var(--hairline)] font-mono-num">
            <span>Loved: {stats.sentimentCounts.loved}</span>
            <span>Meh: {stats.sentimentCounts.meh}</span>
            <span>Skip: {stats.sentimentCounts.skip}</span>
          </div>
        </div>
      </section>

      {/* Favorite Picker Modal */}
      {pickingSlot !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--scrim)] backdrop-blur-sm"
          onClick={() => setPickingSlot(null)}
        >
          <div
            className="w-full max-w-md bg-[var(--surface)] border border-[var(--hairline)] rounded-2xl shadow-2xl p-5 space-y-4 max-h-[75vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[var(--ink)]">
                Pick Favorite #{pickingSlot + 1}
              </h3>
              <button
                type="button"
                onClick={() => setPickingSlot(null)}
                className="p-1 rounded text-[var(--ink-muted)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-1.5">
              {candidateFavorites.length === 0 ? (
                <p className="text-sm text-[var(--ink-muted)] py-6 text-center">
                  Add titles to your Watchlist or Diary first to feature them here.
                </p>
              ) : (
                candidateFavorites.map((fav) => (
                  <button
                    key={fav.mediaKey}
                    type="button"
                    onClick={() => chooseFavorite(pickingSlot, fav)}
                    className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-[var(--surface-soft)] text-left"
                  >
                    <div className="w-9 h-14 rounded overflow-hidden border border-[var(--hairline)] shrink-0">
                      {fav.posterPath ? (
                        <img src={tmdbImg(fav.posterPath, 'w185')} alt={fav.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                      ) : (
                        <PosterFallback title={fav.title} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[var(--ink)] truncate">{fav.title}</div>
                      <div className="text-xs font-mono-num text-[var(--ink-muted)]">{fav.releaseYear}</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
