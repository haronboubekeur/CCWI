import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, signInWithPopup, signOut as fbSignOut, User } from 'firebase/auth';
import {
  CustomList,
  CustomListItemRef,
  DiaryLog,
  DtddCatalogTopic,
  DtddLookupResult,
  FavoriteSlot,
  HealthStatus,
  MediaDetail,
  MediaProgress,
  MediaSummary,
  MediaType,
  SafetyEvaluation,
  SafetyOverride,
  SkipTimestamp,
  UserProfileMeta,
  WatchlistItem,
  WatchRoomState,
  WorkspaceSettings,
  WorkspaceState,
} from '../types';
import { fetchDtddLookup, fetchDtddTopics, fetchHealth, fetchImdbIdQuick } from '../lib/api';
import { auth, googleProvider, testConnection } from '../lib/firebase';
import {
  createEmptyWorkspace,
  DEFAULT_DTDD_TOPICS,
  evaluateSafety,
  makeMediaKey,
  TMDB_GENRES,
  upgradeServersWithBestDefaults,
} from '../lib/safety';
import { buildTasteProfile, TasteProfile } from '../lib/recommender';
import {
  createOrUpdateWatchRoom,
  DEFAULT_PROFILES,
  deleteWatchRoom,
  generateRoomCode,
  getWatchRoomOnce,
  loadProfilesMetaFromFirestore,
  loadProfileWatchlistKeys,
  loadWorkspaceFromFirestore,
  patchWatchRoom,
  saveProfileMetaToFirestore,
  saveWorkspaceDiff,
  subscribeWatchRoom,
} from '../lib/workspaceSync';

const DRAFT_STORAGE_KEY = 'ccwi_unsaved_draft_v1';
const LOCAL_THEME_KEY = 'ccwi_theme_pref';
const LOCAL_PROFILES_KEY = 'ccwi_profiles_v1';
const LOCAL_ACTIVE_PROFILE_KEY = 'ccwi_active_profile_v1';
const LOCAL_LITE_MODE_KEY = 'ccwi_lite_mode_v1';

function detectTvOrConsole(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Xbox|PlayStation|SmartTV|Tizen|Web0S|BRAVIA|AFT|CrKey|Nintendo/i.test(navigator.userAgent || '');
}

interface UndoAction {
  id: string;
  message: string;
  restore: () => void;
}

interface CompletionPrompt {
  mediaKey: string;
  title: string;
}

interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
}

interface AppContextValue {
  user: User | null;
  authReady: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  workspaceLoaded: boolean;

  health: HealthStatus;
  refreshHealth: () => Promise<void>;
  dtddTopics: DtddCatalogTopic[];

  workspace: WorkspaceState;
  isDirty: boolean;
  dirtyCount: number;
  hasRecoverableDraft: boolean;
  recoverDraft: () => void;
  discardRecoverableDraft: () => void;
  isSaving: boolean;
  lastSavedAt: string | null;
  saveError: string | null;
  saveNow: () => Promise<void>;
  discardChanges: () => void;

  theme: 'light' | 'dark';
  toggleTheme: () => void;

  // Xbox / TV Lite Performance Mode
  liteMode: boolean;
  toggleLiteMode: () => void;

  // Multi-profile (Chelsea & Haron)
  profiles: UserProfileMeta[];
  activeProfileId: string;
  activeProfile: UserProfileMeta;
  profilePickerOpen: boolean;
  setProfilePickerOpen: (open: boolean) => void;
  switchProfile: (profileId: string) => Promise<void>;
  updateProfileMeta: (profileId: string, patch: Partial<Omit<UserProfileMeta, 'id'>>) => Promise<void>;
  otherWatchlistKeys: Set<string>;
  otherProfileName: string;

  // Safety & DTDD
  dtddCache: Record<string, DtddLookupResult>;
  tasteProfile: TasteProfile;
  ensureDtddLookup: (item: {
    mediaKey: string;
    tmdbId: number;
    mediaType: MediaType;
    title: string;
    releaseYear?: string;
    imdbId?: string;
    priority?: boolean;
    force?: boolean;
  }) => Promise<DtddLookupResult | undefined>;
  getSafety: (mediaKey: string) => SafetyEvaluation;
  getDtddLookup: (mediaKey: string) => DtddLookupResult | undefined;

  // Watchlist
  isInWatchlist: (mediaKey: string) => boolean;
  toggleWatchlist: (item: MediaSummary | MediaDetail) => void;
  updateWatchlistItem: (mediaKey: string, patch: Partial<Pick<WatchlistItem, 'priorityPinned' | 'note'>>) => void;
  removeFromWatchlist: (mediaKey: string) => void;
  bulkRemoveFromWatchlist: (mediaKeys: string[]) => void;

  // Diary
  addDiaryLog: (log: Omit<DiaryLog, 'logId'> & { logId?: string }) => void;
  deleteDiaryLog: (logId: string) => void;
  completionPrompt: CompletionPrompt | null;
  dismissCompletionPrompt: () => void;
  confirmRemoveCompleted: () => void;

  // Custom Lists
  createList: (name: string, description: string, isRanked: boolean, initialItems?: CustomListItemRef[]) => string;
  updateList: (listId: string, patch: Partial<Pick<CustomList, 'name' | 'description' | 'isRanked' | 'items'>>) => void;
  deleteList: (listId: string) => void;
  addItemToList: (listId: string, item: CustomListItemRef) => void;
  addItemsToList: (listId: string, items: CustomListItemRef[]) => void;
  removeItemFromList: (listId: string, mediaKey: string) => void;

  // Progress / Continue Watching
  saveProgress: (prog: MediaProgress) => void;
  toggleEpisodeWatched: (params: {
    mediaKey: string;
    tmdbId: number;
    title: string;
    posterPath: string;
    backdropPath: string;
    seasonNumber: number;
    episodeNumber: number;
    episodeTitle?: string;
  }) => void;
  isEpisodeWatched: (mediaKey: string, seasonNumber: number, episodeNumber: number) => boolean;

  // Overrides & Custom Skips
  setSafetyOverride: (mediaKey: string, overrideStatus: SafetyOverride['overrideStatus'], note: string) => void;
  addSkipTimestamp: (mediaKey: string, skip: Omit<SkipTimestamp, 'id'>) => void;
  removeSkipTimestamp: (mediaKey: string, skipId: string) => void;

  // Settings & Stats helpers
  updateSettings: (patch: Partial<WorkspaceSettings>) => void;
  recordServerAttempt: (serverId: string, success: boolean, latencyMs: number) => void;
  setFourFavorites: (slots: FavoriteSlot[]) => void;

  // JSON Backup
  exportJson: () => void;
  importJson: (jsonText: string) => { ok: boolean; error?: string };

  // Watch Together (Link Watch Time)
  activeRoom: WatchRoomState | null;
  roomError: string | null;
  startWatchRoom: (params: {
    mediaKey: string;
    mediaType: MediaType;
    tmdbId: number;
    title: string;
    seasonNumber: number;
    episodeNumber: number;
    serverId: string;
    positionSeconds: number;
  }) => Promise<string | null>;
  joinWatchRoom: (roomCode: string) => Promise<WatchRoomState | null>;
  leaveWatchRoom: () => Promise<void>;
  pushRoomUpdate: (patch: Partial<Omit<WatchRoomState, 'roomCode' | 'hostUid'>>) => Promise<void>;

  // Toasts & Undo
  undoAction: UndoAction | null;
  triggerUndo: () => void;
  dismissUndo: () => void;
  toasts: ToastMessage[];
  pushToast: (text: string, tone?: ToastMessage['tone']) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function countDiffs(a: WorkspaceState, b: WorkspaceState): number {
  let count = 0;
  if (JSON.stringify(a.settings) !== JSON.stringify(b.settings)) count += 1;
  const countMap = (m1: Record<string, unknown>, m2: Record<string, unknown>) => {
    const keys = new Set([...Object.keys(m1), ...Object.keys(m2)]);
    for (const k of keys) {
      if (JSON.stringify(m1[k]) !== JSON.stringify(m2[k])) count += 1;
    }
  };
  countMap(a.watchlist, b.watchlist);
  countMap(a.diary, b.diary);
  countMap(a.lists, b.lists);
  countMap(a.progress, b.progress);
  countMap(a.overrides, b.overrides);
  return count;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [workspaceLoaded, setWorkspaceLoaded] = useState(false);

  const [health, setHealth] = useState<HealthStatus>({
    ok: true,
    tmdbConfigured: true,
    dtddConfigured: true,
    cacheEntries: 0,
  });
  const [dtddTopics, setDtddTopics] = useState<DtddCatalogTopic[]>(DEFAULT_DTDD_TOPICS);

  const [profiles, setProfiles] = useState<UserProfileMeta[]>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_PROFILES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as UserProfileMeta[];
        if (Array.isArray(parsed) && parsed.length >= 2) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_PROFILES;
  });

  const [activeProfileId, setActiveProfileId] = useState<string>(() => {
    return localStorage.getItem(LOCAL_ACTIVE_PROFILE_KEY) || 'chelsea';
  });
  const activeProfileIdRef = useRef<string>(activeProfileId);
  useEffect(() => {
    activeProfileIdRef.current = activeProfileId;
  }, [activeProfileId]);

  const [profilePickerOpen, setProfilePickerOpen] = useState<boolean>(true);
  const [otherWatchlistKeys, setOtherWatchlistKeys] = useState<Set<string>>(new Set());

  const [liteMode, setLiteMode] = useState<boolean>(() => {
    const saved = localStorage.getItem(LOCAL_LITE_MODE_KEY);
    if (saved === '1') return true;
    if (saved === '0') return false;
    return detectTvOrConsole();
  });

  const [committed, setCommitted] = useState<WorkspaceState>(() => {
    const ws = createEmptyWorkspace();
    const savedTheme = localStorage.getItem(LOCAL_THEME_KEY);
    if (savedTheme === 'dark' || savedTheme === 'light') ws.settings.theme = savedTheme;
    return ws;
  });
  const [workspace, setWorkspace] = useState<WorkspaceState>(() => {
    const ws = createEmptyWorkspace();
    const savedTheme = localStorage.getItem(LOCAL_THEME_KEY);
    if (savedTheme === 'dark' || savedTheme === 'light') ws.settings.theme = savedTheme;
    return ws;
  });
  const workspaceRef = useRef<WorkspaceState>(workspace);
  useEffect(() => {
    workspaceRef.current = workspace;
  }, [workspace]);

  const profilesRef = useRef<UserProfileMeta[]>(profiles);
  useEffect(() => {
    profilesRef.current = profiles;
  }, [profiles]);

  const [hasRecoverableDraft, setHasRecoverableDraft] = useState(false);
  const recoverableDraftRef = useRef<WorkspaceState | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [dtddCache, setDtddCache] = useState<Record<string, DtddLookupResult>>({});
  const dtddCacheRef = useRef<Record<string, DtddLookupResult>>({});
  const inflightDtddRef = useRef<Set<string>>(new Set());
  const bgQueueRef = useRef<Array<() => Promise<void>>>([]);
  const bgActiveRef = useRef<number>(0);
  const tmdbConfiguredRef = useRef<boolean>(true);
  const topicsRefreshedRef = useRef<boolean>(false);

  useEffect(() => {
    dtddCacheRef.current = dtddCache;
  }, [dtddCache]);

  useEffect(() => {
    tmdbConfiguredRef.current = health.tmdbConfigured;
  }, [health.tmdbConfigured]);

  const [undoAction, setUndoAction] = useState<UndoAction | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const [completionPrompt, setCompletionPrompt] = useState<CompletionPrompt | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Watch Together state
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [activeRoom, setActiveRoom] = useState<WatchRoomState | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const showUndo = useCallback((message: string, restore: () => void) => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setUndoAction({ id: String(Date.now()), message, restore });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoAction(null);
    }, 7000);
  }, []);

  const triggerUndo = useCallback(() => {
    if (!undoAction) return;
    undoAction.restore();
    setUndoAction(null);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    pushToast('Restored.', 'success');
  }, [undoAction, pushToast]);

  const dismissUndo = useCallback(() => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setUndoAction(null);
  }, []);

  // Theme application
  useEffect(() => {
    const isDark = workspace.settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    localStorage.setItem(LOCAL_THEME_KEY, workspace.settings.theme);
  }, [workspace.settings.theme]);

  // Xbox / TV Lite Mode application (strips backdrop-blur & heavy transitions)
  useEffect(() => {
    document.documentElement.classList.toggle('lite-mode', liteMode);
    localStorage.setItem(LOCAL_LITE_MODE_KEY, liteMode ? '1' : '0');
  }, [liteMode]);

  const toggleLiteMode = useCallback(() => {
    setLiteMode((prev) => !prev);
  }, []);

  const getDraftKey = useCallback(
    (uid: string | null, profileId: string) =>
      uid ? `${DRAFT_STORAGE_KEY}_${uid}_${profileId}` : `${DRAFT_STORAGE_KEY}_local_${profileId}`,
    []
  );

  const loadLocalProfileState = useCallback((profileId: string): WorkspaceState => {
    const rawDraft = localStorage.getItem(`${DRAFT_STORAGE_KEY}_local_${profileId}`);
    if (rawDraft) {
      try {
        const parsed = JSON.parse(rawDraft) as { state: WorkspaceState };
        if (parsed?.state) {
          return {
            ...parsed.state,
            settings: {
              ...parsed.state.settings,
              servers: upgradeServersWithBestDefaults(parsed.state.settings?.servers || []),
            },
          };
        }
      } catch {
        // ignore
      }
    }
    const ws = createEmptyWorkspace();
    const savedTheme = localStorage.getItem(LOCAL_THEME_KEY);
    if (savedTheme === 'dark' || savedTheme === 'light') ws.settings.theme = savedTheme;
    return ws;
  }, []);

  const hydrateProfile = useCallback(
    async (fbUser: User | null, targetProfileId: string) => {
      if (fbUser) {
        const otherId = targetProfileId === 'chelsea' ? 'haron' : 'chelsea';
        const [loaded, otherKeys] = await Promise.all([
          loadWorkspaceFromFirestore(fbUser.uid, targetProfileId),
          loadProfileWatchlistKeys(fbUser.uid, otherId),
        ]);
        setCommitted(loaded);
        setWorkspace(loaded);
        setOtherWatchlistKeys(new Set(otherKeys));
        setWorkspaceLoaded(true);

        const draftKey = getDraftKey(fbUser.uid, targetProfileId);
        const rawDraft = localStorage.getItem(draftKey);
        if (rawDraft) {
          try {
            const parsed = JSON.parse(rawDraft) as { state: WorkspaceState; savedAt: string };
            if (parsed?.state && countDiffs(loaded, parsed.state) > 0) {
              recoverableDraftRef.current = parsed.state;
              setHasRecoverableDraft(true);
            } else {
              setHasRecoverableDraft(false);
              recoverableDraftRef.current = null;
            }
          } catch {
            localStorage.removeItem(draftKey);
          }
        } else {
          setHasRecoverableDraft(false);
          recoverableDraftRef.current = null;
        }
      } else {
        const localWs = loadLocalProfileState(targetProfileId);
        const otherId = targetProfileId === 'chelsea' ? 'haron' : 'chelsea';
        const otherLocal = loadLocalProfileState(otherId);
        setCommitted(localWs);
        setWorkspace(localWs);
        setOtherWatchlistKeys(new Set(Object.keys(otherLocal.watchlist)));
        setWorkspaceLoaded(true);
      }
    },
    [getDraftKey, loadLocalProfileState]
  );

  // Boot health & DTDD catalog & Firebase connection check
  const refreshHealth = useCallback(async () => {
    try {
      const h = await fetchHealth();
      setHealth(h);
    } catch {
      // Keep UI usable even if health check briefly fails
    }
  }, []);

  useEffect(() => {
    testConnection();
    refreshHealth();
    fetchDtddTopics().then((topics) => {
      if (topics.length > 0) setDtddTopics(topics);
    });
  }, [refreshHealth]);

  // Auth listener & workspace hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          const loadedProfiles = await loadProfilesMetaFromFirestore(nextUser.uid);
          setProfiles(loadedProfiles);
          localStorage.setItem(LOCAL_PROFILES_KEY, JSON.stringify(loadedProfiles));
          await hydrateProfile(nextUser, activeProfileIdRef.current);
        } catch (err) {
          setSaveError(err instanceof Error ? err.message : 'Could not load cloud library.');
          setWorkspaceLoaded(true);
        }
      } else {
        setActiveRoomCode(null);
        setActiveRoom(null);
        await hydrateProfile(null, activeProfileIdRef.current);
      }
    });
    return unsub;
  }, [hydrateProfile]);

  const dirtyCount = useMemo(() => countDiffs(committed, workspace), [committed, workspace]);
  const isDirty = dirtyCount > 0;

  // Persist local draft whenever dirty (draft recovery safety net)
  useEffect(() => {
    if (!workspaceLoaded) return;
    const key = getDraftKey(user ? user.uid : null, activeProfileId);
    if (isDirty) {
      try {
        localStorage.setItem(key, JSON.stringify({ state: workspace, savedAt: new Date().toISOString() }));
      } catch {
        // Ignore storage quota errors
      }
    } else if (user && !hasRecoverableDraft) {
      localStorage.removeItem(key);
    }
  }, [workspace, isDirty, user, activeProfileId, workspaceLoaded, hasRecoverableDraft, getDraftKey]);

  // Warn before closing tab with unsaved changes
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (isDirty && user) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty, user]);

  const saveNow = useCallback(async () => {
    const draftKey = getDraftKey(user ? user.uid : null, activeProfileId);
    if (!user) {
      localStorage.setItem(draftKey, JSON.stringify({ state: workspace, savedAt: new Date().toISOString() }));
      setCommitted(workspace);
      setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      pushToast('Saved locally. Sign in to sync to the cloud.', 'info');
      return;
    }
    if (!isDirty) return;
    setIsSaving(true);
    setSaveError(null);
    const snapshotToCommit = workspace;
    try {
      await saveWorkspaceDiff(user.uid, committed, snapshotToCommit, activeProfileId);
      setCommitted(snapshotToCommit);
      setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      if (workspaceRef.current === snapshotToCommit) {
        localStorage.removeItem(draftKey);
      }
      setHasRecoverableDraft(false);
      recoverableDraftRef.current = null;
      pushToast('Saved to cloud.', 'success');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save changes.');
      pushToast('Could not save changes. Draft kept safely.', 'error');
    } finally {
      setIsSaving(false);
    }
  }, [user, workspace, committed, isDirty, activeProfileId, getDraftKey, pushToast]);

  const switchProfile = useCallback(
    async (profileId: string) => {
      // Save unsaved local draft of current profile before switching
      if (isDirty) {
        const curKey = getDraftKey(user ? user.uid : null, activeProfileId);
        try {
          localStorage.setItem(curKey, JSON.stringify({ state: workspace, savedAt: new Date().toISOString() }));
        } catch {
          // ignore
        }
      }
      setActiveProfileId(profileId);
      activeProfileIdRef.current = profileId;
      localStorage.setItem(LOCAL_ACTIVE_PROFILE_KEY, profileId);
      setWorkspaceLoaded(false);
      setSaveError(null);
      await hydrateProfile(user, profileId);
      setProfilePickerOpen(false);
      const chosen = profiles.find((p) => p.id === profileId);
      pushToast(`Switched to ${chosen?.name || profileId}.`, 'success');
    },
    [isDirty, getDraftKey, user, activeProfileId, workspace, hydrateProfile, profiles, pushToast]
  );

  const updateProfileMeta = useCallback(
    async (profileId: string, patch: Partial<Omit<UserProfileMeta, 'id'>>) => {
      const currentList = profilesRef.current;
      const target = currentList.find((p) => p.id === profileId);
      const updated: UserProfileMeta | null = target ? { ...target, ...patch } : null;
      const nextList = updated
        ? currentList.map((p) => (p.id === profileId ? updated : p))
        : currentList;
      profilesRef.current = nextList;
      setProfiles(nextList);
      try {
        localStorage.setItem(LOCAL_PROFILES_KEY, JSON.stringify(nextList));
      } catch {
        // Ignore storage quota errors
      }
      if (user && updated) {
        try {
          await saveProfileMetaToFirestore(user.uid, updated);
          pushToast('Profile saved.', 'success');
        } catch {
          pushToast('Updated locally; sign in to sync profile.', 'info');
        }
      } else {
        pushToast('Profile updated.', 'success');
      }
    },
    [user, pushToast]
  );

  // Auto-save debounced when enabled
  useEffect(() => {
    if (!workspace.settings.autoSave || !isDirty || !workspaceLoaded || isSaving) return;
    if (!user) return;
    const t = window.setTimeout(() => {
      void saveNow();
    }, 1800);
    return () => window.clearTimeout(t);
  }, [workspace.settings.autoSave, isDirty, workspaceLoaded, isSaving, user, saveNow]);

  const discardChanges = useCallback(() => {
    setWorkspace(committed);
    if (user) localStorage.removeItem(getDraftKey(user.uid, activeProfileId));
    setSaveError(null);
    pushToast('Discarded unsaved changes.', 'info');
  }, [committed, user, activeProfileId, getDraftKey, pushToast]);

  const recoverDraft = useCallback(() => {
    if (!recoverableDraftRef.current) return;
    setWorkspace(recoverableDraftRef.current);
    setHasRecoverableDraft(false);
    recoverableDraftRef.current = null;
    pushToast('Recovered unsaved draft. Click Save to commit.', 'info');
  }, [pushToast]);

  const discardRecoverableDraft = useCallback(() => {
    if (user) localStorage.removeItem(getDraftKey(user.uid, activeProfileId));
    recoverableDraftRef.current = null;
    setHasRecoverableDraft(false);
  }, [user, activeProfileId, getDraftKey]);

  const signIn = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      pushToast('Signed in to your shared cloud library.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Sign-in cancelled.', 'error');
    }
  }, [pushToast]);

  const signOut = useCallback(async () => {
    if (activeRoomCode) {
      setActiveRoomCode(null);
      setActiveRoom(null);
    }
    await fbSignOut(auth);
    pushToast('Signed out.', 'info');
  }, [activeRoomCode, pushToast]);

  // Watch Together live subscription
  useEffect(() => {
    if (!activeRoomCode || !user) return;
    const unsub = subscribeWatchRoom(
      activeRoomCode,
      (room) => {
        if (!room) {
          setActiveRoom(null);
          setActiveRoomCode(null);
          setRoomError('This Watch Together room was closed.');
        } else {
          setActiveRoom(room);
          setRoomError(null);
        }
      },
      (err) => {
        setRoomError(err instanceof Error ? err.message : 'Lost Watch Together connection.');
      }
    );
    return unsub;
  }, [activeRoomCode, user]);

  // ---------- DTDD Safety Engine (Stable ref + 2-slot background queue + instant priority lane) ----------
  const ensureDtddLookup = useCallback(
    async (item: {
      mediaKey: string;
      tmdbId: number;
      mediaType: MediaType;
      title: string;
      releaseYear?: string;
      imdbId?: string;
      priority?: boolean;
      force?: boolean;
    }): Promise<DtddLookupResult | undefined> => {
      if (!item.force && dtddCacheRef.current[item.mediaKey]) {
        return dtddCacheRef.current[item.mediaKey];
      }
      if (!item.force && inflightDtddRef.current.has(item.mediaKey)) {
        return undefined;
      }

      const executeLookup = async (): Promise<DtddLookupResult | undefined> => {
        inflightDtddRef.current.add(item.mediaKey);
        try {
          let imdbId = item.imdbId;
          // Only fetch external_ids immediately for priority lookups; title+year works directly for fast shelves
          if (!imdbId && item.priority && tmdbConfiguredRef.current) {
            imdbId = await fetchImdbIdQuick(item.mediaType, item.tmdbId);
          }
          const res = await fetchDtddLookup({
            imdbId,
            title: item.title,
            year: item.releaseYear,
            priority: item.priority,
            force: item.force,
          });
          // If title+year missed on background and we didn't have imdbId yet, don't retry forever unless priority
          if (!res.rateLimited && !res.error) {
            dtddCacheRef.current = { ...dtddCacheRef.current, [item.mediaKey]: res };
            setDtddCache((prev) => ({ ...prev, [item.mediaKey]: res }));
            if (res.matched && !topicsRefreshedRef.current) {
              topicsRefreshedRef.current = true;
              void fetchDtddTopics().then((topics) => {
                if (topics.length > 0) setDtddTopics(topics);
              });
            }
          } else if (item.priority) {
            return res;
          }
          return res;
        } catch {
          return undefined;
        } finally {
          inflightDtddRef.current.delete(item.mediaKey);
        }
      };

      if (item.priority || item.force) {
        return executeLookup();
      }

      // Throttled background queue (max 2 concurrent, capped queue size to protect DTDD 30 req/min quota)
      if (bgQueueRef.current.length > 24) return undefined;
      return new Promise((resolve) => {
        const pump = () => {
          while (bgActiveRef.current < 2 && bgQueueRef.current.length > 0) {
            const job = bgQueueRef.current.shift()!;
            bgActiveRef.current += 1;
            void job().finally(() => {
              bgActiveRef.current -= 1;
              window.setTimeout(pump, 320);
            });
          }
        };
        bgQueueRef.current.push(async () => {
          const out = await executeLookup();
          resolve(out);
        });
        pump();
      });
    },
    []
  );

  const getDtddLookup = useCallback((mediaKey: string) => dtddCache[mediaKey], [dtddCache]);

  const getSafety = useCallback(
    (mediaKey: string): SafetyEvaluation => {
      return evaluateSafety(
        dtddCache[mediaKey],
        workspace.overrides[mediaKey],
        workspace.settings.categoryRules,
        workspace.settings.minVoteThreshold
      );
    },
    [dtddCache, workspace.overrides, workspace.settings.categoryRules, workspace.settings.minVoteThreshold]
  );

  // ---------- Mutations ----------
  const mutateWorkspace = useCallback((updater: (prev: WorkspaceState) => WorkspaceState) => {
    setWorkspace((prev) => updater(prev));
  }, []);

  const toggleTheme = useCallback(() => {
    mutateWorkspace((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme: prev.settings.theme === 'dark' ? 'light' : 'dark',
      },
    }));
  }, [mutateWorkspace]);

  const isInWatchlist = useCallback(
    (mediaKey: string) => Boolean(workspace.watchlist[mediaKey]),
    [workspace.watchlist]
  );

  const removeFromWatchlist = useCallback(
    (mediaKey: string) => {
      const existingItem = workspace.watchlist[mediaKey];
      if (!existingItem) return;
      mutateWorkspace((prev) => {
        const nextWl = { ...prev.watchlist };
        delete nextWl[mediaKey];
        return { ...prev, watchlist: nextWl };
      });
      showUndo(`Removed "${existingItem.title}" from Watchlist`, () => {
        mutateWorkspace((prev) => ({
          ...prev,
          watchlist: { ...prev.watchlist, [mediaKey]: existingItem },
        }));
      });
    },
    [workspace.watchlist, mutateWorkspace, showUndo]
  );

  const bulkRemoveFromWatchlist = useCallback(
    (mediaKeys: string[]) => {
      const removed: WatchlistItem[] = [];
      for (const k of mediaKeys) {
        const item = workspaceRef.current.watchlist[k];
        if (item) removed.push(item);
      }
      if (removed.length === 0) return;
      const removeSet = new Set(removed.map((r) => r.mediaKey));
      mutateWorkspace((prev) => {
        const nextWl = { ...prev.watchlist };
        for (const k of removeSet) delete nextWl[k];
        return { ...prev, watchlist: nextWl };
      });
      const label =
        removed.length === 1
          ? `Removed "${removed[0].title}" from Watchlist`
          : `Removed ${removed.length} titles from Watchlist`;
      showUndo(label, () => {
        mutateWorkspace((prev) => {
          const nextWl = { ...prev.watchlist };
          for (const item of removed) nextWl[item.mediaKey] = item;
          return { ...prev, watchlist: nextWl };
        });
      });
    },
    [mutateWorkspace, showUndo]
  );

  const toggleWatchlist = useCallback(
    (item: MediaSummary | MediaDetail) => {
      const key = item.mediaKey || makeMediaKey(item.mediaType, item.tmdbId);
      if (workspace.watchlist[key]) {
        removeFromWatchlist(key);
        return;
      }
      const genres =
        item.genres && item.genres.length > 0
          ? item.genres
          : (item.genreIds || []).map((id) => ({ id, name: TMDB_GENRES[id] || 'Other' }));
      const providers =
        'watchProviderNames' in item && item.watchProviderNames ? item.watchProviderNames : [];
      const newEntry: WatchlistItem = {
        mediaKey: key,
        tmdbId: item.tmdbId,
        imdbId: item.imdbId || '',
        mediaType: item.mediaType,
        title: item.title,
        posterPath: item.posterPath || '',
        backdropPath: item.backdropPath || '',
        releaseYear: item.releaseYear || '',
        rating: item.voteAverage || 0,
        runtime: item.runtime || 0,
        genres,
        providers,
        safetyStatus: getSafety(key).status,
        priorityPinned: false,
        note: '',
        addedAt: new Date().toISOString(),
      };
      mutateWorkspace((prev) => ({
        ...prev,
        watchlist: { ...prev.watchlist, [key]: newEntry },
      }));
      pushToast(`Added "${item.title}" to Watchlist.`, 'success');
    },
    [workspace.watchlist, removeFromWatchlist, getSafety, mutateWorkspace, pushToast]
  );

  const updateWatchlistItem = useCallback(
    (mediaKey: string, patch: Partial<Pick<WatchlistItem, 'priorityPinned' | 'note'>>) => {
      mutateWorkspace((prev) => {
        const cur = prev.watchlist[mediaKey];
        if (!cur) return prev;
        return {
          ...prev,
          watchlist: { ...prev.watchlist, [mediaKey]: { ...cur, ...patch } },
        };
      });
    },
    [mutateWorkspace]
  );

  const addDiaryLog = useCallback(
    (input: Omit<DiaryLog, 'logId'> & { logId?: string }) => {
      const logId = input.logId || `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const entry: DiaryLog = { ...input, logId };
      mutateWorkspace((prev) => ({
        ...prev,
        diary: { ...prev.diary, [logId]: entry },
      }));
      pushToast(`Logged "${entry.title}" in Diary.`, 'success');
      // Never auto-remove from watchlist; only prompt if marked Completed and still in watchlist
      if (entry.completed && workspace.watchlist[entry.mediaKey]) {
        setCompletionPrompt({ mediaKey: entry.mediaKey, title: entry.title });
      }
    },
    [mutateWorkspace, pushToast, workspace.watchlist]
  );

  const deleteDiaryLog = useCallback(
    (logId: string) => {
      const existing = workspace.diary[logId];
      if (!existing) return;
      mutateWorkspace((prev) => {
        const next = { ...prev.diary };
        delete next[logId];
        return { ...prev, diary: next };
      });
      showUndo(`Deleted log for "${existing.title}"`, () => {
        mutateWorkspace((prev) => ({
          ...prev,
          diary: { ...prev.diary, [logId]: existing },
        }));
      });
    },
    [workspace.diary, mutateWorkspace, showUndo]
  );

  const dismissCompletionPrompt = useCallback(() => setCompletionPrompt(null), []);
  const confirmRemoveCompleted = useCallback(() => {
    if (!completionPrompt) return;
    removeFromWatchlist(completionPrompt.mediaKey);
    setCompletionPrompt(null);
  }, [completionPrompt, removeFromWatchlist]);

  const createList = useCallback(
    (name: string, description: string, isRanked: boolean, initialItems: CustomListItemRef[] = []): string => {
      const listId = `list_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const seen = new Set<string>();
      const deduped = initialItems.filter((item) => {
        if (seen.has(item.mediaKey)) return false;
        seen.add(item.mediaKey);
        return true;
      });
      const list: CustomList = {
        listId,
        name: name.trim() || 'Untitled List',
        description: description.trim(),
        isRanked,
        items: deduped,
        createdAt: new Date().toISOString(),
      };
      mutateWorkspace((prev) => ({
        ...prev,
        lists: { ...prev.lists, [listId]: list },
      }));
      pushToast(
        deduped.length > 0
          ? `Created list "${list.name}" with ${deduped.length} title${deduped.length === 1 ? '' : 's'}.`
          : `Created list "${list.name}".`,
        'success'
      );
      return listId;
    },
    [mutateWorkspace, pushToast]
  );

  const updateList = useCallback(
    (listId: string, patch: Partial<Pick<CustomList, 'name' | 'description' | 'isRanked' | 'items'>>) => {
      mutateWorkspace((prev) => {
        const cur = prev.lists[listId];
        if (!cur) return prev;
        return {
          ...prev,
          lists: { ...prev.lists, [listId]: { ...cur, ...patch } },
        };
      });
    },
    [mutateWorkspace]
  );

  const deleteList = useCallback(
    (listId: string) => {
      const existing = workspace.lists[listId];
      if (!existing) return;
      mutateWorkspace((prev) => {
        const next = { ...prev.lists };
        delete next[listId];
        return { ...prev, lists: next };
      });
      showUndo(`Deleted list "${existing.name}"`, () => {
        mutateWorkspace((prev) => ({
          ...prev,
          lists: { ...prev.lists, [listId]: existing },
        }));
      });
    },
    [workspace.lists, mutateWorkspace, showUndo]
  );

  const addItemToList = useCallback(
    (listId: string, item: CustomListItemRef) => {
      const known = workspaceRef.current.lists[listId];
      if (known && known.items.some((i) => i.mediaKey === item.mediaKey)) {
        pushToast(`Already in "${known.name}".`, 'info');
        return;
      }
      mutateWorkspace((prev) => {
        const cur = prev.lists[listId];
        if (!cur || cur.items.some((i) => i.mediaKey === item.mediaKey)) return prev;
        return {
          ...prev,
          lists: { ...prev.lists, [listId]: { ...cur, items: [...cur.items, item] } },
        };
      });
      pushToast(`Added "${item.title}" to "${known?.name || 'list'}".`, 'success');
    },
    [mutateWorkspace, pushToast]
  );

  const addItemsToList = useCallback(
    (listId: string, items: CustomListItemRef[]) => {
      if (items.length === 0) return;
      const known = workspaceRef.current.lists[listId];
      const existingKeys = new Set(known?.items.map((i) => i.mediaKey) || []);
      const uniqueNewCount = items.filter((item) => {
        if (existingKeys.has(item.mediaKey)) return false;
        existingKeys.add(item.mediaKey);
        return true;
      }).length;
      mutateWorkspace((prev) => {
        const cur = prev.lists[listId];
        if (!cur) return prev;
        const seen = new Set(cur.items.map((i) => i.mediaKey));
        const additions = items.filter((item) => {
          if (seen.has(item.mediaKey)) return false;
          seen.add(item.mediaKey);
          return true;
        });
        if (additions.length === 0) return prev;
        return {
          ...prev,
          lists: { ...prev.lists, [listId]: { ...cur, items: [...cur.items, ...additions] } },
        };
      });
      const listName = known?.name || 'list';
      if (known && uniqueNewCount === 0) {
        pushToast(`Selected titles are already in "${listName}".`, 'info');
      } else {
        const n = known ? uniqueNewCount : items.length;
        pushToast(`Added ${n} title${n === 1 ? '' : 's'} to "${listName}".`, 'success');
      }
    },
    [mutateWorkspace, pushToast]
  );

  const removeItemFromList = useCallback(
    (listId: string, mediaKey: string) => {
      const cur = workspace.lists[listId];
      if (!cur) return;
      const target = cur.items.find((i) => i.mediaKey === mediaKey);
      if (!target) return;
      const prevItems = cur.items;
      updateList(listId, { items: cur.items.filter((i) => i.mediaKey !== mediaKey) });
      showUndo(`Removed "${target.title}" from "${cur.name}"`, () => {
        updateList(listId, { items: prevItems });
      });
    },
    [workspace.lists, updateList, showUndo]
  );

  const saveProgress = useCallback(
    (prog: MediaProgress) => {
      mutateWorkspace((prev) => ({
        ...prev,
        progress: {
          ...prev.progress,
          [prog.mediaKey]: {
            ...prog,
            lastWatchedAt: new Date().toISOString(),
          },
        },
      }));
    },
    [mutateWorkspace]
  );

  const toggleEpisodeWatched = useCallback(
    (params: {
      mediaKey: string;
      tmdbId: number;
      title: string;
      posterPath: string;
      backdropPath: string;
      seasonNumber: number;
      episodeNumber: number;
      episodeTitle?: string;
    }) => {
      const epTag = `S${params.seasonNumber}E${params.episodeNumber}`;
      mutateWorkspace((prev) => {
        const existing = prev.progress[params.mediaKey];
        const currentSet = new Set(existing?.watchedEpisodes || []);
        if (currentSet.has(epTag)) currentSet.delete(epTag);
        else currentSet.add(epTag);
        const nextProg: MediaProgress = {
          mediaKey: params.mediaKey,
          tmdbId: params.tmdbId,
          mediaType: 'tv',
          title: params.title,
          posterPath: params.posterPath || existing?.posterPath || '',
          backdropPath: params.backdropPath || existing?.backdropPath || '',
          seasonNumber: params.seasonNumber,
          episodeNumber: params.episodeNumber,
          episodeTitle: params.episodeTitle || existing?.episodeTitle || '',
          progressSeconds: existing?.progressSeconds || 0,
          durationSeconds: existing?.durationSeconds || 2700,
          watchedEpisodes: Array.from(currentSet),
          lastWatchedAt: new Date().toISOString(),
        };
        return {
          ...prev,
          progress: { ...prev.progress, [params.mediaKey]: nextProg },
        };
      });
    },
    [mutateWorkspace]
  );

  const isEpisodeWatched = useCallback(
    (mediaKey: string, seasonNumber: number, episodeNumber: number) => {
      const epTag = `S${seasonNumber}E${episodeNumber}`;
      return Boolean(workspace.progress[mediaKey]?.watchedEpisodes?.includes(epTag));
    },
    [workspace.progress]
  );

  const setSafetyOverride = useCallback(
    (mediaKey: string, overrideStatus: SafetyOverride['overrideStatus'], note: string) => {
      mutateWorkspace((prev) => {
        const existing = prev.overrides[mediaKey];
        return {
          ...prev,
          overrides: {
            ...prev.overrides,
            [mediaKey]: {
              mediaKey,
              overrideStatus,
              note,
              skips: existing?.skips || [],
            },
          },
        };
      });
      pushToast(
        overrideStatus ? `Manual override set to ${overrideStatus}.` : 'Manual override cleared.',
        'success'
      );
    },
    [mutateWorkspace, pushToast]
  );

  const addSkipTimestamp = useCallback(
    (mediaKey: string, skip: Omit<SkipTimestamp, 'id'>) => {
      const newSkip: SkipTimestamp = {
        ...skip,
        id: `skip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      };
      mutateWorkspace((prev) => {
        const existing = prev.overrides[mediaKey];
        return {
          ...prev,
          overrides: {
            ...prev.overrides,
            [mediaKey]: {
              mediaKey,
              overrideStatus: existing?.overrideStatus || '',
              note: existing?.note || '',
              skips: [...(existing?.skips || []), newSkip].sort((a, b) => a.startSeconds - b.startSeconds),
            },
          },
        };
      });
      pushToast(`Added skip marker "${skip.label}".`, 'success');
    },
    [mutateWorkspace, pushToast]
  );

  const removeSkipTimestamp = useCallback(
    (mediaKey: string, skipId: string) => {
      mutateWorkspace((prev) => {
        const existing = prev.overrides[mediaKey];
        if (!existing) return prev;
        return {
          ...prev,
          overrides: {
            ...prev.overrides,
            [mediaKey]: {
              ...existing,
              skips: existing.skips.filter((s) => s.id !== skipId),
            },
          },
        };
      });
    },
    [mutateWorkspace]
  );

  const updateSettings = useCallback(
    (patch: Partial<WorkspaceSettings>) => {
      mutateWorkspace((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
      }));
    },
    [mutateWorkspace]
  );

  const recordServerAttempt = useCallback(
    (serverId: string, success: boolean, latencyMs: number) => {
      mutateWorkspace((prev) => {
        const existing = prev.settings.serverStats[serverId] || {
          successes: 0,
          failures: 0,
          avgLatencyMs: latencyMs,
          lastUsedAt: 0,
        };
        const total = existing.successes + existing.failures;
        const avgLatencyMs = Math.round((existing.avgLatencyMs * total + latencyMs) / (total + 1));
        return {
          ...prev,
          settings: {
            ...prev.settings,
            serverStats: {
              ...prev.settings.serverStats,
              [serverId]: {
                successes: existing.successes + (success ? 1 : 0),
                failures: existing.failures + (success ? 0 : 1),
                avgLatencyMs,
                lastUsedAt: Date.now(),
              },
            },
          },
        };
      });
    },
    [mutateWorkspace]
  );

  const setFourFavorites = useCallback(
    (slots: FavoriteSlot[]) => {
      updateSettings({ fourFavorites: slots.slice(0, 4) });
    },
    [updateSettings]
  );

  const exportJson = useCallback(() => {
    const payload = {
      app: 'ccwi',
      version: 1,
      exportedAt: new Date().toISOString(),
      workspace,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ccwi-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Exported JSON backup.', 'success');
  }, [workspace, pushToast]);

  const importJson = useCallback(
    (jsonText: string): { ok: boolean; error?: string } => {
      const isPlainObj = (v: unknown): v is Record<string, unknown> =>
        Boolean(v && typeof v === 'object' && !Array.isArray(v));
      try {
        const parsed = JSON.parse(jsonText) as { workspace?: Partial<WorkspaceState> } & Partial<WorkspaceState>;
        const ws = parsed.workspace || parsed;
        if (!isPlainObj(ws) || !isPlainObj(ws.watchlist) || !isPlainObj(ws.diary)) {
          return { ok: false, error: 'Invalid backup format. Expected ccwi JSON export.' };
        }
        const defaults = createEmptyWorkspace();
        const incomingSettings = isPlainObj(ws.settings) ? (ws.settings as Partial<WorkspaceSettings>) : {};
        setWorkspace({
          settings: {
            ...defaults.settings,
            ...incomingSettings,
            servers: upgradeServersWithBestDefaults(
              Array.isArray(incomingSettings.servers) ? incomingSettings.servers : []
            ),
            categoryRules: isPlainObj(incomingSettings.categoryRules)
              ? { ...defaults.settings.categoryRules, ...(incomingSettings.categoryRules as WorkspaceSettings['categoryRules']) }
              : defaults.settings.categoryRules,
            serverStats: isPlainObj(incomingSettings.serverStats)
              ? (incomingSettings.serverStats as WorkspaceSettings['serverStats'])
              : {},
            fourFavorites: Array.isArray(incomingSettings.fourFavorites)
              ? incomingSettings.fourFavorites.filter(isPlainObj).slice(0, 4) as unknown as FavoriteSlot[]
              : [],
          },
          watchlist: ws.watchlist as WorkspaceState['watchlist'],
          diary: ws.diary as WorkspaceState['diary'],
          lists: isPlainObj(ws.lists) ? (ws.lists as WorkspaceState['lists']) : {},
          progress: isPlainObj(ws.progress) ? (ws.progress as WorkspaceState['progress']) : {},
          overrides: isPlainObj(ws.overrides) ? (ws.overrides as WorkspaceState['overrides']) : {},
        });
        pushToast('Backup staged. Review changes and click Save to commit.', 'info');
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON file.' };
      }
    },
    [pushToast]
  );

  // ---------- Watch Together (Link Watch Time) ----------
  const startWatchRoom = useCallback(
    async (params: {
      mediaKey: string;
      mediaType: MediaType;
      tmdbId: number;
      title: string;
      seasonNumber: number;
      episodeNumber: number;
      serverId: string;
      positionSeconds: number;
    }): Promise<string | null> => {
      if (!user) {
        pushToast('Sign in with Google to start a Watch Together room.', 'error');
        return null;
      }
      const roomCode = generateRoomCode();
      const newRoom: WatchRoomState = {
        roomCode,
        hostUid: user.uid,
        mediaKey: params.mediaKey,
        mediaType: params.mediaType,
        tmdbId: params.tmdbId,
        title: params.title,
        seasonNumber: params.seasonNumber,
        episodeNumber: params.episodeNumber,
        serverId: params.serverId,
        isPlaying: false,
        positionSeconds: Math.max(0, Math.floor(params.positionSeconds)),
        anchorTimestampMs: Date.now(),
        lastActionBy: user.uid,
        lastActionLabel: 'Created room',
        participantCount: 1,
      };
      try {
        await createOrUpdateWatchRoom(newRoom);
        setActiveRoomCode(roomCode);
        setActiveRoom(newRoom);
        setRoomError(null);
        pushToast(`Watch Together room ${roomCode} is ready.`, 'success');
        return roomCode;
      } catch (err) {
        setRoomError(err instanceof Error ? err.message : 'Could not create room.');
        return null;
      }
    },
    [user, pushToast]
  );

  const joinWatchRoom = useCallback(
    async (rawCode: string): Promise<WatchRoomState | null> => {
      if (!user) {
        pushToast('Sign in with Google to join a Watch Together room.', 'error');
        return null;
      }
      const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length < 4) {
        setRoomError('Enter a valid room code.');
        return null;
      }
      try {
        const room = await getWatchRoomOnce(code);
        if (!room) {
          setRoomError(`No active room found for code ${code}.`);
          return null;
        }
        setActiveRoomCode(code);
        setActiveRoom(room);
        setRoomError(null);
        await patchWatchRoom(code, {
          participantCount: Math.min(50, (room.participantCount || 1) + 1),
          lastActionBy: user.uid,
          lastActionLabel: 'Partner joined',
        });
        pushToast(`Linked watch time to room ${code}.`, 'success');
        return room;
      } catch (err) {
        setRoomError(err instanceof Error ? err.message : 'Could not join room.');
        return null;
      }
    },
    [user, pushToast]
  );

  const leaveWatchRoom = useCallback(async () => {
    if (!activeRoomCode) return;
    const code = activeRoomCode;
    const isHost = user && activeRoom?.hostUid === user.uid;
    setActiveRoomCode(null);
    setActiveRoom(null);
    setRoomError(null);
    if (isHost) {
      await deleteWatchRoom(code).catch(() => {});
    } else if (activeRoom) {
      await patchWatchRoom(code, {
        participantCount: Math.max(1, (activeRoom.participantCount || 2) - 1),
      }).catch(() => {});
    }
    pushToast('Left Watch Together room.', 'info');
  }, [activeRoomCode, activeRoom, user, pushToast]);

  const pushRoomUpdate = useCallback(
    async (patch: Partial<Omit<WatchRoomState, 'roomCode' | 'hostUid'>>) => {
      if (!activeRoomCode || !user) return;
      await patchWatchRoom(activeRoomCode, {
        ...patch,
        lastActionBy: user.uid,
        anchorTimestampMs: Date.now(),
      });
    },
    [activeRoomCode, user]
  );

  const tasteProfile = useMemo(() => buildTasteProfile(workspace), [workspace]);
  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || profiles[0] || DEFAULT_PROFILES[0],
    [profiles, activeProfileId]
  );
  const otherProfileName = useMemo(
    () => profiles.find((p) => p.id !== activeProfileId)?.name || 'Partner',
    [profiles, activeProfileId]
  );

  const value: AppContextValue = {
    user,
    authReady,
    signIn,
    signOut,
    workspaceLoaded,
    health,
    refreshHealth,
    dtddTopics,
    workspace,
    isDirty,
    dirtyCount,
    hasRecoverableDraft,
    recoverDraft,
    discardRecoverableDraft,
    isSaving,
    lastSavedAt,
    saveError,
    saveNow,
    discardChanges,
    theme: workspace.settings.theme,
    toggleTheme,
    liteMode,
    toggleLiteMode,
    profiles,
    activeProfileId,
    activeProfile,
    profilePickerOpen,
    setProfilePickerOpen,
    switchProfile,
    updateProfileMeta,
    otherWatchlistKeys,
    otherProfileName,
    dtddCache,
    tasteProfile,
    ensureDtddLookup,
    getSafety,
    getDtddLookup,
    isInWatchlist,
    toggleWatchlist,
    updateWatchlistItem,
    removeFromWatchlist,
    bulkRemoveFromWatchlist,
    addDiaryLog,
    deleteDiaryLog,
    completionPrompt,
    dismissCompletionPrompt,
    confirmRemoveCompleted,
    createList,
    updateList,
    deleteList,
    addItemToList,
    addItemsToList,
    removeItemFromList,
    saveProgress,
    toggleEpisodeWatched,
    isEpisodeWatched,
    setSafetyOverride,
    addSkipTimestamp,
    removeSkipTimestamp,
    updateSettings,
    recordServerAttempt,
    setFourFavorites,
    exportJson,
    importJson,
    activeRoom,
    roomError,
    startWatchRoom,
    joinWatchRoom,
    leaveWatchRoom,
    pushRoomUpdate,
    undoAction,
    triggerUndo,
    dismissUndo,
    toasts,
    pushToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
