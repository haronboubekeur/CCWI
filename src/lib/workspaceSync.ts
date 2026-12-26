import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  CustomList,
  DiaryLog,
  MediaProgress,
  SafetyOverride,
  UserProfileMeta,
  WatchlistItem,
  WatchRoomState,
  WorkspaceSettings,
  WorkspaceState,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';
import { createDefaultSettings, createEmptyWorkspace, sanitizeId, upgradeServersWithBestDefaults } from './safety';

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const DEFAULT_PROFILES: UserProfileMeta[] = [
  {
    id: 'chelsea',
    name: 'Chelsea',
    tagline: 'Cozy favorites & safe picks',
    avatarEmoji: '🎀',
    accentColor: '#d9468f',
  },
  {
    id: 'haron',
    name: 'Haron',
    tagline: 'Late-night queue & reviews',
    avatarEmoji: '🎬',
    accentColor: '#8b5cf6',
  },
];

export function getWorkspaceBasePath(uid: string, profileId = 'chelsea'): string {
  const clean = sanitizeId(profileId || 'chelsea');
  return clean === 'chelsea' ? `workspaces/${uid}` : `workspaces/${uid}/profiles/${clean}`;
}

export async function loadProfilesMetaFromFirestore(uid: string): Promise<UserProfileMeta[]> {
  try {
    const snap = await getDocs(collection(db, `workspaces/${uid}/profiles`));
    const loaded = new Map<string, UserProfileMeta>();
    DEFAULT_PROFILES.forEach((p) => loaded.set(p.id, { ...p }));
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const id = sanitizeId(String(d.profileId || docSnap.id));
      loaded.set(id, {
        id,
        name: String(d.name || id).slice(0, 40),
        tagline: String(d.tagline || '').slice(0, 80),
        avatarEmoji: String(d.avatarEmoji || '🎀').slice(0, 16),
        accentColor: String(d.accentColor || '#d9468f').slice(0, 20),
      });
    });
    return Array.from(loaded.values());
  } catch {
    return DEFAULT_PROFILES.map((p) => ({ ...p }));
  }
}

export async function saveProfileMetaToFirestore(uid: string, profile: UserProfileMeta): Promise<void> {
  const id = sanitizeId(profile.id);
  const path = `workspaces/${uid}/profiles/${id}`;
  try {
    await setDoc(doc(db, `workspaces/${uid}/profiles`, id), {
      ownerUid: uid,
      profileId: id,
      name: (profile.name || id).slice(0, 40),
      tagline: (profile.tagline || '').slice(0, 80),
      avatarEmoji: (profile.avatarEmoji || '🎀').slice(0, 16),
      accentColor: (profile.accentColor || '#d9468f').slice(0, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadProfileWatchlistKeys(uid: string, profileId: string): Promise<string[]> {
  const basePath = getWorkspaceBasePath(uid, profileId);
  try {
    const snap = await getDocs(collection(db, `${basePath}/watchlist`));
    const keys: string[] = [];
    snap.forEach((docSnap) => keys.push(docSnap.id));
    return keys;
  } catch {
    return [];
  }
}

export async function loadWorkspaceFromFirestore(uid: string, profileId = 'chelsea'): Promise<WorkspaceState> {
  const result = createEmptyWorkspace();
  const basePath = getWorkspaceBasePath(uid, profileId);

  // Load settings
  try {
    const settingsSnap = await getDoc(doc(db, `${basePath}/meta`, 'settings'));
    if (settingsSnap.exists()) {
      const d = settingsSnap.data();
      const defaults = createDefaultSettings();
      result.settings = {
        theme: d.theme === 'dark' ? 'dark' : 'light',
        autoSave: Boolean(d.autoSave),
        minVoteThreshold: Number(d.minVoteThreshold) || 3,
        displayName: String(d.displayName || defaults.displayName),
        categoryRules: safeJsonParse(d.categoryRulesJson, defaults.categoryRules),
        servers: upgradeServersWithBestDefaults(safeJsonParse(d.serversJson, defaults.servers)),
        serverStats: safeJsonParse(d.serverStatsJson, defaults.serverStats),
        fourFavorites: safeJsonParse(d.fourFavoritesJson, defaults.fourFavorites),
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `${basePath}/meta/settings`);
  }

  // Load bounded collections in parallel
  const [watchlistSnap, diarySnap, listsSnap, progressSnap, overridesSnap] = await Promise.all([
    getDocs(collection(db, `${basePath}/watchlist`)).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, `${basePath}/watchlist`)
    ),
    getDocs(collection(db, `${basePath}/diary`)).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, `${basePath}/diary`)
    ),
    getDocs(collection(db, `${basePath}/lists`)).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, `${basePath}/lists`)
    ),
    getDocs(collection(db, `${basePath}/progress`)).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, `${basePath}/progress`)
    ),
    getDocs(collection(db, `${basePath}/overrides`)).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, `${basePath}/overrides`)
    ),
  ]);

  watchlistSnap.forEach((docSnap) => {
    const d = docSnap.data();
    const item: WatchlistItem = {
      mediaKey: String(d.mediaKey || docSnap.id),
      tmdbId: Number(d.tmdbId),
      imdbId: String(d.imdbId || ''),
      mediaType: d.mediaType === 'tv' ? 'tv' : 'movie',
      title: String(d.title || 'Untitled'),
      posterPath: String(d.posterPath || ''),
      backdropPath: String(d.backdropPath || ''),
      releaseYear: String(d.releaseYear || ''),
      rating: Number(d.rating || 0),
      runtime: Number(d.runtime || 0),
      genres: safeJsonParse(d.genresJson, []),
      providers: safeJsonParse(d.providersJson, []),
      safetyStatus: (['safe', 'warn', 'blocked', 'unknown'].includes(d.safetyStatus)
        ? d.safetyStatus
        : 'unknown') as WatchlistItem['safetyStatus'],
      priorityPinned: Boolean(d.priorityPinned),
      note: String(d.note || ''),
      addedAt: String(d.addedAt || new Date().toISOString()),
    };
    result.watchlist[item.mediaKey] = item;
  });

  diarySnap.forEach((docSnap) => {
    const d = docSnap.data();
    const log: DiaryLog = {
      logId: String(d.logId || docSnap.id),
      mediaKey: String(d.mediaKey),
      tmdbId: Number(d.tmdbId),
      mediaType: d.mediaType === 'tv' ? 'tv' : 'movie',
      title: String(d.title || 'Untitled'),
      posterPath: String(d.posterPath || ''),
      releaseYear: String(d.releaseYear || ''),
      runtime: Number(d.runtime || 0),
      genres: safeJsonParse(d.genresJson, []),
      watchDate: String(d.watchDate || new Date().toISOString().slice(0, 10)),
      isRewatch: Boolean(d.isRewatch),
      starRating: Number(d.starRating || 0),
      sentiment: (['', 'loved', 'meh', 'skip'].includes(d.sentiment) ? d.sentiment : '') as DiaryLog['sentiment'],
      tags: safeJsonParse(d.tagsJson, []),
      review: String(d.review || ''),
      hasSpoilers: Boolean(d.hasSpoilers),
      scope: (['movie', 'season', 'show'].includes(d.scope) ? d.scope : 'movie') as DiaryLog['scope'],
      seasonNumber: Number(d.seasonNumber || 0),
      completed: Boolean(d.completed),
    };
    result.diary[log.logId] = log;
  });

  listsSnap.forEach((docSnap) => {
    const d = docSnap.data();
    const list: CustomList = {
      listId: String(d.listId || docSnap.id),
      name: String(d.name || 'Untitled List'),
      description: String(d.description || ''),
      isRanked: Boolean(d.isRanked),
      items: safeJsonParse(d.itemsJson, []),
      createdAt: String(d.createdAt || new Date().toISOString()),
    };
    result.lists[list.listId] = list;
  });

  progressSnap.forEach((docSnap) => {
    const d = docSnap.data();
    const prog: MediaProgress = {
      mediaKey: String(d.mediaKey || docSnap.id),
      tmdbId: Number(d.tmdbId),
      mediaType: d.mediaType === 'tv' ? 'tv' : 'movie',
      title: String(d.title || 'Untitled'),
      posterPath: String(d.posterPath || ''),
      backdropPath: String(d.backdropPath || ''),
      seasonNumber: Number(d.seasonNumber || 1),
      episodeNumber: Number(d.episodeNumber || 1),
      episodeTitle: String(d.episodeTitle || ''),
      progressSeconds: Number(d.progressSeconds || 0),
      durationSeconds: Number(d.durationSeconds || 0),
      watchedEpisodes: safeJsonParse(d.watchedEpisodesJson, []),
      lastWatchedAt: String(d.lastWatchedAt || new Date().toISOString()),
    };
    result.progress[prog.mediaKey] = prog;
  });

  overridesSnap.forEach((docSnap) => {
    const d = docSnap.data();
    const ov: SafetyOverride = {
      mediaKey: String(d.mediaKey || docSnap.id),
      overrideStatus: (['', 'safe', 'warn', 'blocked'].includes(d.overrideStatus)
        ? d.overrideStatus
        : '') as SafetyOverride['overrideStatus'],
      note: String(d.note || ''),
      skips: safeJsonParse(d.skipsJson, []),
    };
    result.overrides[ov.mediaKey] = ov;
  });

  void limit;
  return result;
}

function serializeSettings(uid: string, s: WorkspaceSettings) {
  return {
    ownerUid: uid,
    theme: s.theme,
    autoSave: Boolean(s.autoSave),
    minVoteThreshold: Math.max(1, Math.min(50, Number(s.minVoteThreshold) || 3)),
    displayName: (s.displayName || 'Shared Cinema').slice(0, 80),
    categoryRulesJson: JSON.stringify(s.categoryRules || {}).slice(0, 19500),
    serversJson: JSON.stringify(s.servers || []).slice(0, 19500),
    serverStatsJson: JSON.stringify(s.serverStats || {}).slice(0, 19500),
    fourFavoritesJson: JSON.stringify(s.fourFavorites || []).slice(0, 11500),
    updatedAt: serverTimestamp(),
  };
}

function serializeWatchlist(uid: string, item: WatchlistItem) {
  return {
    ownerUid: uid,
    mediaKey: sanitizeId(item.mediaKey),
    tmdbId: Number(item.tmdbId),
    imdbId: (item.imdbId || '').slice(0, 32),
    mediaType: item.mediaType,
    title: (item.title || 'Untitled').slice(0, 300),
    posterPath: (item.posterPath || '').slice(0, 300),
    backdropPath: (item.backdropPath || '').slice(0, 300),
    releaseYear: (item.releaseYear || '').slice(0, 16),
    rating: Math.max(0, Math.min(10, Number(item.rating || 0))),
    runtime: Math.max(0, Math.min(2000, Number(item.runtime || 0))),
    genresJson: JSON.stringify(item.genres || []).slice(0, 1950),
    providersJson: JSON.stringify(item.providers || []).slice(0, 3950),
    safetyStatus: item.safetyStatus || 'unknown',
    priorityPinned: Boolean(item.priorityPinned),
    note: (item.note || '').slice(0, 600),
    addedAt: (item.addedAt || new Date().toISOString()).slice(0, 64),
    updatedAt: serverTimestamp(),
  };
}

function serializeDiary(uid: string, log: DiaryLog) {
  return {
    ownerUid: uid,
    logId: sanitizeId(log.logId),
    mediaKey: sanitizeId(log.mediaKey),
    tmdbId: Number(log.tmdbId),
    mediaType: log.mediaType,
    title: (log.title || 'Untitled').slice(0, 300),
    posterPath: (log.posterPath || '').slice(0, 300),
    releaseYear: (log.releaseYear || '').slice(0, 16),
    runtime: Math.max(0, Math.min(20000, Number(log.runtime || 0))),
    genresJson: JSON.stringify(log.genres || []).slice(0, 1950),
    watchDate: (log.watchDate || new Date().toISOString().slice(0, 10)).slice(0, 32),
    isRewatch: Boolean(log.isRewatch),
    starRating: Math.max(0, Math.min(5, Number(log.starRating || 0))),
    sentiment: log.sentiment || '',
    tagsJson: JSON.stringify(log.tags || []).slice(0, 1450),
    review: (log.review || '').slice(0, 4000),
    hasSpoilers: Boolean(log.hasSpoilers),
    scope: log.scope || 'movie',
    seasonNumber: Math.max(0, Math.min(200, Number(log.seasonNumber || 0))),
    completed: Boolean(log.completed),
    updatedAt: serverTimestamp(),
  };
}

function serializeList(uid: string, list: CustomList) {
  return {
    ownerUid: uid,
    listId: sanitizeId(list.listId),
    name: (list.name || 'Untitled List').slice(0, 120),
    description: (list.description || '').slice(0, 600),
    isRanked: Boolean(list.isRanked),
    itemsJson: JSON.stringify(list.items || []).slice(0, 59500),
    createdAt: (list.createdAt || new Date().toISOString()).slice(0, 64),
    updatedAt: serverTimestamp(),
  };
}

function serializeProgress(uid: string, prog: MediaProgress) {
  return {
    ownerUid: uid,
    mediaKey: sanitizeId(prog.mediaKey),
    tmdbId: Number(prog.tmdbId),
    mediaType: prog.mediaType,
    title: (prog.title || 'Untitled').slice(0, 300),
    posterPath: (prog.posterPath || '').slice(0, 300),
    backdropPath: (prog.backdropPath || '').slice(0, 300),
    seasonNumber: Math.max(0, Math.min(200, Number(prog.seasonNumber || 1))),
    episodeNumber: Math.max(0, Math.min(2000, Number(prog.episodeNumber || 1))),
    episodeTitle: (prog.episodeTitle || '').slice(0, 200),
    progressSeconds: Math.max(0, Math.min(86400, Number(prog.progressSeconds || 0))),
    durationSeconds: Math.max(0, Math.min(86400, Number(prog.durationSeconds || 0))),
    watchedEpisodesJson: JSON.stringify(prog.watchedEpisodes || []).slice(0, 39500),
    lastWatchedAt: (prog.lastWatchedAt || new Date().toISOString()).slice(0, 64),
    updatedAt: serverTimestamp(),
  };
}

function serializeOverride(uid: string, ov: SafetyOverride) {
  return {
    ownerUid: uid,
    mediaKey: sanitizeId(ov.mediaKey),
    overrideStatus: ov.overrideStatus || '',
    note: (ov.note || '').slice(0, 600),
    skipsJson: JSON.stringify(ov.skips || []).slice(0, 19500),
    updatedAt: serverTimestamp(),
  };
}

export async function saveWorkspaceDiff(
  uid: string,
  prev: WorkspaceState,
  next: WorkspaceState,
  profileId = 'chelsea'
): Promise<void> {
  const basePath = getWorkspaceBasePath(uid, profileId);
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  if (JSON.stringify(prev.settings) !== JSON.stringify(next.settings)) {
    ops.push((batch) =>
      batch.set(doc(db, `${basePath}/meta`, 'settings'), serializeSettings(uid, next.settings))
    );
  }

  // Diff record maps helper
  const diffRecord = <T>(
    prevMap: Record<string, T>,
    nextMap: Record<string, T>,
    subCol: string,
    serialize: (u: string, item: T) => Record<string, unknown>
  ) => {
    for (const [key, val] of Object.entries(nextMap)) {
      if (JSON.stringify(prevMap[key]) !== JSON.stringify(val)) {
        const cleanKey = sanitizeId(key);
        ops.push((batch) => batch.set(doc(db, `${basePath}/${subCol}`, cleanKey), serialize(uid, val)));
      }
    }
    for (const key of Object.keys(prevMap)) {
      if (!(key in nextMap)) {
        const cleanKey = sanitizeId(key);
        ops.push((batch) => batch.delete(doc(db, `${basePath}/${subCol}`, cleanKey)));
      }
    }
  };

  diffRecord(prev.watchlist, next.watchlist, 'watchlist', serializeWatchlist);
  diffRecord(prev.diary, next.diary, 'diary', serializeDiary);
  diffRecord(prev.lists, next.lists, 'lists', serializeList);
  diffRecord(prev.progress, next.progress, 'progress', serializeProgress);
  diffRecord(prev.overrides, next.overrides, 'overrides', serializeOverride);

  // Commit in chunks of 400 (Firestore batch limit is 500)
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + 400)) {
      op(batch);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, basePath);
    }
  }
}

// ---------- Watch Together (Link Watch Time) Real-Time Sync ----------

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'CCWI';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export async function createOrUpdateWatchRoom(room: WatchRoomState): Promise<void> {
  const code = room.roomCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
  const path = `watchRooms/${code}`;
  try {
    await setDoc(doc(db, 'watchRooms', code), {
      roomCode: code,
      hostUid: sanitizeId(room.hostUid),
      mediaKey: sanitizeId(room.mediaKey),
      mediaType: room.mediaType,
      tmdbId: Number(room.tmdbId),
      title: (room.title || 'Untitled').slice(0, 300),
      seasonNumber: Math.max(0, Math.min(200, Number(room.seasonNumber || 1))),
      episodeNumber: Math.max(0, Math.min(2000, Number(room.episodeNumber || 1))),
      serverId: (room.serverId || '').slice(0, 80),
      isPlaying: Boolean(room.isPlaying),
      positionSeconds: Math.max(0, Math.min(86400, Number(room.positionSeconds || 0))),
      anchorTimestampMs: Date.now(),
      lastActionBy: (room.lastActionBy || '').slice(0, 128),
      lastActionLabel: (room.lastActionLabel || '').slice(0, 160),
      participantCount: Math.max(1, Math.min(50, Number(room.participantCount || 1))),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function patchWatchRoom(
  roomCode: string,
  patch: Partial<Omit<WatchRoomState, 'roomCode' | 'hostUid'>>
): Promise<void> {
  const code = roomCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
  const path = `watchRooms/${code}`;
  try {
    await updateDoc(doc(db, 'watchRooms', code), {
      ...patch,
      anchorTimestampMs: patch.anchorTimestampMs ?? Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function getWatchRoomOnce(roomCode: string): Promise<WatchRoomState | null> {
  const code = roomCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
  if (code.length < 4) return null;
  const path = `watchRooms/${code}`;
  try {
    const snap = await getDoc(doc(db, 'watchRooms', code));
    if (!snap.exists()) return null;
    return snap.data() as WatchRoomState;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export function subscribeWatchRoom(
  roomCode: string,
  onData: (room: WatchRoomState | null) => void,
  onErr?: (err: unknown) => void
): () => void {
  const code = roomCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
  const path = `watchRooms/${code}`;
  return onSnapshot(
    doc(db, 'watchRooms', code),
    (snap) => {
      onData(snap.exists() ? (snap.data() as WatchRoomState) : null);
    },
    (err) => {
      if (onErr) onErr(err);
      else handleFirestoreError(err, OperationType.GET, path);
    }
  );
}

export async function deleteWatchRoom(roomCode: string): Promise<void> {
  const code = roomCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
  try {
    await deleteDoc(doc(db, 'watchRooms', code));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `watchRooms/${code}`);
  }
}
