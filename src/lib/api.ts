import {
  DtddCatalogTopic,
  DtddLookupResult,
  EpisodeItem,
  HealthStatus,
  MediaDetail,
  MediaSummary,
  MediaType,
  PersonResult,
  VideoItem,
} from '../types';
import { fuzzyScore, generateTypoVariants } from './fuzzy';
import { makeMediaKey } from './safety';

interface RawTmdbItem {
  id: number;
  media_type?: string;
  title?: string;
  name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  vote_count?: number;
  genre_ids?: number[];
  genres?: Array<{ id: number; name: string }>;
  runtime?: number;
  episode_run_time?: number[];
  number_of_seasons?: number;
  number_of_episodes?: number;
  popularity?: number;
  known_for_department?: string;
  profile_path?: string | null;
  known_for?: Array<{ title?: string; name?: string }>;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function normalizeTmdbItem(raw: RawTmdbItem, fallbackType: MediaType): MediaSummary {
  const mediaType: MediaType =
    raw.media_type === 'tv' ? 'tv' : raw.media_type === 'movie' ? 'movie' : fallbackType;
  const title = raw.title || raw.name || 'Untitled';
  const releaseDate = raw.release_date || raw.first_air_date || '';
  const releaseYear = releaseDate ? releaseDate.slice(0, 4) : '';
  const runtime = raw.runtime ?? (raw.episode_run_time && raw.episode_run_time[0]) ?? undefined;
  return {
    mediaKey: makeMediaKey(mediaType, raw.id),
    tmdbId: raw.id,
    mediaType,
    title,
    overview: raw.overview || '',
    posterPath: raw.poster_path || '',
    backdropPath: raw.backdrop_path || '',
    releaseDate,
    releaseYear,
    voteAverage: Number(raw.vote_average || 0),
    voteCount: Number(raw.vote_count || 0),
    genreIds: raw.genre_ids || (raw.genres ? raw.genres.map((g) => g.id) : []),
    genres: raw.genres,
    runtime,
    numberOfSeasons: raw.number_of_seasons,
    numberOfEpisodes: raw.number_of_episodes,
    popularity: raw.popularity,
  };
}

export async function fetchHealth(): Promise<HealthStatus> {
  const resp = await fetch('/api/health');
  if (!resp.ok) {
    throw new ApiError('Unable to check server configuration.', resp.status);
  }
  return (await resp.json()) as HealthStatus;
}

export async function tmdbGet<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  }
  const cleanPath = path.startsWith('/') ? path.slice(1) : path;
  const url = `/api/tmdb/${cleanPath}${qs.toString() ? `?${qs.toString()}` : ''}`;
  const resp = await fetch(url);
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new ApiError(
      (data as { error?: string }).error || `Request failed (${resp.status})`,
      resp.status,
      (data as { code?: string }).code
    );
  }
  return data as T;
}

export async function fetchCatalogPage(
  endpoint: string,
  page = 1,
  fallbackType: MediaType = 'movie',
  extraParams: Record<string, string | number> = {}
): Promise<{ items: MediaSummary[]; page: number; totalPages: number }> {
  const data = await tmdbGet<{
    results?: RawTmdbItem[];
    page?: number;
    total_pages?: number;
  }>(endpoint, { page, include_adult: 'false', ...extraParams });
  const results = Array.isArray(data.results) ? data.results : [];
  const items = results
    .filter((r) => r.media_type !== 'person' && (r.title || r.name))
    .map((r) => normalizeTmdbItem(r, fallbackType));
  return {
    items,
    page: data.page || page,
    totalPages: Math.min(data.total_pages || 1, 50),
  };
}

export async function fetchMediaDetail(mediaType: MediaType, tmdbId: number): Promise<MediaDetail> {
  const data = await tmdbGet<
    RawTmdbItem & {
      tagline?: string;
      status?: string;
      original_language?: string;
      external_ids?: { imdb_id?: string | null };
      credits?: {
        cast?: Array<{ id: number; name: string; character?: string; profile_path?: string | null }>;
      };
      videos?: { results?: VideoItem[] };
      seasons?: Array<{
        id: number;
        season_number: number;
        name: string;
        episode_count: number;
        air_date: string | null;
        poster_path: string | null;
      }>;
      recommendations?: { results?: RawTmdbItem[] };
      ['watch/providers']?: {
        results?: Record<string, { flatrate?: Array<{ provider_name: string }>; rent?: Array<{ provider_name: string }> }>;
      };
      release_dates?: { results?: Array<{ iso_3166_1: string; release_dates?: Array<{ certification?: string }> }> };
      content_ratings?: { results?: Array<{ iso_3166_1: string; rating?: string }> };
    }
  >(`${mediaType}/${tmdbId}`, {
    append_to_response:
      mediaType === 'movie'
        ? 'credits,videos,external_ids,recommendations,watch/providers,release_dates'
        : 'credits,videos,external_ids,recommendations,watch/providers,content_ratings',
  });

  const base = normalizeTmdbItem(data, mediaType);
  const cast = (data.credits?.cast || []).slice(0, 16).map((c) => ({
    id: c.id,
    name: c.name,
    character: c.character || '',
    profilePath: c.profile_path || '',
  }));

  const videos = (data.videos?.results || []).filter((v) => v.site === 'YouTube');
  const usProviders = data['watch/providers']?.results?.US;
  const watchProviderNames = Array.from(
    new Set([
      ...(usProviders?.flatrate || []).map((p) => p.provider_name),
      ...(usProviders?.rent || []).slice(0, 3).map((p) => p.provider_name),
    ])
  );

  let certification = '';
  if (mediaType === 'movie') {
    const us = data.release_dates?.results?.find((r) => r.iso_3166_1 === 'US');
    certification = us?.release_dates?.find((d) => d.certification)?.certification || '';
  } else {
    const us = data.content_ratings?.results?.find((r) => r.iso_3166_1 === 'US');
    certification = us?.rating || '';
  }

  return {
    ...base,
    imdbId: data.external_ids?.imdb_id || undefined,
    tagline: data.tagline || '',
    status: data.status || '',
    originalLanguage: data.original_language || '',
    certification,
    cast,
    videos,
    seasons: (data.seasons || []).filter((s) => s.season_number >= 0),
    recommendations: (data.recommendations?.results || [])
      .slice(0, 16)
      .map((r) => normalizeTmdbItem(r, mediaType)),
    watchProviderNames,
  };
}

export async function fetchSeasonEpisodes(tmdbId: number, seasonNumber: number): Promise<EpisodeItem[]> {
  const data = await tmdbGet<{ episodes?: EpisodeItem[] }>(`tv/${tmdbId}/season/${seasonNumber}`);
  return Array.isArray(data.episodes) ? data.episodes : [];
}

export async function searchMultiGrouped(query: string): Promise<{
  movies: MediaSummary[];
  tv: MediaSummary[];
  people: PersonResult[];
  correctedFrom?: string;
}> {
  const trimmed = query.trim();
  if (!trimmed) return { movies: [], tv: [], people: [] };

  const runSearch = async (q: string) => {
    const data = await tmdbGet<{ results?: RawTmdbItem[] }>('search/multi', {
      query: q,
      include_adult: 'false',
      page: 1,
    });
    return Array.isArray(data.results) ? data.results : [];
  };

  let results = await runSearch(trimmed);
  let correctedFrom: string | undefined;

  // Typo tolerance: if zero results, retry simple typo variants
  if (results.length === 0) {
    for (const variant of generateTypoVariants(trimmed)) {
      const alt = await runSearch(variant);
      if (alt.length > 0) {
        results = alt;
        correctedFrom = variant;
        break;
      }
    }
  }

  const movies: MediaSummary[] = [];
  const tv: MediaSummary[] = [];
  const people: PersonResult[] = [];

  for (const r of results) {
    if (r.media_type === 'movie') {
      movies.push(normalizeTmdbItem(r, 'movie'));
    } else if (r.media_type === 'tv') {
      tv.push(normalizeTmdbItem(r, 'tv'));
    } else if (r.media_type === 'person') {
      people.push({
        id: r.id,
        name: r.name || 'Unknown',
        department: r.known_for_department || 'Cast & Crew',
        profilePath: r.profile_path || '',
        knownFor: (r.known_for || []).map((k) => k.title || k.name || '').filter(Boolean),
      });
    }
  }

  const sortByFuzzy = <T extends { title?: string; name?: string }>(arr: T[]) =>
    arr.sort((a, b) => fuzzyScore(trimmed, b.title || b.name || '') - fuzzyScore(trimmed, a.title || a.name || ''));

  return {
    movies: sortByFuzzy(movies),
    tv: sortByFuzzy(tv),
    people: sortByFuzzy(people),
    correctedFrom,
  };
}

export async function fetchRecommendations(mediaType: MediaType, tmdbId: number): Promise<MediaSummary[]> {
  const data = await tmdbGet<{ results?: RawTmdbItem[] }>(`${mediaType}/${tmdbId}/recommendations`, { page: 1 });
  return (data.results || []).slice(0, 18).map((r) => normalizeTmdbItem(r, mediaType));
}

export async function fetchSimilar(mediaType: MediaType, tmdbId: number): Promise<MediaSummary[]> {
  const data = await tmdbGet<{ results?: RawTmdbItem[] }>(`${mediaType}/${tmdbId}/similar`, { page: 1 });
  return (data.results || []).slice(0, 16).map((r) => normalizeTmdbItem(r, mediaType));
}

export async function fetchDtddTopics(): Promise<DtddCatalogTopic[]> {
  const resp = await fetch('/api/dtdd/topics');
  if (!resp.ok) return [];
  const data = (await resp.json()) as { topics?: DtddCatalogTopic[] };
  return Array.isArray(data.topics) ? data.topics : [];
}

export async function fetchDtddLookup(params: {
  imdbId?: string;
  title: string;
  year?: string;
  season?: number;
  episode?: number;
  priority?: boolean;
  force?: boolean;
}): Promise<DtddLookupResult> {
  const qs = new URLSearchParams();
  if (params.imdbId) qs.set('imdbId', params.imdbId);
  qs.set('title', params.title);
  if (params.year) qs.set('year', params.year);
  if (params.season !== undefined) qs.set('season', String(params.season));
  if (params.episode !== undefined) qs.set('episode', String(params.episode));
  if (params.priority) qs.set('priority', '1');
  if (params.force) qs.set('force', '1');
  const resp = await fetch(`/api/dtdd/lookup?${qs.toString()}`);
  const data = (await resp.json().catch(() => ({}))) as DtddLookupResult;
  if (resp.status === 429) {
    return { ...data, rateLimited: true, configured: true, matched: false, matchMethod: 'none', topics: [], checkedAt: Date.now() };
  }
  return data;
}

export async function fetchImdbIdQuick(mediaType: MediaType, tmdbId: number): Promise<string | undefined> {
  try {
    const data = await tmdbGet<{ imdb_id?: string | null }>(`${mediaType}/${tmdbId}/external_ids`);
    return data.imdb_id || undefined;
  } catch {
    return undefined;
  }
}
