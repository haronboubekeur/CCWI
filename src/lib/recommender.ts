import {
  MediaSummary,
  MediaType,
  SafetyStatus,
  WorkspaceState,
} from '../types';
import { TMDB_GENRES } from './safety';

export type RecTuningMode = 'balanced' | 'safe' | 'gems' | 'comfort';

export interface SeedCandidate {
  mediaKey: string;
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  weight: number;
  source: 'favorite' | 'loved' | 'rated' | 'recent' | 'pinned';
  primaryGenreId?: number;
}

export interface NegativeSeed {
  mediaKey: string;
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  weight: number;
}

export interface TasteProfile {
  signalCount: number;
  diaryCount: number;
  favoriteCount: number;
  watchlistCount: number;
  avgRating: number;
  genreScores: Map<number, number>; // Shrunk affinity roughly in [-1, 1]
  genrePairScores: Map<string, number>; // "a:b" normalized pair affinity
  topGenres: Array<{ id: number; name: string; score: number }>;
  avoidedGenres: Array<{ id: number; name: string; score: number }>;
  decadeScores: Map<string, number>;
  topDecade: string | null;
  preferredRuntime: number | null; // Weighted avg film runtime (mins)
  tvAffinity: number; // [-1, 1]: negative = leans movie, positive = leans TV
  positiveSeeds: SeedCandidate[];
  negativeSeeds: NegativeSeed[];
  watchedKeys: Set<string>;
  watchlistKeys: Set<string>;
  favoriteKeys: Set<string>;
}

export interface CandidateSignals {
  recommendedBySeeds?: string[]; // Titles of positive seeds linking to this item
  dislikedBySeeds?: string[]; // Titles of negative seeds linking to this item
  fromSimilar?: boolean;
  fromWatchlist?: boolean;
}

export interface ScoredRecommendation {
  item: MediaSummary;
  matchPercent: number; // Calibrated 50..99
  rawScore: number;
  reason: string;
  reasons: string[];
  safetyStatus: SafetyStatus;
  seedHits: number;
}

const HALF_LIFE_DAYS = 180;
const DAY_MS = 86_400_000;
const BAYESIAN_PRIOR_MEAN = 6.7;
const BAYESIAN_MIN_VOTES = 250;
const COMFORT_GENRES = new Set([10751, 16, 35, 10749, 10402]); // Family, Animation, Comedy, Romance, Music

function recencyDecay(isoDate: string | undefined): number {
  if (!isoDate) return 0.6;
  const t = Date.parse(isoDate);
  if (Number.isNaN(t)) return 0.6;
  const ageDays = Math.max(0, (Date.now() - t) / DAY_MS);
  const decay = Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
  return Math.max(0.35, Math.min(1, decay));
}

function toDecade(yearStr?: string): string | null {
  if (!yearStr) return null;
  const y = Number(yearStr.slice(0, 4));
  if (!Number.isFinite(y) || y < 1900 || y > 2035) return null;
  return `${Math.floor(y / 10) * 10}s`;
}

function pairKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function bayesianQuality(voteAverage: number, voteCount: number): number {
  const v = Math.max(0, voteCount || 0);
  const r = voteAverage > 0 ? voteAverage : BAYESIAN_PRIOR_MEAN;
  return (v / (v + BAYESIAN_MIN_VOTES)) * r + (BAYESIAN_MIN_VOTES / (v + BAYESIAN_MIN_VOTES)) * BAYESIAN_PRIOR_MEAN;
}

/**
 * Builds a time-decayed, Bayesian-shrunk taste profile from all real user signals
 * (Diary logs, ratings, sentiments, rewatches, Four Favorites, Watchlist, and Continue Watching).
 */
export function buildTasteProfile(workspace: WorkspaceState): TasteProfile {
  const genreRaw = new Map<number, { sum: number; weight: number }>();
  const pairRaw = new Map<string, { sum: number; weight: number }>();
  const decadeRaw = new Map<string, { sum: number; weight: number }>();
  const watchedKeys = new Set<string>();
  const watchlistKeys = new Set<string>();
  const favoriteKeys = new Set<string>();

  let runtimeWeightedSum = 0;
  let runtimeWeightTotal = 0;
  let typeSum = 0;
  let typeWeight = 0;
  let ratingSum = 0;
  let ratingCount = 0;

  const addGenreSignal = (genreIds: number[], signal: number, weight: number) => {
    const unique = Array.from(new Set(genreIds.filter((id) => Number.isFinite(id))));
    for (const id of unique) {
      const cur = genreRaw.get(id) || { sum: 0, weight: 0 };
      cur.sum += signal * weight;
      cur.weight += weight;
      genreRaw.set(id, cur);
    }
    // Pairwise genre synergy captures combined vibe (e.g. Animation + Fantasy)
    for (let i = 0; i < unique.length; i++) {
      for (let j = i + 1; j < unique.length; j++) {
        const key = pairKey(unique[i], unique[j]);
        const cur = pairRaw.get(key) || { sum: 0, weight: 0 };
        cur.sum += signal * weight;
        cur.weight += weight;
        pairRaw.set(key, cur);
      }
    }
  };

  const addDecadeSignal = (year: string | undefined, signal: number, weight: number) => {
    const decade = toDecade(year);
    if (!decade) return;
    const cur = decadeRaw.get(decade) || { sum: 0, weight: 0 };
    cur.sum += signal * weight;
    cur.weight += weight;
    decadeRaw.set(decade, cur);
  };

  const diaryLogs = Object.values(workspace.diary);
  const seedMap = new Map<string, SeedCandidate>();
  const negSeedMap = new Map<string, NegativeSeed>();

  // 1) Diary entries: strongest explicit taste signal
  for (const log of diaryLogs) {
    if (log.completed || log.scope === 'movie' || log.scope === 'show' || log.sentiment === 'skip') {
      watchedKeys.add(log.mediaKey);
    }

    const decay = recencyDecay(log.watchDate);
    let signal = 0;
    if (log.starRating > 0) {
      signal += (log.starRating - 3.0) * 1.1; // [-2.75, +2.2]
      ratingSum += log.starRating;
      ratingCount += 1;
    }
    if (log.sentiment === 'loved') signal += 1.4;
    else if (log.sentiment === 'meh') signal -= 0.5;
    else if (log.sentiment === 'skip') signal -= 2.2;

    if (log.isRewatch) {
      signal = signal >= 0 ? signal * 1.45 + 0.6 : signal;
    }

    const weight = (log.isRewatch ? 1.35 : 1.0) * (log.completed ? 1.1 : 0.9) * decay;
    const genreIds = (log.genres || []).map((g) => g.id);
    if (genreIds.length > 0 && Math.abs(signal) > 0.05) {
      addGenreSignal(genreIds, signal, weight);
    }
    if (signal > 0.1) {
      addDecadeSignal(log.releaseYear, signal, weight);
      if (log.mediaType === 'movie' && log.runtime >= 45 && log.runtime <= 240) {
        runtimeWeightedSum += log.runtime * signal * weight;
        runtimeWeightTotal += signal * weight;
      }
    }
    if (Math.abs(signal) > 0.05) {
      typeSum += (log.mediaType === 'tv' ? 1 : -1) * signal * weight;
      typeWeight += Math.abs(signal) * weight;
    }

    // Seed eligibility
    if (log.starRating >= 4 || log.sentiment === 'loved' || log.isRewatch) {
      const seedWeight = (log.sentiment === 'loved' ? 2.4 : 0) + log.starRating * 0.8 + (log.isRewatch ? 1.2 : 0) + decay * 0.8;
      const existing = seedMap.get(log.mediaKey);
      if (!existing || seedWeight > existing.weight) {
        seedMap.set(log.mediaKey, {
          mediaKey: log.mediaKey,
          tmdbId: log.tmdbId,
          mediaType: log.mediaType,
          title: log.title,
          weight: seedWeight,
          source: log.sentiment === 'loved' ? 'loved' : log.starRating >= 4 ? 'rated' : 'recent',
          primaryGenreId: genreIds[0],
        });
      }
    } else if ((log.starRating > 0 && log.starRating <= 2) || log.sentiment === 'skip') {
      const negWeight = (log.sentiment === 'skip' ? 2.0 : 0) + (3 - Math.min(3, log.starRating)) * 0.7;
      const existing = negSeedMap.get(log.mediaKey);
      if (!existing || negWeight > existing.weight) {
        negSeedMap.set(log.mediaKey, {
          mediaKey: log.mediaKey,
          tmdbId: log.tmdbId,
          mediaType: log.mediaType,
          title: log.title,
          weight: negWeight,
        });
      }
    } else if (diaryLogs.length <= 3) {
      // Allow neutral recent log as fallback seed when history is very small
      if (!seedMap.has(log.mediaKey)) {
        seedMap.set(log.mediaKey, {
          mediaKey: log.mediaKey,
          tmdbId: log.tmdbId,
          mediaType: log.mediaType,
          title: log.title,
          weight: 1.2 + decay,
          source: 'recent',
          primaryGenreId: genreIds[0],
        });
      }
    }
  }

  // 2) Four Favorites: high-confidence anchor seeds
  const favorites = workspace.settings.fourFavorites || [];
  for (const fav of favorites) {
    favoriteKeys.add(fav.mediaKey);
    const existing = seedMap.get(fav.mediaKey);
    const favWeight = Math.max(existing?.weight || 0, 6.2);
    seedMap.set(fav.mediaKey, {
      mediaKey: fav.mediaKey,
      tmdbId: fav.tmdbId,
      mediaType: fav.mediaType,
      title: fav.title,
      weight: favWeight,
      source: 'favorite',
      primaryGenreId: existing?.primaryGenreId,
    });
    addDecadeSignal(fav.releaseYear, 2.0, 1.2);
  }

  // 3) Watchlist: implicit positive intent (weaker than ratings, stronger if pinned)
  const watchlistItems = Object.values(workspace.watchlist);
  for (const item of watchlistItems) {
    watchlistKeys.add(item.mediaKey);
    const w = item.priorityPinned ? 0.85 : 0.42;
    const genreIds = (item.genres || []).map((g) => g.id);
    if (genreIds.length > 0) {
      addGenreSignal(genreIds, 0.9, w);
    }
    addDecadeSignal(item.releaseYear, 0.6, w);
    if (item.mediaType === 'movie' && item.runtime >= 45 && item.runtime <= 240) {
      runtimeWeightedSum += item.runtime * w * 0.5;
      runtimeWeightTotal += w * 0.5;
    }
    typeSum += (item.mediaType === 'tv' ? 1 : -1) * w * 0.5;
    typeWeight += w * 0.5;

    if (item.priorityPinned && !watchedKeys.has(item.mediaKey) && !seedMap.has(item.mediaKey)) {
      seedMap.set(item.mediaKey, {
        mediaKey: item.mediaKey,
        tmdbId: item.tmdbId,
        mediaType: item.mediaType,
        title: item.title,
        weight: 2.1,
        source: 'pinned',
        primaryGenreId: genreIds[0],
      });
    }
  }

  // 4) Continue Watching progress: mild active viewing signal
  const progressItems = Object.values(workspace.progress);
  for (const p of progressItems) {
    if (p.durationSeconds > 0 && p.progressSeconds / p.durationSeconds >= 0.92 && p.mediaType === 'movie') {
      watchedKeys.add(p.mediaKey);
    }
    typeSum += (p.mediaType === 'tv' ? 1 : -1) * 0.35;
    typeWeight += 0.35;
  }

  // Shrink genre & pair scores so tiny samples don't overfit
  const genreScores = new Map<number, number>();
  for (const [id, { sum, weight }] of genreRaw.entries()) {
    const shrunk = sum / (weight + 2.2);
    genreScores.set(id, Math.max(-1, Math.min(1, shrunk / 1.8)));
  }

  const genrePairScores = new Map<string, number>();
  for (const [key, { sum, weight }] of pairRaw.entries()) {
    const shrunk = sum / (weight + 3.0);
    genrePairScores.set(key, Math.max(-1, Math.min(1, shrunk / 1.9)));
  }

  const decadeScores = new Map<string, number>();
  let topDecade: string | null = null;
  let topDecadeVal = 0;
  for (const [dec, { sum, weight }] of decadeRaw.entries()) {
    const shrunk = sum / (weight + 2.0);
    const norm = Math.max(-1, Math.min(1, shrunk / 1.8));
    decadeScores.set(dec, norm);
    if (norm > topDecadeVal) {
      topDecadeVal = norm;
      topDecade = dec;
    }
  }

  const rankedGenres = Array.from(genreScores.entries())
    .map(([id, score]) => ({ id, name: TMDB_GENRES[id] || `Genre ${id}`, score }))
    .sort((a, b) => b.score - a.score);

  const topGenres = rankedGenres.filter((g) => g.score > 0.1).slice(0, 4);
  const avoidedGenres = rankedGenres.filter((g) => g.score < -0.14).sort((a, b) => a.score - b.score).slice(0, 3);

  // Pick diverse positive seeds (prefer distinct primary genres & mix of media types)
  const sortedSeeds = Array.from(seedMap.values()).sort((a, b) => b.weight - a.weight);
  const diverseSeeds: SeedCandidate[] = [];
  const usedPrimary = new Set<number>();
  for (const s of sortedSeeds) {
    if (diverseSeeds.length >= 4) break;
    if (s.primaryGenreId !== undefined && usedPrimary.has(s.primaryGenreId) && sortedSeeds.length > 4) {
      continue;
    }
    diverseSeeds.push(s);
    if (s.primaryGenreId !== undefined) usedPrimary.add(s.primaryGenreId);
  }
  // Fill remaining slots if diversity pass left room
  if (diverseSeeds.length < 4) {
    const seen = new Set(diverseSeeds.map((s) => s.mediaKey));
    for (const s of sortedSeeds) {
      if (diverseSeeds.length >= 4) break;
      if (!seen.has(s.mediaKey)) {
        diverseSeeds.push(s);
        seen.add(s.mediaKey);
      }
    }
  }

  const negativeSeeds = Array.from(negSeedMap.values())
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 2);

  return {
    signalCount: diaryLogs.length + favorites.length + watchlistItems.length,
    diaryCount: diaryLogs.length,
    favoriteCount: favorites.length,
    watchlistCount: watchlistItems.length,
    avgRating: ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(2)) : 0,
    genreScores,
    genrePairScores,
    topGenres,
    avoidedGenres,
    decadeScores,
    topDecade: topDecadeVal > 0.12 ? topDecade : null,
    preferredRuntime: runtimeWeightTotal > 0.4 ? Math.round(runtimeWeightedSum / runtimeWeightTotal) : null,
    tvAffinity: typeWeight > 0.5 ? Math.max(-1, Math.min(1, typeSum / typeWeight)) : 0,
    positiveSeeds: diverseSeeds,
    negativeSeeds,
    watchedKeys,
    watchlistKeys,
    favoriteKeys,
  };
}

/**
 * Scores a single movie or TV candidate against the user's TasteProfile, DTDD safety state,
 * collaborative seed links, and tuning mode.
 */
export function scoreCandidate(
  item: MediaSummary,
  profile: TasteProfile,
  safetyStatus: SafetyStatus,
  signals: CandidateSignals = {},
  tuning: RecTuningMode = 'balanced'
): ScoredRecommendation {
  const reasons: string[] = [];

  // 1) Base Bayesian quality score (0..32 pts)
  const bq = bayesianQuality(item.voteAverage, item.voteCount);
  let score = ((bq - 5.2) / 3.6) * 28; // ~6.7 -> 11.7, 8.2 -> 23.3
  if (bq >= 7.8) reasons.push('Critically acclaimed');

  // 2) Genre affinity (-22..+26 pts)
  const genreIds = item.genreIds && item.genreIds.length > 0
    ? item.genreIds
    : (item.genres || []).map((g) => g.id);

  let genreTotal = 0;
  let bestGenreName = '';
  let bestGenreScore = 0;
  for (const gid of genreIds) {
    const gScore = profile.genreScores.get(gid) || 0;
    genreTotal += gScore;
    if (gScore > bestGenreScore) {
      bestGenreScore = gScore;
      bestGenreName = TMDB_GENRES[gid] || '';
    }
  }
  const avgGenreAffinity = genreIds.length > 0 ? genreTotal / Math.sqrt(genreIds.length) : 0;
  score += Math.max(-22, Math.min(26, avgGenreAffinity * 26));
  if (bestGenreScore >= 0.22 && bestGenreName) {
    reasons.push(`Matches your ${bestGenreName} taste`);
  }

  // 3) Genre pair synergy (-6..+10 pts)
  let bestPairBoost = 0;
  for (let i = 0; i < genreIds.length; i++) {
    for (let j = i + 1; j < genreIds.length; j++) {
      const pScore = profile.genrePairScores.get(pairKey(genreIds[i], genreIds[j])) || 0;
      if (Math.abs(pScore) > Math.abs(bestPairBoost)) bestPairBoost = pScore;
    }
  }
  score += bestPairBoost * 9;

  // 4) Collaborative multi-seed consensus (strongest real-world signal!)
  const seedHits = signals.recommendedBySeeds?.length || 0;
  if (seedHits >= 3) {
    score += 28;
    reasons.unshift(`Linked by ${seedHits} favorites`);
  } else if (seedHits === 2) {
    score += 19;
    reasons.unshift(`Matched by ${signals.recommendedBySeeds![0]} & ${signals.recommendedBySeeds![1]}`);
  } else if (seedHits === 1) {
    score += signals.fromSimilar ? 9 : 12;
    reasons.unshift(`Because you liked ${signals.recommendedBySeeds![0]}`);
  }

  // 5) Negative seed penalty (disliked / skipped titles)
  const dislikeHits = signals.dislikedBySeeds?.length || 0;
  if (dislikeHits > 0) {
    score -= 16 * dislikeHits;
  }

  // 6) Era / decade preference (-3..+7 pts)
  const dec = toDecade(item.releaseYear);
  if (dec) {
    const dScore = profile.decadeScores.get(dec) || 0;
    score += dScore * 7;
    if (dScore >= 0.25 && profile.topDecade === dec && reasons.length < 2) {
      reasons.push(`${dec} favorite era`);
    }
  }

  // 7) Runtime sweet-spot alignment (-4..+6 pts)
  if (item.mediaType === 'movie' && item.runtime && profile.preferredRuntime) {
    const diff = Math.abs(item.runtime - profile.preferredRuntime);
    if (diff <= 15) {
      score += 5;
      if (reasons.length < 2) reasons.push(`${item.runtime}m sweet spot`);
    } else if (diff > 55) {
      score -= 3;
    }
  }

  // 8) Media type balance (-2..+5 pts)
  const typeDir = item.mediaType === 'tv' ? 1 : -1;
  score += typeDir * profile.tvAffinity * 4;

  // 9) Watchlist intent
  if (signals.fromWatchlist || profile.watchlistKeys.has(item.mediaKey)) {
    score += 4;
    if (!reasons.some((r) => r.includes('Watchlist'))) reasons.push('On your Watchlist');
  }

  // 10) DoesTheDogDie Safety Alignment
  if (safetyStatus === 'safe') {
    score += tuning === 'safe' ? 18 : 6;
    reasons.push('Verified safe');
  } else if (safetyStatus === 'warn') {
    score -= tuning === 'safe' ? 28 : 13;
  } else if (safetyStatus === 'blocked') {
    score -= 120;
  }

  // 11) Tuning Mode Modifiers
  if (tuning === 'gems') {
    const pop = item.popularity || 0;
    const vc = item.voteCount || 0;
    if (bq >= 7.2 && vc >= 60 && vc <= 2600) {
      score += 18;
      reasons.unshift('Under-the-radar gem');
    } else if (pop > 90 && vc > 5000) {
      score -= 10;
    }
  } else if (tuning === 'comfort') {
    const comfortHits = genreIds.filter((id) => COMFORT_GENRES.has(id)).length;
    if (comfortHits > 0) {
      score += comfortHits * 7;
      if (!reasons.some((r) => r.toLowerCase().includes('comfort'))) {
        reasons.unshift('Cozy comfort match');
      }
    }
    if (genreIds.includes(27)) score -= 18; // Push down Horror in comfort mode
    if (item.mediaType === 'movie' && item.runtime && item.runtime <= 110) score += 4;
  }

  // Calibrate to crisp Netflix-style 52..99% match score
  const baseline = profile.signalCount === 0 ? 54 : 52;
  const scaled = Math.round(baseline + (score + 10) * 0.78);
  const matchPercent = Math.max(50, Math.min(99, scaled));

  const fallbackReason =
    safetyStatus === 'safe'
      ? 'Verified safe pick'
      : bq >= 7.5
      ? 'High community acclaim'
      : bestGenreName
      ? `${bestGenreName} discovery`
      : 'Curated discovery pick';

  return {
    item,
    matchPercent,
    rawScore: score,
    reason: reasons[0] || fallbackReason,
    reasons: reasons.length > 0 ? reasons.slice(0, 3) : [fallbackReason],
    safetyStatus,
    seedHits,
  };
}

/**
 * MMR-style diversification reranker: keeps shelves crisp and varied instead of
 * stacking 8 clones of the same primary genre or decade back-to-back.
 */
export function diversifyRecommendations(
  scored: ScoredRecommendation[],
  limit = 16
): ScoredRecommendation[] {
  const pool = [...scored].sort((a, b) => b.rawScore - a.rawScore);
  const picked: ScoredRecommendation[] = [];
  const genreCounts = new Map<number, number>();
  const seenFranchisePrefix = new Map<string, number>();

  while (picked.length < limit && pool.length > 0) {
    let bestIdx = 0;
    let bestAdjusted = -Infinity;

    for (let i = 0; i < Math.min(pool.length, 40); i++) {
      const cand = pool[i];
      const primary = cand.item.genreIds?.[0] ?? -1;
      const gCount = genreCounts.get(primary) || 0;
      // Normalize first word/prefix to curb sequel clutter (e.g., "John Wick: ...")
      const titlePrefix = cand.item.title.toLowerCase().split(/[:\-–—]/)[0].trim().slice(0, 14);
      const pCount = seenFranchisePrefix.get(titlePrefix) || 0;

      const diversityPenalty = gCount * 4.5 + pCount * 14;
      const adjusted = cand.rawScore - diversityPenalty;
      if (adjusted > bestAdjusted) {
        bestAdjusted = adjusted;
        bestIdx = i;
      }
    }

    const [chosen] = pool.splice(bestIdx, 1);
    picked.push(chosen);
    const primary = chosen.item.genreIds?.[0] ?? -1;
    genreCounts.set(primary, (genreCounts.get(primary) || 0) + 1);
    const titlePrefix = chosen.item.title.toLowerCase().split(/[:\-–—]/)[0].trim().slice(0, 14);
    seenFranchisePrefix.set(titlePrefix, (seenFranchisePrefix.get(titlePrefix) || 0) + 1);
  }

  return picked;
}

/**
 * Generates clean TMDB Discover query parameters targeting the user's learned
 * taste profile for "Hidden Gems For You" or fallback discovery.
 */
export function buildHiddenGemQuery(profile: TasteProfile): {
  mediaType: MediaType;
  query: Record<string, string | number>;
} {
  const mediaType: MediaType = profile.tvAffinity > 0.35 ? 'tv' : 'movie';
  const topGenreIds = profile.topGenres.slice(0, 2).map((g) => g.id);
  const query: Record<string, string | number> = {
    sort_by: 'vote_average.desc',
    'vote_average.gte': 7.4,
    'vote_count.gte': mediaType === 'tv' ? 60 : 90,
    'vote_count.lte': 2600,
  };
  if (topGenreIds.length > 0) {
    query.with_genres = topGenreIds.join('|');
  }
  if (profile.avoidedGenres.length > 0) {
    query.without_genres = profile.avoidedGenres.map((g) => g.id).join(',');
  }
  return { mediaType, query };
}
