import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  FastForward,
  Film,
  Keyboard,
  Link2,
  ListVideo,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Settings,
  Shield,
  ShieldAlert,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { fetchMediaDetail, fetchSeasonEpisodes } from '../lib/api';
import { formatClock, parseClockInput, rankServers, resolveEmbedUrl, tmdbImg } from '../lib/safety';
import { EmbedServerConfig, EpisodeItem, MediaDetail, MediaSummary } from '../types';
import { SafetyBadge } from './ui/Primitives';

interface VideoPlayerModalProps {
  open: boolean;
  item: MediaSummary | MediaDetail | null;
  initialSeason?: number;
  initialEpisode?: number;
  preferTrailer?: boolean;
  onClose: () => void;
  onSwitchMedia?: (mediaType: 'movie' | 'tv', tmdbId: number, season: number, episode: number) => void;
  onOpenSettings?: () => void;
}

type FullscreenCapableElement = HTMLDivElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
};

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
};

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  open,
  item,
  initialSeason = 1,
  initialEpisode = 1,
  preferTrailer = false,
  onClose,
  onSwitchMedia,
  onOpenSettings,
}) => {
  const {
    user,
    workspace,
    getSafety,
    recordServerAttempt,
    saveProgress,
    isEpisodeWatched,
    toggleEpisodeWatched,
    activeRoom,
    startWatchRoom,
    joinWatchRoom,
    leaveWatchRoom,
    pushRoomUpdate,
    pushToast,
  } = useApp();

  const playerRootRef = useRef<HTMLDivElement | null>(null);
  const serverMenuRef = useRef<HTMLDivElement | null>(null);
  const shortcutsRef = useRef<HTMLDivElement | null>(null);

  const [detail, setDetail] = useState<MediaDetail | null>(null);
  const [season, setSeason] = useState(initialSeason);
  const [episode, setEpisode] = useState(initialEpisode);
  const [episodes, setEpisodes] = useState<EpisodeItem[]>([]);
  const [epSearch, setEpSearch] = useState('');
  const [epUnwatchedOnly, setEpUnwatchedOnly] = useState(false);

  const [activeDrawer, setActiveDrawer] = useState<'none' | 'episodes' | 'shield'>('none');
  const [theaterMode, setTheaterMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showServerMenu, setShowServerMenu] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);

  const [useTrailerMode, setUseTrailerMode] = useState(preferTrailer);
  const [autoFailoverTried, setAutoFailoverTried] = useState<Set<string>>(new Set());
  const [reloadNonce, setReloadNonce] = useState(0);

  const rankedServers = useMemo(
    () => rankServers(workspace.settings.servers, workspace.settings.serverStats),
    [workspace.settings.servers, workspace.settings.serverStats]
  );

  const [serverId, setServerId] = useState<string>(rankedServers[0]?.id || '');
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [slowWarning, setSlowWarning] = useState(false);
  const [iframeError, setIframeError] = useState<string | null>(null);
  const loadStartRef = useRef<number>(Date.now());

  // Synced playback timer (powers Continue Watching, Skip Overlays, and Watch Together across ANY embed host)
  const [isPlayingTimer, setIsPlayingTimer] = useState(false);
  const [clockSeconds, setClockSeconds] = useState(0);
  const [jumpInput, setJumpInput] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [showWatchTogetherBar, setShowWatchTogetherBar] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [nextEpCountdown, setNextEpCountdown] = useState<number | null>(null);
  const [liveReaction, setLiveReaction] = useState<string | null>(null);
  const [focusGuardEnabled, setFocusGuardEnabled] = useState(true);
  const [popupAlertCount, setPopupAlertCount] = useState(0);
  const [popupBannerVisible, setPopupBannerVisible] = useState(false);
  const [copiedDns, setCopiedDns] = useState<string | null>(null);
  const [resumeBanner, setResumeBanner] = useState<number | null>(null);

  const lastBlurAtRef = useRef<number>(0);
  const lastAppliedRoomActionRef = useRef<string>('');
  const reactionTimerRef = useRef<number | null>(null);
  const progressRef = useRef(workspace.progress);
  useEffect(() => {
    progressRef.current = workspace.progress;
  }, [workspace.progress]);

  const showReaction = useCallback((label: string) => {
    setLiveReaction(label);
    if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    reactionTimerRef.current = window.setTimeout(() => setLiveReaction(null), 3200);
  }, []);

  // Track real browser fullscreen changes (desktop, mobile & Xbox Edge)
  useEffect(() => {
    const fsDoc = document as FullscreenDocument;
    const handleFsChange = () => {
      const el = fsDoc.fullscreenElement || fsDoc.webkitFullscreenElement || fsDoc.msFullscreenElement;
      setIsFullscreen(Boolean(el));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
    };
  }, []);

  // Exit native fullscreen automatically when closing player
  useEffect(() => {
    if (open) return;
    const fsDoc = document as FullscreenDocument;
    const activeEl = fsDoc.fullscreenElement || fsDoc.webkitFullscreenElement || fsDoc.msFullscreenElement;
    if (activeEl) {
      try {
        if (fsDoc.exitFullscreen) void fsDoc.exitFullscreen();
        else if (fsDoc.webkitExitFullscreen) void fsDoc.webkitExitFullscreen();
      } catch {
        // Ignore exit errors
      }
    }
    setIsFullscreen(false);
    setTheaterMode(false);
    setShowServerMenu(false);
    setShowShortcuts(false);
  }, [open]);

  // Close popovers on outside click
  useEffect(() => {
    if (!showServerMenu && !showShortcuts) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (showServerMenu && serverMenuRef.current && !serverMenuRef.current.contains(target)) {
        setShowServerMenu(false);
      }
      if (showShortcuts && shortcutsRef.current && !shortcutsRef.current.contains(target)) {
        setShowShortcuts(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [showServerMenu, showShortcuts]);

  // True Fullscreen toggle with automatic Cinema Mode fallback if browser/iframe blocks Fullscreen API
  const toggleFullscreen = useCallback(async () => {
    const fsDoc = document as FullscreenDocument;
    const currentEl = fsDoc.fullscreenElement || fsDoc.webkitFullscreenElement || fsDoc.msFullscreenElement;

    if (currentEl) {
      try {
        if (fsDoc.exitFullscreen) await fsDoc.exitFullscreen();
        else if (fsDoc.webkitExitFullscreen) await fsDoc.webkitExitFullscreen();
        else if (fsDoc.msExitFullscreen) await fsDoc.msExitFullscreen();
        setTheaterMode(false);
      } catch {
        setIsFullscreen(false);
        setTheaterMode(false);
      }
      return;
    }

    const root = playerRootRef.current as FullscreenCapableElement | null;
    if (!root) {
      setTheaterMode((v) => !v);
      return;
    }

    try {
      if (root.requestFullscreen) {
        await root.requestFullscreen();
        return;
      }
      if (root.webkitRequestFullscreen) {
        await root.webkitRequestFullscreen();
        return;
      }
      if (root.msRequestFullscreen) {
        await root.msRequestFullscreen();
        return;
      }
      // Browser does not expose Fullscreen API — fall back to full-viewport Cinema Mode
      setTheaterMode((v) => !v);
      pushToast('Using Cinema Mode (fullscreen unavailable on this browser).', 'info');
    } catch {
      // Blocked by parent iframe permissions policy or browser — fall back smoothly
      setTheaterMode((v) => {
        const next = !v;
        if (next) {
          pushToast('Entered Cinema Mode. Use the video’s own fullscreen icon for OS fullscreen.', 'info');
        }
        return next;
      });
    }
  }, [pushToast]);

  // Hydrate initial state when player opens
  useEffect(() => {
    if (!open || !item) return;
    let cancelled = false;
    const savedProg = progressRef.current[item.mediaKey];
    const s = initialSeason || savedProg?.seasonNumber || 1;
    const ep = initialEpisode || savedProg?.episodeNumber || 1;
    const matchesSavedEpisode =
      item.mediaType === 'movie' ||
      (savedProg?.seasonNumber === s && savedProg?.episodeNumber === ep);
    const savedSec = matchesSavedEpisode ? savedProg?.progressSeconds || 0 : 0;
    setSeason(s);
    setEpisode(ep);
    setEpSearch('');
    setEpUnwatchedOnly(false);
    setUseTrailerMode(preferTrailer);
    setAutoFailoverTried(new Set());
    setClockSeconds(savedSec);
    setResumeBanner(savedSec >= 45 ? savedSec : null);
    setIsPlayingTimer(false);
    setNextEpCountdown(null);
    setIframeLoaded(false);
    setSlowWarning(false);
    setIframeError(null);
    setPopupBannerVisible(false);
    setActiveDrawer(item.mediaType === 'tv' ? 'episodes' : 'none');
    setShowServerMenu(false);
    setShowShortcuts(false);
    loadStartRef.current = Date.now();

    if (rankedServers.length > 0 && !rankedServers.some((rs) => rs.id === serverId)) {
      setServerId(rankedServers[0].id);
    }

    fetchMediaDetail(item.mediaType, item.tmdbId)
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item?.mediaKey, initialSeason, initialEpisode, preferTrailer]);

  // Auto-dismiss resume banner after 6s
  useEffect(() => {
    if (resumeBanner === null) return;
    const t = window.setTimeout(() => setResumeBanner(null), 6000);
    return () => window.clearTimeout(t);
  }, [resumeBanner]);

  // Slow-server indicator timer (clears automatically when iframe finishes loading)
  useEffect(() => {
    if (!open || useTrailerMode || iframeLoaded) {
      setSlowWarning(false);
      return;
    }
    const slowTimer = window.setTimeout(() => setSlowWarning(true), 8500);
    return () => window.clearTimeout(slowTimer);
  }, [open, useTrailerMode, iframeLoaded, serverId, season, episode, reloadNonce]);

  // Fetch season episodes for TV
  useEffect(() => {
    if (!open || !item || item.mediaType !== 'tv') return;
    let cancelled = false;
    fetchSeasonEpisodes(item.tmdbId, season)
      .then((eps) => {
        if (!cancelled) setEpisodes(eps);
      })
      .catch(() => {
        if (!cancelled) setEpisodes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, item, season]);

  // Active room incoming sync
  useEffect(() => {
    if (!open || !activeRoom || !item) return;
    const actionSig = `${activeRoom.anchorTimestampMs}_${activeRoom.mediaKey}_${activeRoom.seasonNumber}_${activeRoom.episodeNumber}_${activeRoom.isPlaying}_${activeRoom.lastActionLabel}`;
    if (lastAppliedRoomActionRef.current === actionSig) return;
    lastAppliedRoomActionRef.current = actionSig;

    if (user && activeRoom.lastActionBy === user.uid) return;

    if (activeRoom.lastActionLabel?.startsWith('Reaction: ')) {
      showReaction(activeRoom.lastActionLabel.replace('Reaction: ', ''));
      return;
    }

    if (activeRoom.mediaKey !== item.mediaKey && onSwitchMedia) {
      onSwitchMedia(activeRoom.mediaType, activeRoom.tmdbId, activeRoom.seasonNumber, activeRoom.episodeNumber);
      return;
    }

    if (activeRoom.seasonNumber !== season) setSeason(activeRoom.seasonNumber);
    if (activeRoom.episodeNumber !== episode) setEpisode(activeRoom.episodeNumber);
    if (activeRoom.serverId && activeRoom.serverId !== serverId && rankedServers.some((s) => s.id === activeRoom.serverId)) {
      setServerId(activeRoom.serverId);
    }

    const elapsed = activeRoom.isPlaying ? Math.max(0, (Date.now() - activeRoom.anchorTimestampMs) / 1000) : 0;
    setClockSeconds(Math.floor(activeRoom.positionSeconds + elapsed));
    setIsPlayingTimer(activeRoom.isPlaying);
  }, [open, activeRoom, item, user, season, episode, serverId, rankedServers, onSwitchMedia, showReaction]);

  // Tick local watch clock
  useEffect(() => {
    if (!open || !isPlayingTimer) return;
    const id = window.setInterval(() => setClockSeconds((prev) => prev + 1), 1000);
    return () => window.clearInterval(id);
  }, [open, isPlayingTimer]);

  // Xbox-safe Focus / Redirect Guard
  useEffect(() => {
    if (!open || !focusGuardEnabled || useTrailerMode) return;
    const onBlur = () => {
      lastBlurAtRef.current = Date.now();
    };
    const onFocus = () => {
      const elapsed = Date.now() - lastBlurAtRef.current;
      if (lastBlurAtRef.current > 0 && elapsed > 350 && elapsed < 25_000) {
        setPopupAlertCount((c) => c + 1);
        setPopupBannerVisible(true);
      }
      lastBlurAtRef.current = 0;
    };
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
  }, [open, focusGuardEnabled, useTrailerMode]);

  // Periodic Continue Watching persistence while clock advances (every 20s)
  useEffect(() => {
    if (!open || !item || clockSeconds <= 0 || clockSeconds % 20 !== 0) return;
    const currentEpObj = episodes.find((e) => e.episode_number === episode);
    const estDuration =
      item.mediaType === 'tv'
        ? (currentEpObj?.runtime || 45) * 60
        : ((detail?.runtime || item.runtime || 110) * 60);
    saveProgress({
      mediaKey: item.mediaKey,
      tmdbId: item.tmdbId,
      mediaType: item.mediaType,
      title: item.title,
      posterPath: item.posterPath || '',
      backdropPath: item.backdropPath || '',
      seasonNumber: item.mediaType === 'tv' ? season : 0,
      episodeNumber: item.mediaType === 'tv' ? episode : 0,
      episodeTitle: currentEpObj?.name || '',
      progressSeconds: clockSeconds,
      durationSeconds: estDuration,
      watchedEpisodes: progressRef.current[item.mediaKey]?.watchedEpisodes || [],
      lastWatchedAt: new Date().toISOString(),
    });
  }, [open, item, clockSeconds, episodes, episode, season, detail?.runtime, saveProgress]);

  const selectServer = useCallback(
    (srv: EmbedServerConfig) => {
      setUseTrailerMode(false);
      setServerId(srv.id);
      setIframeLoaded(false);
      setSlowWarning(false);
      setIframeError(null);
      setShowServerMenu(false);
      loadStartRef.current = Date.now();
      if (activeRoom) {
        void pushRoomUpdate({ serverId: srv.id, lastActionLabel: `Switched to ${srv.name}` });
      }
    },
    [activeRoom, pushRoomUpdate]
  );

  const reloadCurrentServer = useCallback(() => {
    setIframeLoaded(false);
    setSlowWarning(false);
    setIframeError(null);
    loadStartRef.current = Date.now();
    setReloadNonce((n) => n + 1);
  }, []);

  // Failover helper
  const tryNextServer = useCallback(
    (failedId: string, reason?: string) => {
      const nextTried = new Set(autoFailoverTried);
      nextTried.add(failedId);
      setAutoFailoverTried(nextTried);
      recordServerAttempt(failedId, false, Date.now() - loadStartRef.current);

      const candidate = rankedServers.find((s) => !nextTried.has(s.id));
      if (candidate) {
        setUseTrailerMode(false);
        setServerId(candidate.id);
        setIframeLoaded(false);
        setSlowWarning(false);
        setIframeError(reason ? `${reason} Switched to ${candidate.name}.` : `Switched to ${candidate.name}.`);
        loadStartRef.current = Date.now();
        if (activeRoom) {
          void pushRoomUpdate({ serverId: candidate.id, lastActionLabel: `Switched to ${candidate.name}` });
        }
      } else {
        setUseTrailerMode(true);
        setIframeError('All embed servers were tried — switched to YouTube trailer fallback. Click any server to retry.');
        setAutoFailoverTried(new Set());
      }
    },
    [autoFailoverTried, rankedServers, recordServerAttempt, activeRoom, pushRoomUpdate]
  );

  const handlePrevEpisode = useCallback(() => {
    if (!item || item.mediaType !== 'tv') return;
    setNextEpCountdown(null);
    if (episode > 1) {
      const prevEp = episode - 1;
      setEpisode(prevEp);
      setClockSeconds(0);
      setIframeLoaded(false);
      if (activeRoom) {
        void pushRoomUpdate({
          seasonNumber: season,
          episodeNumber: prevEp,
          positionSeconds: 0,
          isPlaying: true,
          lastActionLabel: `Moved to S${season}E${prevEp}`,
        });
      }
    } else if (season > 1 && detail?.seasons?.some((s) => s.season_number === season - 1)) {
      const prevSeasonNum = season - 1;
      const prevSeason = detail.seasons.find((s) => s.season_number === prevSeasonNum);
      const lastEp = prevSeason?.episode_count || 1;
      setSeason(prevSeasonNum);
      setEpisode(lastEp);
      setClockSeconds(0);
      setIframeLoaded(false);
      if (activeRoom) {
        void pushRoomUpdate({
          seasonNumber: prevSeasonNum,
          episodeNumber: lastEp,
          positionSeconds: 0,
          isPlaying: true,
          lastActionLabel: `Moved to S${prevSeasonNum}E${lastEp}`,
        });
      }
    } else {
      pushToast('Already on the first episode.', 'info');
    }
  }, [item, episode, season, detail, activeRoom, pushRoomUpdate, pushToast]);

  const handleNextEpisode = useCallback(() => {
    if (!item || item.mediaType !== 'tv') return;
    const nextEp = episode + 1;
    const existsInSeason = episodes.some((e) => e.episode_number === nextEp);
    setNextEpCountdown(null);
    setClockSeconds(0);
    setIframeLoaded(false);
    if (existsInSeason) {
      setEpisode(nextEp);
      if (activeRoom) {
        void pushRoomUpdate({
          seasonNumber: season,
          episodeNumber: nextEp,
          positionSeconds: 0,
          isPlaying: true,
          lastActionLabel: `Moved to S${season}E${nextEp}`,
        });
      }
    } else if (detail?.seasons?.some((s) => s.season_number === season + 1)) {
      setSeason(season + 1);
      setEpisode(1);
      if (activeRoom) {
        void pushRoomUpdate({
          seasonNumber: season + 1,
          episodeNumber: 1,
          positionSeconds: 0,
          isPlaying: true,
          lastActionLabel: `Moved to S${season + 1}E1`,
        });
      }
    } else {
      pushToast('Reached the latest episode.', 'info');
    }
  }, [item, episode, episodes, season, detail, activeRoom, pushRoomUpdate, pushToast]);

  // Auto-play countdown
  useEffect(() => {
    if (nextEpCountdown === null) return;
    if (nextEpCountdown <= 0) {
      handleNextEpisode();
      return;
    }
    const t = window.setTimeout(() => setNextEpCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [nextEpCountdown, handleNextEpisode]);

  const handleTogglePlayTimer = useCallback(() => {
    const next = !isPlayingTimer;
    setIsPlayingTimer(next);
    if (activeRoom) {
      void pushRoomUpdate({
        isPlaying: next,
        positionSeconds: clockSeconds,
        lastActionLabel: next ? `Resumed at ${formatClock(clockSeconds)}` : `Paused at ${formatClock(clockSeconds)}`,
      });
    }
  }, [isPlayingTimer, activeRoom, pushRoomUpdate, clockSeconds]);

  const handleSeekTo = useCallback(
    (seconds: number, label?: string) => {
      const target = Math.max(0, Math.floor(seconds));
      setClockSeconds(target);
      if (activeRoom) {
        void pushRoomUpdate({
          positionSeconds: target,
          isPlaying: isPlayingTimer,
          lastActionLabel: label || `Synced to ${formatClock(target)}`,
        });
      }
    },
    [activeRoom, pushRoomUpdate, isPlayingTimer]
  );

  const handleCloseAndSave = useCallback(() => {
    if (item) {
      const curEp = episodes.find((e) => e.episode_number === episode);
      const estDuration =
        item.mediaType === 'tv'
          ? (curEp?.runtime || 45) * 60
          : (detail?.runtime || item.runtime || 110) * 60;
      saveProgress({
        mediaKey: item.mediaKey,
        tmdbId: item.tmdbId,
        mediaType: item.mediaType,
        title: item.title,
        posterPath: item.posterPath || '',
        backdropPath: item.backdropPath || '',
        seasonNumber: item.mediaType === 'tv' ? season : 0,
        episodeNumber: item.mediaType === 'tv' ? episode : 0,
        episodeTitle: curEp?.name || '',
        progressSeconds: clockSeconds,
        durationSeconds: estDuration,
        watchedEpisodes: progressRef.current[item.mediaKey]?.watchedEpisodes || [],
        lastWatchedAt: new Date().toISOString(),
      });
    }
    onClose();
  }, [item, episodes, episode, season, detail?.runtime, clockSeconds, saveProgress, onClose]);

  const handleSelectEpisode = useCallback(
    (ep: EpisodeItem) => {
      setEpisode(ep.episode_number);
      setClockSeconds(0);
      setIframeLoaded(false);
      if (activeRoom) {
        void pushRoomUpdate({
          seasonNumber: ep.season_number,
          episodeNumber: ep.episode_number,
          positionSeconds: 0,
          lastActionLabel: `Switched to S${ep.season_number}E${ep.episode_number}`,
        });
      }
    },
    [activeRoom, pushRoomUpdate]
  );

  // Keyboard shortcuts
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const key = e.key.toLowerCase();
      if (e.key === 'Escape') {
        if (showServerMenu) setShowServerMenu(false);
        else if (showShortcuts) setShowShortcuts(false);
        else if (theaterMode) setTheaterMode(false);
        else handleCloseAndSave();
      } else if (key === 'f') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (key === 't') {
        setTheaterMode((v) => !v);
      } else if (key === 'r') {
        reloadCurrentServer();
      } else if ((key === 'n' || e.key === ']') && item?.mediaType === 'tv') {
        handleNextEpisode();
      } else if ((key === 'p' || e.key === '[') && item?.mediaType === 'tv') {
        handlePrevEpisode();
      } else if (e.key === ' ') {
        if (tag === 'BUTTON' || tag === 'A' || target?.getAttribute('role') === 'button') return;
        e.preventDefault();
        handleTogglePlayTimer();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    open,
    handleCloseAndSave,
    showServerMenu,
    showShortcuts,
    theaterMode,
    toggleFullscreen,
    reloadCurrentServer,
    item?.mediaType,
    handleNextEpisode,
    handlePrevEpisode,
    handleTogglePlayTimer,
  ]);

  if (!open || !item) return null;

  const activeServer = rankedServers.find((s) => s.id === serverId) || rankedServers[0];
  const trailerVideo =
    detail?.videos?.find((v) => v.type === 'Trailer' && v.official) ||
    detail?.videos?.find((v) => v.type === 'Trailer') ||
    detail?.videos?.[0];

  const resolvedServerUrl =
    !useTrailerMode && activeServer
      ? resolveEmbedUrl(
          activeServer,
          item.mediaType,
          item.tmdbId,
          detail?.imdbId || item.imdbId,
          season,
          episode,
          clockSeconds
        )
      : '';

  const fallbackTmdbServer =
    !useTrailerMode && activeServer && !resolvedServerUrl
      ? rankedServers.find((s) => !s.prefersImdb && s.id !== activeServer.id)
      : undefined;
  const effectiveServer = fallbackTmdbServer || activeServer;

  const embedUrl =
    useTrailerMode || !effectiveServer
      ? trailerVideo
        ? `https://www.youtube.com/embed/${trailerVideo.key}?autoplay=0&rel=0&start=${Math.floor(clockSeconds)}&enablejsapi=1`
        : ''
      : resolvedServerUrl ||
        resolveEmbedUrl(
          effectiveServer,
          item.mediaType,
          item.tmdbId,
          detail?.imdbId || item.imdbId,
          season,
          episode,
          clockSeconds
        );

  const inlineServers = rankedServers.slice(0, 4);
  const currentInInline = effectiveServer ? inlineServers.some((s) => s.id === effectiveServer.id) : true;
  const chromeHidden = theaterMode;

  const copyDnsValue = (label: string, val: string) => {
    navigator.clipboard?.writeText(val);
    setCopiedDns(val);
    window.setTimeout(() => setCopiedDns(null), 1600);
    pushToast(`Copied ${label} (${val}).`, 'success');
  };

  const safety = getSafety(item.mediaKey);
  const customSkips = workspace.overrides[item.mediaKey]?.skips || [];
  const activeSkipBanner = customSkips.find(
    (s) => clockSeconds >= s.startSeconds && clockSeconds < s.endSeconds
  );
  const currentEp = episodes.find((e) => e.episode_number === episode);
  const watchedInSeason = episodes.filter((e) => isEpisodeWatched(item.mediaKey, e.season_number, e.episode_number)).length;
  const visibleEpisodes = episodes.filter((ep) => {
    if (epUnwatchedOnly && isEpisodeWatched(item.mediaKey, ep.season_number, ep.episode_number)) return false;
    if (epSearch.trim()) {
      const q = epSearch.toLowerCase();
      return (
        ep.name.toLowerCase().includes(q) ||
        String(ep.episode_number).includes(q) ||
        (ep.overview || '').toLowerCase().includes(q)
      );
    }
    return true;
  });


  const handleStartRoom = async () => {
    await startWatchRoom({
      mediaKey: item.mediaKey,
      mediaType: item.mediaType,
      tmdbId: item.tmdbId,
      title: item.title,
      seasonNumber: item.mediaType === 'tv' ? season : 0,
      episodeNumber: item.mediaType === 'tv' ? episode : 0,
      serverId: activeServer?.id || '',
      positionSeconds: clockSeconds,
    });
  };

  const handleCopyRoom = () => {
    if (!activeRoom) return;
    navigator.clipboard?.writeText(activeRoom.roomCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
    pushToast(`Copied room code ${activeRoom.roomCode}.`, 'success');
  };

  const formatServerStats = (srv: EmbedServerConfig) => {
    const stat = workspace.settings.serverStats[srv.id];
    const total = stat ? stat.successes + stat.failures : 0;
    if (total === 0) return null;
    const rate = Math.round((stat!.successes / total) * 100);
    return { rate, latency: stat!.avgLatencyMs };
  };

  return (
    <div
      ref={playerRootRef}
      className="fixed inset-0 z-50 bg-[#0d070c] text-[#fceef4] flex flex-col"
    >
      {/* Top Player Chrome (hidden in Cinema / Theater mode) */}
      {!chromeHidden && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#160f15] border-b border-[#3f2a3c] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={handleCloseAndSave}
              aria-label="Close player"
              className="p-1.5 rounded-lg hover:bg-[#2b1d29] text-[#cbb0c0] hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-sm sm:text-base font-semibold truncate">{item.title}</h2>
                {item.mediaType === 'tv' && (
                  <span className="font-mono-num text-xs text-[#f9a8d4] shrink-0">
                    S{season}E{episode}
                  </span>
                )}
                <span className="hidden sm:inline-flex">
                  <SafetyBadge status={safety.status} compact onOverlay />
                </span>
              </div>
              {currentEp?.name && (
                <p className="text-xs text-[#9f8194] truncate">{currentEp.name}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Keyboard shortcuts legend */}
            <div ref={shortcutsRef} className="relative hidden md:block">
              <button
                type="button"
                onClick={() => setShowShortcuts((v) => !v)}
                className={`p-1.5 rounded-lg transition-colors ${
                  showShortcuts ? 'bg-[#f472b6]/25 text-[#f9a8d4]' : 'bg-[#2b1d29] text-[#cbb0c0] hover:bg-[#3f2a3c] hover:text-white'
                }`}
                title="Keyboard shortcuts"
                aria-label="Keyboard shortcuts"
              >
                <Keyboard className="w-4 h-4" />
              </button>
              {showShortcuts && (
                <div className="absolute right-0 top-10 z-50 w-56 p-3 rounded-xl bg-[#211620] border border-[#573a53] shadow-2xl text-[11px] space-y-1.5">
                  <div className="font-semibold text-white mb-1">Player Shortcuts</div>
                  {[
                    ['F', 'Toggle Fullscreen'],
                    ['T', 'Cinema Mode (hide bars)'],
                    ['Space', 'Start / pause sync timer'],
                    ['R', 'Reload current server'],
                    ['N / ]', 'Next episode (TV)'],
                    ['P / [', 'Previous episode (TV)'],
                    ['Esc', 'Close / exit mode'],
                  ].map(([k, desc]) => (
                    <div key={k} className="flex items-center justify-between gap-2 text-[#cbb0c0]">
                      <span>{desc}</span>
                      <kbd className="px-1.5 py-0.5 rounded bg-[#160f15] border border-[#573a53] font-mono-num text-[10px] text-[#f9a8d4]">
                        {k}
                      </kbd>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setActiveDrawer((d) => (d === 'shield' ? 'none' : 'shield'))}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                activeDrawer === 'shield'
                  ? 'bg-[#f472b6] text-[#1b0f17]'
                  : popupAlertCount > 0
                  ? 'bg-[#352307] text-[#fcd34d] border border-[#fbbf24]/40'
                  : 'bg-[#2b1d29] text-[#fceef4] hover:bg-[#3f2a3c]'
              }`}
              title="Ad-reduction, Focus Guard & Xbox DNS guide"
            >
              {popupAlertCount > 0 ? <ShieldAlert className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {popupAlertCount > 0 ? `Shield (${popupAlertCount})` : 'Ad Shield'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowWatchTogetherBar((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                activeRoom || showWatchTogetherBar
                  ? 'bg-[#f472b6] text-[#1b0f17]'
                  : 'bg-[#2b1d29] text-[#fceef4] hover:bg-[#3f2a3c]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {activeRoom ? `Linked · ${activeRoom.roomCode}` : 'Link Watch Time'}
              </span>
            </button>

            {item.mediaType === 'tv' && (
              <>
                <button
                  type="button"
                  onClick={handlePrevEpisode}
                  className="hidden sm:inline-flex p-1.5 rounded-lg bg-[#2b1d29] hover:bg-[#3f2a3c]"
                  title="Previous Episode (P)"
                  aria-label="Previous Episode"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNextEpisode}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#2b1d29] hover:bg-[#3f2a3c] text-xs font-medium whitespace-nowrap"
                  title="Next Episode (N)"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Next Ep</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDrawer((d) => (d === 'episodes' ? 'none' : 'episodes'))}
                  className={`p-1.5 rounded-lg transition-colors ${
                    activeDrawer === 'episodes' ? 'bg-[#f472b6]/25 text-[#f9a8d4]' : 'bg-[#2b1d29] hover:bg-[#3f2a3c]'
                  }`}
                  title="Episodes Drawer"
                  aria-label="Episodes Drawer"
                >
                  <ListVideo className="w-4 h-4" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setTheaterMode(true)}
              className="hidden sm:inline-flex p-1.5 rounded-lg bg-[#2b1d29] hover:bg-[#3f2a3c]"
              title="Cinema Mode — hide bars (T)"
              aria-label="Enter Cinema Mode"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                isFullscreen
                  ? 'bg-[#f472b6] text-[#1b0f17]'
                  : 'bg-[#2b1d29] text-[#fceef4] hover:bg-[#f472b6] hover:text-[#1b0f17]'
              }`}
              title={isFullscreen ? 'Exit Fullscreen (F)' : 'Fullscreen (F)'}
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              <span className="hidden lg:inline">{isFullscreen ? 'Exit' : 'Full'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Optional Watch Together Sync Bar */}
      {!chromeHidden && (showWatchTogetherBar || activeRoom) && (
        <div className="px-4 py-2 bg-[#211620] border-b border-[#3f2a3c] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          {!activeRoom ? (
            <div className="flex flex-wrap items-center gap-2 w-full justify-between">
              <span className="text-[#cbb0c0]">
                Sync playback clock, pauses, skips, and episode switches live in Firestore.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleStartRoom}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#f472b6] text-[#1b0f17] font-semibold"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Create Sync Room
                </button>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (joinCodeInput.trim()) void joinWatchRoom(joinCodeInput);
                  }}
                  className="flex items-center gap-1"
                >
                  <input
                    type="text"
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="ROOM CODE"
                    className="w-28 px-2 py-1 rounded-md bg-[#160f15] border border-[#573a53] font-mono-num text-xs text-white placeholder:text-[#9f8194]"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded-md bg-[#2b1d29] border border-[#573a53] hover:bg-[#3f2a3c]"
                  >
                    Join
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 w-full">
              <div className="flex items-center gap-2.5">
                <span className="font-mono-num font-semibold text-[#f9a8d4]">
                  Room {activeRoom.roomCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopyRoom}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#2b1d29] hover:bg-[#3f2a3c]"
                >
                  {copiedCode ? <Check className="w-3 h-3 text-[#4ade80]" /> : <Copy className="w-3 h-3" />}
                  {copiedCode ? 'Copied' : 'Copy'}
                </button>
                <span className="text-[#cbb0c0] font-mono-num">
                  {activeRoom.participantCount} watching
                </span>
                {activeRoom.lastActionLabel && (
                  <span className="hidden md:inline text-[#9f8194]">
                    · {activeRoom.lastActionLabel}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {['❤️ Love', '😂 Haha', '😱 Whoa', '😭 Cry', '🍿 Snack'].map((rx) => (
                  <button
                    key={rx}
                    type="button"
                    onClick={() => {
                      showReaction(rx);
                      void pushRoomUpdate({ lastActionLabel: `Reaction: ${rx}` });
                    }}
                    className="px-2 py-0.5 rounded bg-[#2b1d29] hover:bg-[#3f2a3c] text-[11px] transition-colors"
                  >
                    {rx}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => void leaveWatchRoom()}
                  className="ml-2 text-[#fb7185] hover:underline"
                >
                  Unlink
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main Stage + Optional Mutually Exclusive Side Drawer */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 relative bg-black">
          <div className="flex-1 relative w-full h-full">
            {embedUrl ? (
              <iframe
                key={`${embedUrl}_${reloadNonce}`}
                src={embedUrl}
                title={item.title}
                allow="autoplay; fullscreen *; encrypted-media; picture-in-picture; clipboard-write"
                allowFullScreen
                referrerPolicy="no-referrer"
                {...(!useTrailerMode && effectiveServer?.sandbox
                  ? { sandbox: 'allow-scripts allow-same-origin allow-forms allow-presentation' }
                  : {})}
                onLoad={() => {
                  setIframeLoaded(true);
                  setSlowWarning(false);
                  if (!useTrailerMode && effectiveServer) {
                    recordServerAttempt(effectiveServer.id, true, Date.now() - loadStartRef.current);
                  }
                }}
                onError={() => {
                  if (!useTrailerMode && effectiveServer) {
                    tryNextServer(effectiveServer.id, `${effectiveServer.name} failed to load.`);
                  }
                }}
                className="w-full h-full border-0"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-3 text-[#cbb0c0]">
                <Film className="w-10 h-10 text-[#f472b6]" />
                <p className="text-sm max-w-md">
                  No embed server or YouTube trailer is available for this title yet. You can add custom servers inside Settings.
                </p>
              </div>
            )}

            {/* Floating minimal controls when Cinema Mode hides chrome */}
            {chromeHidden && (
              <div className="absolute top-3 right-3 z-30 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#160f15]/80 border border-[#573a53]/80 text-xs opacity-60 hover:opacity-100 transition-opacity">
                <button
                  type="button"
                  onClick={() => setTheaterMode(false)}
                  className="px-2 py-0.5 rounded-full hover:bg-[#3f2a3c] text-[#fceef4] font-medium"
                >
                  Show Controls
                </button>
                {item.mediaType === 'tv' && (
                  <button
                    type="button"
                    onClick={handleNextEpisode}
                    className="p-1 rounded-full hover:bg-[#3f2a3c]"
                    title="Next Episode"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  className="p-1 rounded-full hover:bg-[#3f2a3c]"
                  title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                >
                  {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
              </div>
            )}

            {/* Subtle connecting / slow-server recovery pill (never blocks center play button) */}
            {!chromeHidden && !useTrailerMode && embedUrl && !iframeLoaded && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 px-3.5 py-1.5 rounded-full bg-[#160f15]/92 border border-[#573a53] text-[11px] text-[#fceef4] shadow-lg">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#f472b6] shrink-0" />
                <span>
                  {slowWarning
                    ? `${effectiveServer?.name || 'Server'} is taking longer than usual`
                    : `Connecting to ${effectiveServer?.name || 'server'}…`}
                </span>
                {slowWarning && effectiveServer && (
                  <>
                    <button
                      type="button"
                      onClick={reloadCurrentServer}
                      className="px-2 py-0.5 rounded-full bg-[#2b1d29] hover:bg-[#3f2a3c] font-medium"
                    >
                      Reload
                    </button>
                    <button
                      type="button"
                      onClick={() => tryNextServer(effectiveServer.id, 'Server timed out.')}
                      className="px-2 py-0.5 rounded-full bg-[#f472b6] text-[#1b0f17] font-semibold"
                    >
                      Try Next
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Resume progress hint */}
            {!chromeHidden && resumeBanner !== null && (
              <div className="absolute bottom-4 left-4 z-20 flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[#211620]/95 border border-[#f472b6]/40 text-xs shadow-lg">
                <span>
                  Resuming near <strong className="font-mono-num text-[#f9a8d4]">{formatClock(resumeBanner)}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    handleSeekTo(0, 'Restarted from 00:00');
                    setResumeBanner(null);
                  }}
                  className="text-[#cbb0c0] hover:text-white underline text-[11px]"
                >
                  Start over
                </button>
                <button
                  type="button"
                  onClick={() => setResumeBanner(null)}
                  className="text-[#9f8194] hover:text-white"
                  aria-label="Dismiss resume notice"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Safety Warning Overlay if Blocked */}
            {safety.status === 'blocked' && !iframeLoaded && (
              <div className="absolute top-14 left-4 right-4 sm:right-auto sm:max-w-sm p-3 rounded-xl bg-[#3b0c1c]/95 border border-[#fb7185]/40 text-[#fecdd3] text-xs">
                <strong className="block mb-0.5">Safety Alert: Blocked Trigger</strong>
                {safety.reason}
              </div>
            )}

            {/* Lightweight Focus / Pop-up Guard Alert */}
            {popupBannerVisible && (
              <div className="absolute top-4 left-4 right-4 sm:left-auto sm:right-4 sm:max-w-sm z-30 p-3 rounded-xl bg-[#211620] border border-[#fbbf24]/50 text-[#fceef4] text-xs space-y-2 shadow-lg">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-[#fcd34d]">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    Possible pop-up or tab redirect
                  </div>
                  <button
                    type="button"
                    onClick={() => setPopupBannerVisible(false)}
                    className="text-[#9f8194] hover:text-white"
                    aria-label="Dismiss popup alert"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[11px] text-[#cbb0c0]">
                  Close any new tab that opened, or switch to the next server. AdGuard DNS blocks most ad domains on Xbox automatically.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {effectiveServer && (
                    <button
                      type="button"
                      onClick={() => {
                        setPopupBannerVisible(false);
                        tryNextServer(effectiveServer.id, 'Redirect detected.');
                      }}
                      className="px-2.5 py-1 rounded-md bg-[#f472b6] text-[#1b0f17] font-semibold"
                    >
                      Next Server
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPopupBannerVisible(false);
                      setActiveDrawer('shield');
                    }}
                    className="px-2.5 py-1 rounded-md bg-[#2b1d29] border border-[#573a53] text-white"
                  >
                    Xbox DNS Guide
                  </button>
                </div>
              </div>
            )}

            {/* Live Watch Together Reaction Overlay */}
            {liveReaction && (
              <div className="absolute top-6 right-6 z-20 px-4 py-2 rounded-full bg-[#211620]/90 border border-[#f472b6]/60 text-white text-sm font-semibold shadow-2xl animate-fade-in-up">
                {liveReaction}
              </div>
            )}

            {/* Skip Intro / Custom Sensitive Scene Overlay */}
            {activeSkipBanner && (
              <button
                type="button"
                onClick={() => handleSeekTo(activeSkipBanner.endSeconds, `Skipped "${activeSkipBanner.label}"`)}
                className="absolute bottom-6 right-6 z-20 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#f472b6] text-[#1b0f17] text-sm font-semibold shadow-xl hover:brightness-110 transition"
              >
                <FastForward className="w-4 h-4" />
                {activeSkipBanner.label} → {formatClock(activeSkipBanner.endSeconds)}
              </button>
            )}

            {/* Auto-Play Next Episode Countdown */}
            {nextEpCountdown !== null && item.mediaType === 'tv' && (
              <div className="absolute bottom-6 left-6 z-20 p-4 rounded-xl bg-[#211620]/95 border border-[#573a53] shadow-2xl space-y-2.5">
                <p className="text-xs text-[#cbb0c0]">
                  Next episode starting in <span className="font-mono-num text-white font-semibold">{nextEpCountdown}s</span>
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleNextEpisode}
                    className="px-3 py-1.5 rounded-md bg-[#f472b6] text-[#1b0f17] text-xs font-semibold"
                  >
                    Play Next Now
                  </button>
                  <button
                    type="button"
                    onClick={() => setNextEpCountdown(null)}
                    className="px-3 py-1.5 rounded-md bg-[#2b1d29] text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Controls: Clean Quick-Pick Servers + All Servers Popover + Synced Clock */}
          {!chromeHidden && (
            <div className="px-4 py-2.5 bg-[#160f15] border-t border-[#3f2a3c] flex flex-wrap items-center justify-between gap-2.5 text-xs shrink-0">
              {/* Server Options */}
              <div className="flex flex-wrap items-center gap-1.5">
                {inlineServers.map((srv, idx) => (
                  <button
                    key={srv.id}
                    type="button"
                    onClick={() => selectServer(srv)}
                    title={srv.qualityTag ? `${srv.name} — ${srv.qualityTag}` : srv.name}
                    className={`px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                      !useTrailerMode && effectiveServer?.id === srv.id
                        ? 'bg-[#f472b6] text-[#1b0f17]'
                        : 'bg-[#2b1d29] text-[#cbb0c0] hover:text-white hover:bg-[#3f2a3c]'
                    }`}
                  >
                    {srv.name}
                    {idx === 0 || srv.id === 'vidfast' ? ' ★' : ''}
                  </button>
                ))}

                {/* If current server is outside top 4, show it clearly */}
                {!useTrailerMode && effectiveServer && !currentInInline && (
                  <span className="px-2.5 py-1.5 rounded-md font-medium bg-[#f472b6] text-[#1b0f17] whitespace-nowrap">
                    {effectiveServer.name}
                  </span>
                )}

                {/* All Servers Popover */}
                <div ref={serverMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setShowServerMenu((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border font-medium whitespace-nowrap transition-colors ${
                      showServerMenu
                        ? 'bg-[#3f2a3c] border-[#f472b6] text-white'
                        : 'bg-[#211620] border-[#573a53] text-[#fceef4] hover:border-[#f472b6]'
                    }`}
                  >
                    <Server className="w-3.5 h-3.5 text-[#f472b6]" />
                    <span>All {rankedServers.length}</span>
                    <ChevronDown className="w-3 h-3" />
                  </button>

                  {showServerMenu && (
                    <div className="absolute left-0 bottom-10 z-50 w-72 sm:w-80 rounded-xl bg-[#1e131d] border border-[#573a53] shadow-2xl overflow-hidden">
                      <div className="px-3 py-2 border-b border-[#3f2a3c] flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-white">
                          Streaming Servers ({rankedServers.length})
                        </span>
                        {onOpenSettings && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowServerMenu(false);
                              handleCloseAndSave();
                              onOpenSettings();
                            }}
                            className="inline-flex items-center gap-1 text-[11px] text-[#f9a8d4] hover:underline"
                          >
                            <Settings className="w-3 h-3" /> Manage
                          </button>
                        )}
                      </div>
                      <div className="max-h-72 overflow-y-auto divide-y divide-[#3f2a3c]/60">
                        {rankedServers.map((srv, idx) => {
                          const isActive = !useTrailerMode && effectiveServer?.id === srv.id;
                          const st = formatServerStats(srv);
                          return (
                            <button
                              key={srv.id}
                              type="button"
                              onClick={() => selectServer(srv)}
                              className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors ${
                                isActive ? 'bg-[#f472b6]/15 text-white' : 'hover:bg-[#2b1d29] text-[#fceef4]'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 font-medium text-xs truncate">
                                  <span className="text-[10px] font-mono-num text-[#9f8194] w-4">{idx + 1}.</span>
                                  <span>{srv.name}</span>
                                  {(idx === 0 || srv.id === 'vidfast') && (
                                    <span className="text-[#f472b6] text-[10px]">★</span>
                                  )}
                                  {srv.prefersImdb && (
                                    <span className="text-[9px] px-1 rounded bg-[#2b1d29] text-[#f9a8d4] border border-[#573a53]">
                                      IMDb
                                    </span>
                                  )}
                                </div>
                                {srv.qualityTag && (
                                  <div className="pl-5 text-[10px] text-[#9f8194]">{srv.qualityTag}</div>
                                )}
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {st && (
                                  <span className="text-[10px] font-mono-num text-[#cbb0c0]">
                                    {st.rate}% · {st.latency}ms
                                  </span>
                                )}
                                {isActive && <Check className="w-3.5 h-3.5 text-[#f472b6]" />}
                              </div>
                            </button>
                          );
                        })}
                        {trailerVideo && (
                          <button
                            type="button"
                            onClick={() => {
                              setUseTrailerMode(true);
                              setIframeError(null);
                              setShowServerMenu(false);
                            }}
                            className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors ${
                              useTrailerMode ? 'bg-[#f472b6]/15 text-white' : 'hover:bg-[#2b1d29] text-[#fceef4]'
                            }`}
                          >
                            <span className="text-xs font-medium pl-5">YouTube Trailer (Ad-free fallback)</span>
                            {useTrailerMode && <Check className="w-3.5 h-3.5 text-[#f472b6]" />}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {trailerVideo && (
                  <button
                    type="button"
                    onClick={() => {
                      setUseTrailerMode(true);
                      setIframeError(null);
                    }}
                    className={`hidden sm:inline-flex px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                      useTrailerMode
                        ? 'bg-[#f472b6] text-[#1b0f17]'
                        : 'bg-[#2b1d29] text-[#cbb0c0] hover:text-white'
                    }`}
                  >
                    Trailer
                  </button>
                )}

                {!useTrailerMode && effectiveServer && (
                  <>
                    <button
                      type="button"
                      onClick={reloadCurrentServer}
                      className="p-1.5 rounded-md bg-[#2b1d29] hover:bg-[#3f2a3c] text-[#cbb0c0] hover:text-white"
                      title="Reload current server (R)"
                      aria-label="Reload current server"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => tryNextServer(effectiveServer.id, 'Manual switch.')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#573a53] text-[#cbb0c0] hover:text-white hover:border-[#f472b6] whitespace-nowrap"
                      title="Switch to next server"
                    >
                      Next Server
                    </button>
                  </>
                )}
              </div>

              {/* Shared Synced Watch-Time Clock */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePlayTimer}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#2b1d29] hover:bg-[#3f2a3c] font-medium"
                  title="Play / Pause synced timer (Space)"
                >
                  {isPlayingTimer ? (
                    <Pause className="w-3.5 h-3.5 text-[#f9a8d4]" />
                  ) : (
                    <Play className="w-3.5 h-3.5 text-[#f9a8d4]" />
                  )}
                  <span className="font-mono-num">{formatClock(clockSeconds)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSeekTo(clockSeconds + 85, 'Skipped Intro (+1:25)')}
                  className="px-2 py-1.5 rounded-md bg-[#2b1d29] hover:bg-[#3f2a3c] text-[#cbb0c0] whitespace-nowrap"
                  title="Skip Intro (+85s)"
                >
                  Skip Intro
                </button>
                <button
                  type="button"
                  onClick={() => handleSeekTo(Math.max(0, clockSeconds - 15))}
                  className="p-1.5 rounded-md bg-[#2b1d29] hover:bg-[#3f2a3c]"
                  title="Back 15s"
                  aria-label="Back 15 seconds"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!jumpInput.trim()) return;
                    handleSeekTo(parseClockInput(jumpInput));
                    setJumpInput('');
                  }}
                  className="hidden sm:flex items-center gap-1"
                >
                  <input
                    type="text"
                    value={jumpInput}
                    onChange={(e) => setJumpInput(e.target.value)}
                    placeholder="MM:SS"
                    className="w-16 px-2 py-1 rounded bg-[#211620] border border-[#573a53] font-mono-num text-[11px] text-white"
                  />
                  <button
                    type="submit"
                    className="px-2 py-1 rounded bg-[#2b1d29] hover:bg-[#3f2a3c] text-[11px]"
                  >
                    Sync
                  </button>
                </form>
                {item.mediaType === 'tv' && (
                  <button
                    type="button"
                    onClick={() => setNextEpCountdown(8)}
                    className="hidden xl:inline-flex px-2 py-1.5 rounded-md bg-[#2b1d29] hover:bg-[#3f2a3c] text-[#f9a8d4] whitespace-nowrap"
                  >
                    Auto-Next (8s)
                  </button>
                )}
              </div>
            </div>
          )}

          {!chromeHidden && iframeError && (
            <div className="px-4 py-1.5 bg-[#352307] text-[#fcd34d] text-[11px] flex items-center justify-between gap-2 shrink-0">
              <span>{iframeError}</span>
              <button
                type="button"
                onClick={() => setIframeError(null)}
                className="text-[#fcd34d]/80 hover:text-white"
                aria-label="Dismiss status message"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        {/* Episode Selector Drawer (TV Shows) */}
        {!chromeHidden && activeDrawer === 'episodes' && item.mediaType === 'tv' && (
          <aside className="w-72 sm:w-80 bg-[#160f15] border-l border-[#3f2a3c] flex flex-col shrink-0">
            <div className="p-3 border-b border-[#3f2a3c] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-semibold text-[#fceef4]">Episodes</span>
                  {episodes.length > 0 && (
                    <span className="text-[10px] font-mono-num text-[#f9a8d4]">
                      {watchedInSeason}/{episodes.length}
                    </span>
                  )}
                </div>
                <select
                  value={season}
                  onChange={(e) => {
                    const s = Number(e.target.value);
                    setSeason(s);
                    setEpisode(1);
                    setClockSeconds(0);
                    setIframeLoaded(false);
                    if (activeRoom) {
                      void pushRoomUpdate({
                        seasonNumber: s,
                        episodeNumber: 1,
                        positionSeconds: 0,
                        lastActionLabel: `Switched to S${s}E1`,
                      });
                    }
                  }}
                  className="rounded-md bg-[#2b1d29] border border-[#573a53] px-2 py-1 text-xs text-white"
                >
                  {(
                    detail?.seasons || [
                      { id: 1, season_number: season, name: `Season ${season}`, episode_count: episodes.length },
                    ]
                  ).map((s) => (
                    <option key={s.id} value={s.season_number}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="w-3 h-3 text-[#9f8194] absolute left-2 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={epSearch}
                    onChange={(e) => setEpSearch(e.target.value)}
                    placeholder="Find episode…"
                    className="w-full pl-6 pr-2 py-1 rounded-md bg-[#211620] border border-[#3f2a3c] text-[11px] text-white placeholder:text-[#9f8194]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setEpUnwatchedOnly((v) => !v)}
                  className={`px-2 py-1 rounded-md text-[10px] font-medium border whitespace-nowrap ${
                    epUnwatchedOnly
                      ? 'bg-[#f472b6] text-[#1b0f17] border-[#f472b6]'
                      : 'bg-[#211620] text-[#cbb0c0] border-[#3f2a3c] hover:text-white'
                  }`}
                >
                  Unwatched
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {visibleEpisodes.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#9f8194]">
                  No episodes match your filter.
                </div>
              ) : (
                visibleEpisodes.map((ep) => {
                  const active = ep.episode_number === episode;
                  const watched = isEpisodeWatched(item.mediaKey, ep.season_number, ep.episode_number);
                  const thumb = tmdbImg(ep.still_path, 'w185');
                  return (
                    <div
                      key={ep.id}
                      className={`flex gap-2.5 p-2 rounded-lg border transition-colors ${
                        active
                          ? 'bg-[#2b1d29] border-[#f472b6]'
                          : 'bg-[#211620] border-[#3f2a3c] hover:border-[#573a53]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectEpisode(ep)}
                        className="w-20 aspect-video rounded overflow-hidden bg-[#160f15] shrink-0"
                      >
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={ep.name}
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#9f8194] text-[10px]">
                            E{ep.episode_number}
                          </div>
                        )}
                      </button>
                      <div className="flex-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => handleSelectEpisode(ep)}
                          className="text-xs font-medium text-left text-white truncate block w-full"
                        >
                          {ep.episode_number}. {ep.name}
                        </button>
                        <p className="text-[11px] text-[#9f8194] line-clamp-2 mt-0.5">
                          {ep.overview || 'Episode summary unavailable.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          toggleEpisodeWatched({
                            mediaKey: item.mediaKey,
                            tmdbId: item.tmdbId,
                            title: item.title,
                            posterPath: item.posterPath || '',
                            backdropPath: item.backdropPath || '',
                            seasonNumber: ep.season_number,
                            episodeNumber: ep.episode_number,
                            episodeTitle: ep.name,
                          })
                        }
                        className={`self-start p-1 rounded ${
                          watched ? 'text-[#4ade80]' : 'text-[#9f8194] hover:text-white'
                        }`}
                        title={watched ? 'Watched' : 'Mark episode watched'}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}

        {/* Ad-Reduction, Focus Guard & Xbox DNS Guide Drawer */}
        {!chromeHidden && activeDrawer === 'shield' && (
          <aside className="w-72 sm:w-80 bg-[#160f15] border-l border-[#3f2a3c] flex flex-col shrink-0 overflow-y-auto p-4 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-[#3f2a3c] pb-2.5">
              <div className="flex items-center gap-1.5 font-semibold text-white text-sm">
                <Shield className="w-4 h-4 text-[#f472b6]" />
                Ad Shield &amp; DNS Guide
              </div>
              <button
                type="button"
                onClick={() => setActiveDrawer('none')}
                className="p-1 rounded text-[#9f8194] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[#cbb0c0] leading-relaxed">
              Sandbox is kept <strong className="text-white">off by default</strong> so VidFast &amp; backups play smoothly on desktop and Xbox. Since browsers cannot modify third-party iframes directly, the best real ad protection is DNS-level or browser blocking.
            </p>

            <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#211620] border border-[#3f2a3c] cursor-pointer">
              <div>
                <div className="font-medium text-white">Focus / Redirect Guard</div>
                <div className="text-[11px] text-[#9f8194]">Flags unexpected tab redirects ({popupAlertCount})</div>
              </div>
              <input
                type="checkbox"
                checked={focusGuardEnabled}
                onChange={(e) => setFocusGuardEnabled(e.target.checked)}
                className="accent-[#f472b6] w-4 h-4"
              />
            </label>

            <div className="space-y-2 p-3 rounded-xl bg-[#211620] border border-[#3f2a3c]">
              <div className="font-semibold text-[#f9a8d4]">Xbox One / Series X|S (Best Fix)</div>
              <p className="text-[11px] text-[#cbb0c0]">
                Settings → General → Network → Advanced → DNS settings → <strong className="text-white">Manual</strong>:
              </p>
              <div className="space-y-1.5">
                {[
                  { label: 'Primary DNS', value: '94.140.14.14' },
                  { label: 'Secondary DNS', value: '94.140.15.15' },
                ].map((dns) => (
                  <div key={dns.value} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-[#160f15] border border-[#573a53]">
                    <div>
                      <span className="text-[10px] text-[#9f8194] block">{dns.label}</span>
                      <span className="font-mono-num text-white font-semibold">{dns.value}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyDnsValue(dns.label, dns.value)}
                      className="px-2 py-1 rounded bg-[#2b1d29] hover:bg-[#3f2a3c] text-[#f9a8d4] text-[11px]"
                    >
                      {copiedDns === dns.value ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-[#9f8194]">
                Blocks most pop-up &amp; ad domains across Xbox Edge automatically (AdGuard public DNS).
              </p>
            </div>

            <div className="space-y-1.5 p-3 rounded-xl bg-[#211620] border border-[#3f2a3c]">
              <div className="font-semibold text-white">Desktop &amp; Phone Tips</div>
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-[#cbb0c0]">
                <li><strong className="text-white">uBlock Origin</strong> on Firefox or Edge stops pop-ups inside embeds completely.</li>
                <li><strong className="text-white">Brave Browser</strong> blocks redirect pop-unders out of the box.</li>
                <li><strong className="text-white">YouTube Trailer</strong> button is always 100% popup-free.</li>
              </ul>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
