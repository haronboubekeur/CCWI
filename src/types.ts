export type MediaType = 'movie' | 'tv';
export type SafetyStatus = 'safe' | 'warn' | 'blocked' | 'unknown';
export type RuleLevel = 'block' | 'warn' | 'off';
export type SentimentType = '' | 'loved' | 'meh' | 'skip';
export type DiaryScope = 'movie' | 'season' | 'show';
export type ThemeMode = 'light' | 'dark';

export interface GenreRef {
  id: number;
  name: string;
}

export interface WatchProviderRef {
  provider_id: number;
  provider_name: string;
  logo_path?: string;
}

export interface MediaSummary {
  mediaKey: string;
  tmdbId: number;
  imdbId?: string;
  mediaType: MediaType;
  title: string;
  overview: string;
  posterPath: string;
  backdropPath: string;
  releaseDate: string;
  releaseYear: string;
  voteAverage: number;
  voteCount: number;
  genreIds: number[];
  genres?: GenreRef[];
  runtime?: number;
  numberOfSeasons?: number;
  numberOfEpisodes?: number;
  popularity?: number;
  providers?: WatchProviderRef[];
}

export interface CastMember {
  id: number;
  name: string;
  character: string;
  profilePath: string;
}

export interface PersonResult {
  id: number;
  name: string;
  department: string;
  profilePath: string;
  knownFor: string[];
}

export interface VideoItem {
  id: string;
  key: string;
  name: string;
  site: string;
  type: string;
  official?: boolean;
}

export interface EpisodeItem {
  id: number;
  episode_number: number;
  season_number: number;
  name: string;
  overview: string;
  still_path: string | null;
  air_date: string | null;
  runtime: number | null;
}

export interface SeasonSummary {
  id: number;
  season_number: number;
  name: string;
  episode_count: number;
  air_date: string | null;
  poster_path: string | null;
}

export interface MediaDetail extends MediaSummary {
  tagline?: string;
  status?: string;
  cast: CastMember[];
  videos: VideoItem[];
  seasons: SeasonSummary[];
  recommendations: MediaSummary[];
  watchProviderNames: string[];
  originalLanguage?: string;
  certification?: string;
}

export interface DtddTopicStat {
  topicId: number;
  name: string;
  description: string;
  category: string;
  isAnimal: boolean;
  yesSum: number;
  noSum: number;
  isSpoiler: boolean;
}

export interface DtddLookupResult {
  configured: boolean;
  matched: boolean;
  matchMethod: 'imdb' | 'title_year' | 'none';
  dtddId?: number;
  dtddTitle?: string;
  dtddYear?: string;
  dtddUrl?: string;
  topics: DtddTopicStat[];
  checkedAt: number;
  rateLimited?: boolean;
  error?: string;
}

export interface DtddCatalogTopic {
  topicId: number;
  name: string;
  category: string;
  isAnimal: boolean;
}

export interface SkipTimestamp {
  id: string;
  label: string;
  startSeconds: number;
  endSeconds: number;
  category: string;
}

export interface SafetyEvaluation {
  status: SafetyStatus;
  label: string;
  reason: string;
  isOverride: boolean;
  yesVotes: number;
  noVotes: number;
  flaggedTopics: Array<DtddTopicStat & { level: RuleLevel }>;
  matchMethod: 'override' | 'imdb' | 'title_year' | 'none';
}

export interface EmbedServerConfig {
  id: string;
  name: string;
  movieTemplate: string; // Supports {tmdbId}, {imdbId}, {startAt}
  tvTemplate: string; // Supports {tmdbId}, {imdbId}, {season}, {episode}, {startAt}
  enabled: boolean;
  order: number;
  sandbox?: boolean;
  prefersImdb?: boolean;
  qualityTag?: string;
}

export interface ServerReliabilityStat {
  successes: number;
  failures: number;
  avgLatencyMs: number;
  lastUsedAt: number;
}

export interface WatchlistItem {
  mediaKey: string;
  tmdbId: number;
  imdbId: string;
  mediaType: MediaType;
  title: string;
  posterPath: string;
  backdropPath: string;
  releaseYear: string;
  rating: number;
  runtime: number;
  genres: GenreRef[];
  providers: string[];
  safetyStatus: SafetyStatus;
  priorityPinned: boolean;
  note: string;
  addedAt: string;
}

export interface DiaryLog {
  logId: string;
  mediaKey: string;
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  posterPath: string;
  releaseYear: string;
  runtime: number;
  genres: GenreRef[];
  watchDate: string;
  isRewatch: boolean;
  starRating: number;
  sentiment: SentimentType;
  tags: string[];
  review: string;
  hasSpoilers: boolean;
  scope: DiaryScope;
  seasonNumber: number;
  completed: boolean;
}

export interface CustomListItemRef {
  mediaKey: string;
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  posterPath: string;
  releaseYear: string;
  note?: string;
}

export interface CustomList {
  listId: string;
  name: string;
  description: string;
  isRanked: boolean;
  items: CustomListItemRef[];
  createdAt: string;
}

export interface MediaProgress {
  mediaKey: string;
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  posterPath: string;
  backdropPath: string;
  seasonNumber: number;
  episodeNumber: number;
  episodeTitle: string;
  progressSeconds: number;
  durationSeconds: number;
  watchedEpisodes: string[]; // e.g., ["S1E1", "S1E2"]
  lastWatchedAt: string;
}

export interface SafetyOverride {
  mediaKey: string;
  overrideStatus: '' | 'safe' | 'warn' | 'blocked';
  note: string;
  skips: SkipTimestamp[];
}

export interface FavoriteSlot {
  mediaKey: string;
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  posterPath: string;
  releaseYear: string;
}

export interface UserProfileMeta {
  id: string;
  name: string;
  tagline: string;
  avatarEmoji: string;
  accentColor: string;
}

export interface WorkspaceSettings {
  theme: ThemeMode;
  autoSave: boolean;
  minVoteThreshold: number;
  displayName: string;
  categoryRules: Record<string, RuleLevel>;
  servers: EmbedServerConfig[];
  serverStats: Record<string, ServerReliabilityStat>;
  fourFavorites: FavoriteSlot[];
}

export interface WorkspaceState {
  settings: WorkspaceSettings;
  watchlist: Record<string, WatchlistItem>;
  diary: Record<string, DiaryLog>;
  lists: Record<string, CustomList>;
  progress: Record<string, MediaProgress>;
  overrides: Record<string, SafetyOverride>;
}

export interface WatchRoomState {
  roomCode: string;
  hostUid: string;
  mediaKey: string;
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  seasonNumber: number;
  episodeNumber: number;
  serverId: string;
  isPlaying: boolean;
  positionSeconds: number;
  anchorTimestampMs: number;
  lastActionBy: string;
  lastActionLabel: string;
  participantCount: number;
  updatedAt?: unknown;
}

export interface HealthStatus {
  ok: boolean;
  tmdbConfigured: boolean;
  dtddConfigured: boolean;
  cacheEntries: number;
}

export type AppRoute = 'home' | 'browse' | 'watchlist' | 'lists' | 'diary' | 'profile' | 'settings';

export interface BrowseParams {
  title: string;
  endpoint: string;
  mediaType?: MediaType;
  query?: Record<string, string | number>;
}
