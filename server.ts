import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const TMDB_BASE = 'https://api.themoviedb.org/3';
const DTDD_BASE = 'https://www.doesthedogdie.com';

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const tmdbCache = new Map<string, CacheEntry<unknown>>();
const dtddCache = new Map<string, CacheEntry<unknown>>();
const dtddInflight = new Map<string, Promise<unknown>>();
let liveDtddCatalog: Array<{ topicId: number; name: string; category: string; isAnimal: boolean }> | null = null;

function getCached<T>(map: Map<string, CacheEntry<unknown>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached(map: Map<string, CacheEntry<unknown>>, key: string, data: unknown, ttlMs: number) {
  if (map.size > 1500) {
    const firstKey = map.keys().next().value;
    if (firstKey) map.delete(firstKey);
  }
  map.set(key, { data, expiresAt: Date.now() + ttlMs });
}

function getTmdbKey(): string {
  return (process.env.TMDB_API_KEY || '').trim();
}

function getDtddKey(): string {
  return (process.env.DTDD_API_KEY || '').trim();
}

function normalizeTitle(str: string): string {
  return str
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Strict word-boundary regexes so "escape"/"rape" NEVER match "ape",
// "narrator"/"pirate" NEVER match "rat", "puppet"/"carpet" NEVER match "pet",
// "catch"/"category" NEVER match "cat"!
const ANIMAL_REGEX =
  /\b(dog|dogs|puppy|puppies|canine|hound|cat|cats|kitten|kittens|feline|animal|animals|pet|pets|horse|horses|pony|ponies|bird|birds|owl|owls|crow|raven|eagle|duck|ducks|chicken|chickens|rooster|bunny|bunnies|rabbit|rabbits|hamster|guinea pig|mouse|mice|rat|rats|rodent|fox|foxes|wolf|wolves|bear|bears|deer|elk|moose|stag|lion|lions|tiger|tigers|elephant|elephants|monkey|monkeys|ape|apes|gorilla|chimp|goat|goats|sheep|lamb|pig|pigs|piglet|hog|cow|cows|cattle|calf|bull|fish|fishes|goldfish|shark|sharks|whale|whales|dolphin|dolphins|seal|seals|turtle|turtles|tortoise|frog|frogs|toad|snake|snakes|spider|spiders|insect|insects|bee|bees|butterfly|wildlife|zoo|veterinary|poach|poaching|roadkill|livestock|dragon|dragons|unicorn|creatures?|beasts?|bestiality)\b/i;

function isAnimalTopic(name: string): boolean {
  return ANIMAL_REGEX.test(name);
}

function categorizeTopic(name: string): string {
  if (isAnimalTopic(name)) return 'Animals';
  const lower = name.toLowerCase();
  if (/\b(jump ?scares?|horror|ghosts?|haunt|clowns?|possess|spiders?|snakes?|dolls?|demons?)\b/.test(lower)) {
    return 'Scares & Horror';
  }
  if (/\b(blood|gore|gory|decapitat|tortur|amput|eye|teeth|tooth|bones?|needles?|syringes?|vomit|vomiting|puke|poop|spit|bug|bugs|mutilat|disembowel|skin|flesh)\b/.test(lower)) {
    return 'Gore & Body';
  }
  if (/\b(sexual|rape|raped|assault|incest|groom|nude|nudity|sex|molest|harass|non-consensual|pedophil)\b/.test(lower)) {
    return 'Sexual & Sensitive';
  }
  if (/\b(suicid|self[- ]harm|depress|miscarr|stillbirth|child|children|baby|babies|kid|kids|infant|parent|mom|dad|mother|father|cancer|alzheim|dementia|grief|funeral|orphan|abort)\b/.test(lower)) {
    return 'Emotional & Grief';
  }
  if (/\b(drugs?|alcohol|overdos|addict|smok|drunk|heroin|cocaine|meth|weed|sobriety|relapse)\b/.test(lower)) {
    return 'Substances';
  }
  if (/\b(strobe|strobing|flash|flashing|flicker|shaky ?cam|loud|sfx|misophonia|seizure|epilep|vomit sound)\b/.test(lower)) {
    return 'Sensory & Accessibility';
  }
  if (/\b(car crash|plane crash|drown|fire|burn|bury|buried|chok|gun|guns|shoot|stab|hang|hanged|bomb|explod|abuse|domestic|kidnap|abduct|hostage|war|violen|murder|kill|death|die|dies)\b/.test(lower)) {
    return 'Violence & Peril';
  }
  return 'Other Triggers';
}

function buildTmdbRequest(pathname: string, queryParams: Record<string, unknown>): { url: string; headers: Record<string, string> } {
  const key = getTmdbKey();
  const isBearer = key.startsWith('eyJ') || key.length > 48;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(queryParams)) {
    if (v === undefined || v === null || v === '') continue;
    params.set(k, String(v));
  }
  if (!isBearer) {
    params.set('api_key', key);
  }
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const url = `${TMDB_BASE}${cleanPath}?${params.toString()}`;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (isBearer) {
    headers.Authorization = `Bearer ${key}`;
  }
  return { url, headers };
}

interface DtddRawTopicStat {
  yesSum?: number;
  noSum?: number;
  topic?: {
    id?: number;
    name?: string;
    doesName?: string;
    notName?: string;
    description?: string;
    isSpoiler?: boolean;
  };
}

interface DtddNormalizedTopic {
  topicId: number;
  name: string;
  description: string;
  category: string;
  isAnimal: boolean;
  yesSum: number;
  noSum: number;
  isSpoiler: boolean;
}

interface DtddSearchItem {
  id: number;
  name?: string;
  releaseYear?: string | number;
  imdbId?: string;
  itemType?: { name?: string };
}

// Baseline topic list matching REAL DoesTheDogDie topic IDs and names
const DEFAULT_DTDD_CATALOG: Array<{ topicId: number; name: string; category: string; isAnimal: boolean }> = [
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

// Two-tier rolling rate limiter: background shelf lookups <= 22/min, priority user lookups <= 45/min
const dtddBgTimestamps: number[] = [];
const dtddPriorityTimestamps: number[] = [];

function allowDtddRequest(priority: boolean): boolean {
  const now = Date.now();
  while (dtddBgTimestamps.length > 0 && now - dtddBgTimestamps[0] > 60_000) dtddBgTimestamps.shift();
  while (dtddPriorityTimestamps.length > 0 && now - dtddPriorityTimestamps[0] > 60_000) dtddPriorityTimestamps.shift();

  if (priority) {
    if (dtddPriorityTimestamps.length >= 45) return false;
    dtddPriorityTimestamps.push(now);
    return true;
  }
  if (dtddBgTimestamps.length >= 22) return false;
  dtddBgTimestamps.push(now);
  return true;
}

async function performDtddLookup(params: {
  imdbId: string;
  title: string;
  year: string;
  season: string;
  episode: string;
  dtddKey: string;
  includeDescriptions: boolean;
}) {
  const { imdbId, title, year, season, episode, dtddKey, includeDescriptions } = params;
  const headers: Record<string, string> = {
    'X-API-KEY': dtddKey,
    Accept: 'application/json',
    'User-Agent': 'CanChelseaWatchIt/1.0',
  };

  let matchedItem: DtddSearchItem | null = null;
  let matchMethod: 'imdb' | 'title_year' | 'none' = 'none';

  // Step 1: IMDb ID exact match
  if (imdbId && /^tt\d+$/.test(imdbId)) {
    const resp = await fetch(`${DTDD_BASE}/dddsearch?imdb=${encodeURIComponent(imdbId)}`, { headers });
    if (resp.ok) {
      const data = (await resp.json()) as { items?: DtddSearchItem[] };
      const items = Array.isArray(data.items) ? data.items : [];
      matchedItem = items.find((item) => item.imdbId === imdbId) || items[0] || null;
      if (matchedItem) matchMethod = 'imdb';
    } else if (resp.status === 401 || resp.status === 403) {
      return {
        status: resp.status,
        body: {
          configured: true,
          matched: false,
          matchMethod: 'none',
          topics: [],
          checkedAt: Date.now(),
          error: `DoesTheDogDie rejected the API key (HTTP ${resp.status}). Verify DTDD_API_KEY in Secrets.`,
        },
      };
    }
  }

  // Step 2: Strict exact normalized title + release year fallback
  if (!matchedItem && title) {
    const resp = await fetch(`${DTDD_BASE}/dddsearch?q=${encodeURIComponent(title)}`, { headers });
    if (resp.ok) {
      const data = (await resp.json()) as { items?: DtddSearchItem[] };
      const items = Array.isArray(data.items) ? data.items : [];
      const targetNorm = normalizeTitle(title);
      if (year) {
        matchedItem =
          items.find((item) => {
            const itemNorm = normalizeTitle(item.name || '');
            const itemYear = String(item.releaseYear || '').slice(0, 4);
            return itemNorm === targetNorm && itemYear === year;
          }) || null;

        // Also handle +/- 1 year festival vs theatrical date discrepancy ONLY when exact title matches uniquely
        if (!matchedItem) {
          const targetYearNum = Number(year);
          const nearMatches = items.filter((item) => {
            const itemNorm = normalizeTitle(item.name || '');
            const itemYearNum = Number(String(item.releaseYear || '').slice(0, 4));
            return itemNorm === targetNorm && itemYearNum > 0 && Math.abs(itemYearNum - targetYearNum) === 1;
          });
          if (nearMatches.length === 1) {
            matchedItem = nearMatches[0];
          }
        }
      } else {
        const exactTitleMatches = items.filter((item) => normalizeTitle(item.name || '') === targetNorm);
        if (exactTitleMatches.length === 1) {
          matchedItem = exactTitleMatches[0];
        }
      }
      if (matchedItem) matchMethod = 'title_year';
    } else if (resp.status === 401 || resp.status === 403) {
      return {
        status: resp.status,
        body: {
          configured: true,
          matched: false,
          matchMethod: 'none',
          topics: [],
          checkedAt: Date.now(),
          error: `DoesTheDogDie rejected the API key (HTTP ${resp.status}). Verify DTDD_API_KEY in Secrets.`,
        },
      };
    }
  }

  if (!matchedItem) {
    return {
      status: 200,
      cacheTtl: 2 * 60 * 60 * 1000,
      body: {
        configured: true,
        matched: false,
        matchMethod: 'none',
        topics: [],
        checkedAt: Date.now(),
      },
    };
  }

  // Step 3: Fetch topic vote stats (supports season/episode index1/index2!)
  const mediaUrl = new URL(`${DTDD_BASE}/media/${encodeURIComponent(String(matchedItem.id))}`);
  if (season) mediaUrl.searchParams.set('index1', season);
  if (episode) mediaUrl.searchParams.set('index2', episode);

  const mediaResp = await fetch(mediaUrl.toString(), { headers });
  if (!mediaResp.ok) {
    return {
      status: mediaResp.status >= 500 ? 502 : mediaResp.status,
      body: {
        configured: true,
        matched: false,
        matchMethod: 'none',
        topics: [],
        checkedAt: Date.now(),
        error: `DoesTheDogDie returned HTTP ${mediaResp.status}.`,
      },
    };
  }

  const mediaData = (await mediaResp.json()) as {
    topicItemStats?: DtddRawTopicStat[];
  };

  const rawStats = Array.isArray(mediaData.topicItemStats) ? mediaData.topicItemStats : [];
  const topics: DtddNormalizedTopic[] = rawStats
    .filter((s) => s.topic && s.topic.name)
    .map((s) => {
      const name = s.topic!.name!.trim();
      const animal = isAnimalTopic(name);
      const rawDesc = (s.topic!.description || '').replace(/\s+/g, ' ').trim();
      return {
        topicId: Number(s.topic!.id || 0),
        name,
        description: includeDescriptions ? rawDesc.slice(0, 220) : '',
        category: categorizeTopic(name),
        isAnimal: animal,
        yesSum: Number(s.yesSum || 0),
        noSum: Number(s.noSum || 0),
        isSpoiler: Boolean(s.topic!.isSpoiler),
      };
    });

  // Update live catalog for Settings once we see real DTDD topics
  if (topics.length > 20 && !liveDtddCatalog) {
    liveDtddCatalog = topics
      .filter((t) => t.topicId > 0)
      .map((t) => ({
        topicId: t.topicId,
        name: t.name,
        category: t.category,
        isAnimal: t.isAnimal,
      }))
      .sort((a, b) => {
        if (a.isAnimal !== b.isAnimal) return a.isAnimal ? -1 : 1;
        return a.category.localeCompare(b.category) || a.name.localeCompare(b.name);
      });
  }

  return {
    status: 200,
    cacheTtl: 12 * 60 * 60 * 1000,
    body: {
      configured: true,
      matched: true,
      matchMethod,
      dtddId: matchedItem.id,
      dtddTitle: matchedItem.name || title,
      dtddYear: String(matchedItem.releaseYear || year),
      dtddUrl: `https://www.doesthedogdie.com/media/${matchedItem.id}`,
      topics,
      checkedAt: Date.now(),
    },
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      tmdbConfigured: Boolean(getTmdbKey()),
      dtddConfigured: Boolean(getDtddKey()),
      cacheEntries: tmdbCache.size + dtddCache.size,
      dtddTopicCount: (liveDtddCatalog || DEFAULT_DTDD_CATALOG).length,
    });
  });

  app.get('/api/dtdd/topics', (_req: Request, res: Response) => {
    res.json({ topics: liveDtddCatalog || DEFAULT_DTDD_CATALOG });
  });

  // DoesTheDogDie proxy with deduplicated inflight requests, two-tier rate limits, and word-boundary classification
  app.get('/api/dtdd/lookup', async (req: Request, res: Response) => {
    const dtddKey = getDtddKey();
    if (!dtddKey) {
      res.json({
        configured: false,
        matched: false,
        matchMethod: 'none',
        topics: [],
        checkedAt: Date.now(),
        error: 'DTDD_API_KEY is not configured in server secrets.',
      });
      return;
    }

    const imdbId = String(req.query.imdbId || '').trim();
    const title = String(req.query.title || '').trim();
    const year = String(req.query.year || '').trim().slice(0, 4);
    const season = req.query.season ? String(req.query.season).trim() : '';
    const episode = req.query.episode ? String(req.query.episode).trim() : '';
    const priority = req.query.priority === '1' || req.query.priority === 'true';
    const includeDescriptions = req.query.full === '1' || req.query.full === 'true' || priority;
    const force = req.query.force === '1';

    if (!imdbId && !title) {
      res.status(400).json({ error: 'Provide imdbId or title.' });
      return;
    }

    const cacheKey = `${imdbId}|${normalizeTitle(title)}|${year}|${season}|${episode}`;
    if (!force) {
      const cached = getCached<Record<string, unknown>>(dtddCache, cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
    }

    // Deduplicate concurrent identical lookups
    if (dtddInflight.has(cacheKey)) {
      try {
        const result = (await dtddInflight.get(cacheKey)) as { status: number; body: Record<string, unknown> };
        res.status(result.status).json(result.body);
      } catch {
        res.status(502).json({ configured: true, matched: false, matchMethod: 'none', topics: [], checkedAt: Date.now(), error: 'Failed to reach DoesTheDogDie.' });
      }
      return;
    }

    if (!allowDtddRequest(priority)) {
      res.status(429).json({
        configured: true,
        matched: false,
        matchMethod: 'none',
        topics: [],
        checkedAt: Date.now(),
        rateLimited: true,
        error: 'DoesTheDogDie rate limit reached. Open a title directly or retry shortly.',
      });
      return;
    }

    const promise = performDtddLookup({
      imdbId,
      title,
      year,
      season,
      episode,
      dtddKey,
      includeDescriptions,
    });
    dtddInflight.set(cacheKey, promise);

    try {
      const outcome = await promise;
      if (outcome.cacheTtl) {
        setCached(dtddCache, cacheKey, outcome.body, outcome.cacheTtl);
      }
      res.status(outcome.status).json(outcome.body);
    } catch (err) {
      res.status(502).json({
        configured: true,
        matched: false,
        matchMethod: 'none',
        topics: [],
        checkedAt: Date.now(),
        error: err instanceof Error ? err.message : 'Failed to reach DoesTheDogDie.',
      });
    } finally {
      dtddInflight.delete(cacheKey);
    }
  });

  app.get('/api/tmdb/*', async (req: Request, res: Response) => {
    const key = getTmdbKey();
    if (!key) {
      res.status(503).json({
        error: 'TMDB_API_KEY is not configured in server secrets.',
        code: 'TMDB_NOT_CONFIGURED',
      });
      return;
    }

    const subPath = (req.params as Record<string, string>)[0] || '';
    if (!/^[a-zA-Z0-9/_-]+$/.test(subPath) || subPath.includes('..')) {
      res.status(400).json({ error: 'Invalid TMDB path.' });
      return;
    }

    const queryCopy: Record<string, unknown> = { ...req.query };
    const { url, headers } = buildTmdbRequest(subPath, queryCopy);
    const cacheKey = `${subPath}?${new URLSearchParams(
      Object.entries(queryCopy).map(([k, v]) => [k, String(v ?? '')])
    ).toString()}`;

    const cached = getCached<unknown>(tmdbCache, cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const resp = await fetch(url, { headers });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        res.status(resp.status).json({
          error: (data as { status_message?: string }).status_message || `TMDB returned HTTP ${resp.status}.`,
          code: resp.status === 401 ? 'TMDB_INVALID_KEY' : 'TMDB_ERROR',
        });
        return;
      }
      setCached(tmdbCache, cacheKey, data, 5 * 60 * 1000);
      res.json(data);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to reach TMDB.',
        code: 'TMDB_NETWORK_ERROR',
      });
    }
  });

  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(
        express.static(distPath, {
          index: false,
          maxAge: '7d',
        })
      );
      app.get('*', (_req: Request, res: Response) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ccwi server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
