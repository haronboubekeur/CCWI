import {
  DtddCatalogTopic,
  DtddLookupResult,
  DtddTopicStat,
  EmbedServerConfig,
  RuleLevel,
  SafetyEvaluation,
  SafetyOverride,
  ServerReliabilityStat,
  WorkspaceSettings,
  WorkspaceState,
} from '../types';

export const TMDB_GENRES: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action & Adventure',
  10762: 'Kids',
  10763: 'News',
  10764: 'Reality',
  10765: 'Sci-Fi & Fantasy',
  10766: 'Soap',
  10767: 'Talk',
  10768: 'War & Politics',
};

export const ALL_GENRE_NAMES = Array.from(new Set(Object.values(TMDB_GENRES))).sort();

export const DEFAULT_SERVERS: EmbedServerConfig[] = [
  {
    id: 'vidfast',
    name: 'VidFast',
    movieTemplate: 'https://vidfast.pro/movie/{tmdbId}?autoPlay=false&theme=f472b6&title=true&poster=true&startAt={startAt}',
    tvTemplate: 'https://vidfast.pro/tv/{tmdbId}/{season}/{episode}?autoPlay=false&theme=f472b6&title=true&poster=true&nextButton=true&autoNext=true&startAt={startAt}',
    enabled: true,
    order: 0,
    sandbox: false,
    qualityTag: 'Favorite · Fast',
  },
  {
    id: 'vidlink',
    name: 'VidLink',
    movieTemplate: 'https://vidlink.pro/movie/{tmdbId}?primaryColor=f472b6&iconColor=fceef4&autoplay=false',
    tvTemplate: 'https://vidlink.pro/tv/{tmdbId}/{season}/{episode}?primaryColor=f472b6&iconColor=fceef4&autoplay=false',
    enabled: true,
    order: 1,
    sandbox: false,
    qualityTag: 'Clean UI',
  },
  {
    id: 'vidsrc-cc',
    name: 'VidSrc CC',
    movieTemplate: 'https://vidsrc.cc/v2/embed/movie/{imdbId}?poster=true&autoPlay=false',
    tvTemplate: 'https://vidsrc.cc/v2/embed/tv/{imdbId}/{season}/{episode}?poster=true&autoPlay=false',
    enabled: true,
    order: 2,
    sandbox: false,
    prefersImdb: true,
    qualityTag: 'IMDb Match',
  },
  {
    id: 'videasy',
    name: 'Videasy',
    movieTemplate: 'https://player.videasy.org/movie/{tmdbId}?color=f472b6&progress={startAt}',
    tvTemplate: 'https://player.videasy.org/tv/{tmdbId}/{season}/{episode}?color=f472b6&nextEpisode=true&episodeSelector=true&progress={startAt}',
    enabled: true,
    order: 3,
    sandbox: false,
    qualityTag: 'Modern UI',
  },
  {
    id: 'vidsrc-xyz',
    name: 'VidSrc XYZ',
    movieTemplate: 'https://vidsrc.xyz/embed/movie/{tmdbId}',
    tvTemplate: 'https://vidsrc.xyz/embed/tv/{tmdbId}/{season}/{episode}',
    enabled: true,
    order: 4,
    sandbox: false,
    qualityTag: 'Reliable Mirror',
  },
  {
    id: 'multiembed',
    name: 'MultiEmbed',
    movieTemplate: 'https://multiembed.mov/?video_id={tmdbId}&tmdb=1',
    tvTemplate: 'https://multiembed.mov/?video_id={tmdbId}&tmdb=1&s={season}&e={episode}',
    enabled: true,
    order: 5,
    sandbox: false,
    qualityTag: 'Multi-Source',
  },
  {
    id: 'moviesapi',
    name: 'MoviesAPI',
    movieTemplate: 'https://moviesapi.club/movie/{tmdbId}',
    tvTemplate: 'https://moviesapi.club/tv/{tmdbId}-{season}-{episode}',
    enabled: true,
    order: 6,
    sandbox: false,
    qualityTag: 'Direct HD',
  },
  {
    id: 'autoembed',
    name: 'AutoEmbed',
    movieTemplate: 'https://player.autoembed.cc/embed/movie/{tmdbId}',
    tvTemplate: 'https://player.autoembed.cc/embed/tv/{tmdbId}/{season}/{episode}',
    enabled: true,
    order: 7,
    sandbox: false,
    qualityTag: 'Auto Backup',
  },
  {
    id: 'vidsrc-me',
    name: 'VidSrc ME',
    movieTemplate: 'https://vidsrc.me/embed/movie?tmdb={tmdbId}',
    tvTemplate: 'https://vidsrc.me/embed/tv?tmdb={tmdbId}&season={season}&episode={episode}',
    enabled: true,
    order: 8,
    sandbox: false,
    qualityTag: 'Classic Mirror',
  },
  {
    id: 'vidsrc-icu',
    name: 'VidSrc ICU',
    movieTemplate: 'https://vidsrc.icu/embed/movie/{tmdbId}',
    tvTemplate: 'https://vidsrc.icu/embed/tv/{tmdbId}/{season}/{episode}',
    enabled: true,
    order: 9,
    sandbox: false,
    qualityTag: 'Backup',
  },
  {
    id: 'vidsrc-to',
    name: 'VidSrc TO',
    movieTemplate: 'https://vidsrc.to/embed/movie/{tmdbId}',
    tvTemplate: 'https://vidsrc.to/embed/tv/{tmdbId}/{season}/{episode}',
    enabled: true,
    order: 10,
    sandbox: false,
    qualityTag: 'Backup',
  },
  {
    id: 'embed-su',
    name: 'Embed SU',
    movieTemplate: 'https://embed.su/embed/movie/{tmdbId}',
    tvTemplate: 'https://embed.su/embed/tv/{tmdbId}/{season}/{episode}',
    enabled: true,
    order: 11,
    sandbox: false,
    qualityTag: 'Backup',
  },
  {
    id: '2embed',
    name: '2Embed',
    movieTemplate: 'https://www.2embed.cc/embed/{tmdbId}',
    tvTemplate: 'https://www.2embed.cc/embedtv/{tmdbId}&s={season}&e={episode}',
    enabled: true,
    order: 12,
    sandbox: false,
    qualityTag: 'Large Archive',
  },
  {
    id: '111movies',
    name: '111Movies',
    movieTemplate: 'https://111movies.com/movie/{tmdbId}',
    tvTemplate: 'https://111movies.com/tv/{tmdbId}/{season}/{episode}',
    enabled: true,
    order: 13,
    sandbox: false,
    qualityTag: 'Alt Mirror',
  },
];

/**
 * Non-destructively upgrades legacy saved server arrays so VidFast stays #1,
 * outdated domains (like videasy.xyz / wrong vidsrc.cc param) are repaired,
 * and any newly added default backup servers are appended without deleting custom user servers.
 */
export function upgradeServersWithBestDefaults(existing: EmbedServerConfig[]): EmbedServerConfig[] {
  if (!Array.isArray(existing) || existing.length === 0) {
    return DEFAULT_SERVERS.map((s) => ({ ...s }));
  }

  const normalized = existing.map((s) => {
    // Fix legacy vidsrc.cc entry that mistakenly sent tmdbId to v2
    if (s.movieTemplate.includes('vidsrc.cc/v2/embed/movie/{tmdbId}')) {
      return {
        ...s,
        id: 'vidsrc-cc',
        name: 'VidSrc CC',
        movieTemplate: 'https://vidsrc.cc/v2/embed/movie/{imdbId}?poster=true&autoPlay=false',
        tvTemplate: 'https://vidsrc.cc/v2/embed/tv/{imdbId}/{season}/{episode}?poster=true&autoPlay=false',
        prefersImdb: true,
        qualityTag: 'IMDb Match',
      };
    }
    // Upgrade outdated videasy.xyz domain to player.videasy.org
    if (s.id === 'videasy' || s.movieTemplate.includes('videasy.xyz')) {
      return {
        ...s,
        id: 'videasy',
        name: s.name || 'Videasy',
        movieTemplate: 'https://player.videasy.org/movie/{tmdbId}?color=f472b6&progress={startAt}',
        tvTemplate: 'https://player.videasy.org/tv/{tmdbId}/{season}/{episode}?color=f472b6&nextEpisode=true&episodeSelector=true&progress={startAt}',
        qualityTag: 'Modern UI',
      };
    }
    return { ...s };
  });

  const existingIds = new Set(normalized.map((s) => s.id));
  const additions = DEFAULT_SERVERS.filter((def) => !existingIds.has(def.id)).map((def) => ({ ...def }));

  if (additions.length === 0) {
    return normalized;
  }

  const firstVidFast = additions.filter((a) => a.id === 'vidfast');
  const others = additions.filter((a) => a.id !== 'vidfast');
  return [...firstVidFast, ...normalized, ...others].map((s, idx) => ({ ...s, order: idx }));
}

export const DEFAULT_DTDD_TOPICS: DtddCatalogTopic[] = [
  { topicId: 153, name: 'a dog dies', category: 'Animals', isAnimal: true },
  { topicId: 186, name: 'a cat dies', category: 'Animals', isAnimal: true },
  { topicId: 229, name: 'animals are abused', category: 'Animals', isAnimal: true },
  { topicId: 189, name: 'an animal dies', category: 'Animals', isAnimal: true },
  { topicId: 285, name: 'a pet dies', category: 'Animals', isAnimal: true },
  { topicId: 231, name: "there's animal fighting", category: 'Animals', isAnimal: true },
  { topicId: 194, name: 'a horse dies', category: 'Animals', isAnimal: true },
  { topicId: 211, name: 'a dragon dies', category: 'Animals', isAnimal: true },
  { topicId: 263, name: 'there are jump scares', category: 'Scares & Horror', isAnimal: false },
  { topicId: 204, name: 'there are flashing lights', category: 'Sensory & Accessibility', isAnimal: false },
  { topicId: 170, name: 'someone vomits', category: 'Gore & Body', isAnimal: false },
  { topicId: 222, name: 'there is excessive gore', category: 'Gore & Body', isAnimal: false },
  { topicId: 214, name: 'someone is tortured', category: 'Gore & Body', isAnimal: false },
  { topicId: 245, name: 'there are needles', category: 'Gore & Body', isAnimal: false },
  { topicId: 181, name: 'there is eye trauma', category: 'Gore & Body', isAnimal: false },
  { topicId: 235, name: 'there are broken bones', category: 'Gore & Body', isAnimal: false },
  { topicId: 162, name: 'someone is sexually assaulted', category: 'Sexual & Sensitive', isAnimal: false },
  { topicId: 165, name: 'someone dies by suicide', category: 'Emotional & Grief', isAnimal: false },
  { topicId: 196, name: 'someone self harms', category: 'Emotional & Grief', isAnimal: false },
  { topicId: 167, name: 'a kid dies', category: 'Emotional & Grief', isAnimal: false },
  { topicId: 168, name: 'a parent dies', category: 'Emotional & Grief', isAnimal: false },
  { topicId: 177, name: 'there is miscarriage', category: 'Emotional & Grief', isAnimal: false },
  { topicId: 202, name: 'there is drug use', category: 'Substances', isAnimal: false },
  { topicId: 203, name: 'there is alcohol abuse', category: 'Substances', isAnimal: false },
  { topicId: 172, name: 'there is a car crash', category: 'Violence & Peril', isAnimal: false },
  { topicId: 173, name: 'there is a plane crash', category: 'Violence & Peril', isAnimal: false },
  { topicId: 178, name: 'someone drowns', category: 'Violence & Peril', isAnimal: false },
  { topicId: 240, name: 'someone is buried alive', category: 'Violence & Peril', isAnimal: false },
  { topicId: 206, name: 'there is domestic abuse', category: 'Violence & Peril', isAnimal: false },
  { topicId: 223, name: 'there are clowns', category: 'Scares & Horror', isAnimal: false },
  { topicId: 250, name: 'there is shaky cam', category: 'Sensory & Accessibility', isAnimal: false },
];

export const DEFAULT_CATEGORY_RULES: Record<string, RuleLevel> = {
  Animals: 'block',
  'Scares & Horror': 'off',
  'Gore & Body': 'off',
  'Sexual & Sensitive': 'off',
  'Emotional & Grief': 'off',
  Substances: 'off',
  'Sensory & Accessibility': 'off',
  'Violence & Peril': 'off',
  'Other Triggers': 'off',
};

export function createDefaultSettings(): WorkspaceSettings {
  return {
    theme: 'light',
    autoSave: false,
    minVoteThreshold: 3,
    displayName: 'Shared Cinema',
    categoryRules: { ...DEFAULT_CATEGORY_RULES },
    servers: DEFAULT_SERVERS.map((s) => ({ ...s })),
    serverStats: {},
    fourFavorites: [],
  };
}

export function createEmptyWorkspace(): WorkspaceState {
  return {
    settings: createDefaultSettings(),
    watchlist: {},
    diary: {},
    lists: {},
    progress: {},
    overrides: {},
  };
}

export function makeMediaKey(mediaType: 'movie' | 'tv', tmdbId: number): string {
  return `${mediaType}_${tmdbId}`;
}

export function buildRuleKeyForTopic(topicName: string, topicId?: number): string {
  if (topicId && topicId > 0) return `topicId:${topicId}`;
  return `topic:${topicName.toLowerCase().trim()}`;
}

export function getEffectiveRuleLevel(
  topicName: string,
  category: string,
  isAnimal: boolean,
  rules: Record<string, RuleLevel>,
  topicId?: number
): RuleLevel {
  if (topicId && topicId > 0 && rules[`topicId:${topicId}`]) return rules[`topicId:${topicId}`];
  const nameKey = `topic:${topicName.toLowerCase().trim()}`;
  if (rules[nameKey]) return rules[nameKey];
  if (rules[category]) return rules[category];
  return isAnimal ? 'block' : 'off';
}

export function evaluateSafety(
  lookup: DtddLookupResult | undefined,
  override: SafetyOverride | undefined,
  rules: Record<string, RuleLevel>,
  minVoteThreshold: number
): SafetyEvaluation {
  // Manual overrides always take priority
  if (override && override.overrideStatus) {
    const labelMap = {
      safe: 'Safe (Override)',
      warn: 'Warn (Override)',
      blocked: 'Blocked (Override)',
    };
    return {
      status: override.overrideStatus,
      label: labelMap[override.overrideStatus],
      reason: override.note || 'Manual safety override applied.',
      isOverride: true,
      yesVotes: 0,
      noVotes: 0,
      flaggedTopics: [],
      matchMethod: 'override',
    };
  }

  // No lookup, unconfigured key, or no match -> MUST show Unknown (never Safe)
  if (!lookup || !lookup.configured || !lookup.matched || lookup.topics.length === 0) {
    return {
      status: 'unknown',
      label: 'Unknown',
      reason: lookup?.error
        ? lookup.error
        : lookup && !lookup.configured
        ? 'Add DTDD_API_KEY in Secrets to enable live warnings.'
        : 'No verified DoesTheDogDie match found yet.',
      isOverride: false,
      yesVotes: 0,
      noVotes: 0,
      flaggedTopics: [],
      matchMethod: 'none',
    };
  }

  const activeTopics = lookup.topics
    .map((topic) => ({
      ...topic,
      level: getEffectiveRuleLevel(topic.name, topic.category, topic.isAnimal, rules, topic.topicId),
    }))
    .filter((t) => t.level !== 'off');

  if (activeTopics.length === 0) {
    return {
      status: 'unknown',
      label: 'Unknown',
      reason: 'Enable at least one safety category rule to evaluate.',
      isOverride: false,
      yesVotes: 0,
      noVotes: 0,
      flaggedTopics: [],
      matchMethod: lookup.matchMethod,
    };
  }

  let totalYes = 0;
  let totalNo = 0;
  let hasBlocked = false;
  let hasWarn = false;
  let hasEnoughVotes = false;
  const flaggedTopics: Array<DtddTopicStat & { level: RuleLevel }> = [];

  for (const t of activeTopics) {
    const totalVotes = t.yesSum + t.noSum;
    totalYes += t.yesSum;
    totalNo += t.noSum;
    if (totalVotes >= minVoteThreshold) {
      hasEnoughVotes = true;
    }
    const isMajorityYes = totalVotes >= minVoteThreshold && t.yesSum > t.noSum;
    const isStrongMinority = totalVotes >= minVoteThreshold && t.yesSum >= 2 && t.yesSum / totalVotes >= 0.4;
    if (isMajorityYes || isStrongMinority) {
      flaggedTopics.push(t);
      if (t.level === 'block') hasBlocked = true;
      if (t.level === 'warn') hasWarn = true;
    }
  }

  if (!hasEnoughVotes) {
    return {
      status: 'unknown',
      label: 'Unknown',
      reason: `Too few community votes (minimum ${minVoteThreshold} required).`,
      isOverride: false,
      yesVotes: totalYes,
      noVotes: totalNo,
      flaggedTopics: [],
      matchMethod: lookup.matchMethod,
    };
  }

  if (hasBlocked) {
    return {
      status: 'blocked',
      label: 'Blocked',
      reason: flaggedTopics.map((f) => f.name).slice(0, 2).join(', '),
      isOverride: false,
      yesVotes: totalYes,
      noVotes: totalNo,
      flaggedTopics,
      matchMethod: lookup.matchMethod,
    };
  }

  if (hasWarn) {
    return {
      status: 'warn',
      label: 'Warn',
      reason: flaggedTopics.map((f) => f.name).slice(0, 2).join(', '),
      isOverride: false,
      yesVotes: totalYes,
      noVotes: totalNo,
      flaggedTopics,
      matchMethod: lookup.matchMethod,
    };
  }

  return {
    status: 'safe',
    label: 'Safe',
    reason: 'Community votes report no active blocked or warned triggers.',
    isOverride: false,
    yesVotes: totalYes,
    noVotes: totalNo,
    flaggedTopics: [],
    matchMethod: lookup.matchMethod,
  };
}

export function rankServers(
  servers: EmbedServerConfig[],
  stats: Record<string, ServerReliabilityStat>
): EmbedServerConfig[] {
  return [...servers]
    .filter((s) => s.enabled)
    .sort((a, b) => {
      // Keep user's favorite VidFast pinned near top unless reliability data clearly overrides
      const sa = stats[a.id];
      const sb = stats[b.id];
      const scoreA = sa && sa.successes + sa.failures > 0
        ? (sa.successes + 1) / (sa.successes + sa.failures + 2) - Math.min(sa.avgLatencyMs / 20000, 0.25)
        : 0.52;
      const scoreB = sb && sb.successes + sb.failures > 0
        ? (sb.successes + 1) / (sb.successes + sb.failures + 2) - Math.min(sb.avgLatencyMs / 20000, 0.25)
        : 0.52;
      if (Math.abs(scoreB - scoreA) > 0.14) return scoreB - scoreA;
      return a.order - b.order;
    });
}

export function resolveEmbedUrl(
  server: EmbedServerConfig,
  mediaType: 'movie' | 'tv',
  tmdbId: number,
  imdbId: string | undefined,
  season: number,
  episode: number,
  startAtSeconds = 0
): string {
  const template = mediaType === 'movie' ? server.movieTemplate : server.tvTemplate;
  const hasRealImdb = Boolean(imdbId && /^tt\d+/i.test(imdbId));
  if (server.prefersImdb && !hasRealImdb) {
    return '';
  }
  const safeStart = Math.max(0, Math.floor(startAtSeconds || 0));
  return template
    .replaceAll('{tmdbId}', String(tmdbId))
    .replaceAll('{imdbId}', hasRealImdb ? String(imdbId) : String(tmdbId))
    .replaceAll('{season}', String(season))
    .replaceAll('{episode}', String(episode))
    .replaceAll('{startAt}', String(safeStart));
}

export function formatRuntime(minutes?: number): string {
  if (!minutes || minutes <= 0) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

export function parseClockInput(input: string): number {
  const parts = input.trim().split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

export function tmdbImg(path: string | null | undefined, size: 'w185' | 'w342' | 'w500' | 'w780' | 'w1280' | 'original' = 'w500'): string {
  if (!path) return '';
  if (path.startsWith('http')) return path;
  return `https://image.tmdb.org/t/p/${size}${path}`;
}

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
}
