import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  FastForward,
  Film,
  Link2,
  ListVideo,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  SkipForward,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { fetchMediaDetail, fetchSeasonEpisodes } from '../lib/api';
import { formatClock, parseClockInput, rankServers, resolveEmbedUrl, tmdbImg } from '../lib/safety';
import { EpisodeItem, MediaDetail, MediaSummary } from '../types';
import { SafetyBadge } from './ui/Primitives';

interface VideoPlayerModalProps {
  open: boolean;
  item: MediaSummary | MediaDetail | null;
  initialSeason?: number;
  initialEpisode?: number;
  preferTrailer?: boolean;
  onClose: () => void;
  onSwitchMedia?: (mediaType: 'movie' | 'tv', tmdbId: number, season: number, episode: number) => void;
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  open,
  item,
  initialSeason = 1,
  initialEpisode = 1,
  preferTrailer = false,
  onClose,
  onSwitchMedia,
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

  const [detail, setDetail] = useState<MediaDetail | null>(null);
  const [season, setSeason] = useState(initialSeason);
  const [episode, setEpisode] = useState(initialEpisode);
  const [episodes, setEpisodes] = useState<EpisodeItem[]>([]);
  const [showDrawer, setShowDrawer] = useState(false);
  const [theaterMode, setTheaterMode] = useState(false);
  const [useTrailerMode, setUseTrailerMode] = useState(preferTrailer);
  const [autoFailoverTried, setAutoFailoverTried] = useState<Set<string>>(new Set());

  const rankedServers = useMemo(
    () => rankServers(workspace.settings.servers, workspace.settings.serverStats),
    [workspace.settings.servers, workspace.settings.serverStats]
  );

  const [serverId, setServerId] = useState<string>(rankedServers[0]?.id || '');
  const [iframeLoaded, setIframeLoaded] = useState(false);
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
  const [showAdShieldDrawer, setShowAdShieldDrawer] = useState(false);
  const [focusGuardEnabled, setFocusGuardEnabled] = useState(true);
  const [popupAlertCount, setPopupAlertCount] = useState(0);
  const [popupBannerVisible, setPopupBannerVisible] = useState(false);
  const [copiedDns, setCopiedDns] = useState<string | null>(null);
  const lastBlurAtRef = useRef<number>(0);
  const lastAppliedRoomActionRef = useRef<string>('');
  const reactionTimerRef = useRef<number | null>(null);

  const showReaction = useCallback((label: string) => {
    setLiveReaction(label);
    if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
    reactionTimerRef.current = window.setTimeout(() => setLiveReaction(null), 3200);
  }, []);

  // Hydrate initial state when player opens
  useEffect(() => {
    if (!open || !item) return;
    const savedProg = workspace.progress[item.mediaKey];
    const s = initialSeason || savedProg?.seasonNumber || 1;
    const ep = initialEpisode || savedProg?.episodeNumber || 1;
    setSeason(s);
    setEpisode(ep);
    setUseTrailerMode(preferTrailer);
    setAutoFailoverTried(new Set());
    setClockSeconds(savedProg?.progressSeconds || 0);
    setIsPlayingTimer(false);
    setNextEpCountdown(null);
    setShowDrawer(item.mediaType === 'tv');
    if (rankedServers.length > 0 && !rankedServers.some((rs) => rs.id === serverId)) {
      setServerId(rankedServers[0].id);
    }
    fetchMediaDetail(item.mediaType, item.tmdbId)
      .then((d) => {
        setDetail(d);
      })
      .catch(() => setDetail(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item?.mediaKey, initialSeason, initialEpisode, preferTrailer]);

  // Fetch season episodes for TV
  useEffect(() => {
    if (!open || !item || item.mediaType !== 'tv') return;
    fetchSeasonEpisodes(item.tmdbId, season)
      .then(setEpisodes)
      .catch(() => setEpisodes([]));
  }, [open, item, season]);

  // Active room incoming sync
  useEffect(() => {
    if (!open || !activeRoom || !item) return;
    const actionSig = `${activeRoom.anchorTimestampMs}_${activeRoom.mediaKey}_${activeRoom.seasonNumber}_${activeRoom.episodeNumber}_${activeRoom.isPlaying}`;
    if (lastAppliedRoomActionRef.current === actionSig) return;
    lastAppliedRoomActionRef.current = actionSig;

    // Only react to remote actions (not our own echo)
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
    const id = window.setInterval(() => {
      setClockSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, isPlayingTimer]);

  // Xbox-safe Focus / Redirect Guard (detects unexpected tab focus steals without breaking embeds)
  useEffect(() => {
    if (!open || !focusGuardEnabled || useTrailerMode) return;
    const onBlur = () => {
      lastBlurAtRef.current = Date.now();
    };
    const onFocus = () => {
      const elapsed = Date.now() - lastBlurAtRef.current;
      // Ignore super quick browser chrome glitches and long AFK tab switches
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
      watchedEpisodes: workspace.progress[item.mediaKey]?.watchedEpisodes || [],
      lastWatchedAt: new Date().toISOString(),
    });
  }, [open, item, clockSeconds, episodes, episode, season, detail?.runtime, saveProgress, workspace.progress]);

  // Failover helper
  const tryNextServer = useCallback(
    (failedId: string, reason?: string) => {
      const nextTried = new Set(autoFailoverTried);
      nextTried.add(failedId);
      setAutoFailoverTried(nextTried);
      recordServerAttempt(failedId, false, Date.now() - loadStartRef.current);

      const candidate = rankedServers.find((s) => !nextTried.has(s.id));
      if (candidate) {
        setServerId(candidate.id);
        setIframeLoaded(false);
        setIframeError(reason ? `${reason} Switched to ${candidate.name}.` : `Switched to ${candidate.name}.`);
        loadStartRef.current = Date.now();
        if (activeRoom) {
          void pushRoomUpdate({ serverId: candidate.id, lastActionLabel: `Switched to ${candidate.name}` });
        }
      } else {
        setUseTrailerMode(true);
        setIframeError('No embed server responded — switched to official YouTube trailer fallback.');
      }
    },
    [autoFailoverTried, rankedServers, recordServerAttempt, activeRoom, pushRoomUpdate]
  );

  const handleNextEpisode = useCallback(() => {
    if (!item || item.mediaType !== 'tv') return;
    const nextEp = episode + 1;
    const existsInSeason = episodes.some((e) => e.episode_number === nextEp);
    setNextEpCountdown(null);
    setClockSeconds(0);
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

  // Keyboard shortcuts
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key.toLowerCase() === 't') {
        setTheaterMode((v) => !v);
      } else if (e.key.toLowerCase() === 'n' && item?.mediaType === 'tv') {
        handleNextEpisode();
      } else if (e.key === ' ') {
        e.preventDefault();
        handleTogglePlayTimer();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, item?.mediaType, handleNextEpisode, handleTogglePlayTimer]);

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

  // If an IMDb-only server (like VidSrc CC) has no IMDb ID for this title, silently pick the first TMDB-capable server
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

  const handleCloseAndSave = () => {
    const estDuration =
      item.mediaType === 'tv'
        ? (currentEp?.runtime || 45) * 60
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
      episodeTitle: currentEp?.name || '',
      progressSeconds: clockSeconds,
      durationSeconds: estDuration,
      watchedEpisodes: workspace.progress[item.mediaKey]?.watchedEpisodes || [],
      lastWatchedAt: new Date().toISOString(),
    });
    onClose();
  };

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

  return (
    <div className="fixed inset-0 z-50 bg-[#0d070c] text-[#fceef4] flex flex-col">
      {/* Top Player Chrome */}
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
          <button
            type="button"
            onClick={() => setShowAdShieldDrawer((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              showAdShieldDrawer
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
                onClick={handleNextEpisode}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#2b1d29] hover:bg-[#3f2a3c] text-xs font-medium whitespace-nowrap"
                title="Next Episode (N)"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Next Ep</span>
              </button>
              <button
                type="button"
                onClick={() => setShowDrawer((v) => !v)}
                className={`p-1.5 rounded-lg transition-colors ${
                  showDrawer ? 'bg-[#f472b6]/25 text-[#f9a8d4]' : 'bg-[#2b1d29] hover:bg-[#3f2a3c]'
                }`}
                title="Episodes Drawer"
              >
                <ListVideo className="w-4 h-4" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setTheaterMode((v) => !v)}
            className="hidden sm:inline-flex p-1.5 rounded-lg bg-[#2b1d29] hover:bg-[#3f2a3c]"
            title="Theater Mode (T)"
          >
            {theaterMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Optional Watch Together Sync Bar */}
      {(showWatchTogetherBar || activeRoom) && (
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

      {/* Main Stage + Optional TV Episode Drawer */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 relative bg-black">
          <div className="flex-1 relative w-full h-full">
            {embedUrl ? (
              <iframe
                key={embedUrl}
                src={embedUrl}
                title={item.title}
                allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                allowFullScreen
                referrerPolicy="no-referrer"
                {...(!useTrailerMode && effectiveServer?.sandbox
                  ? { sandbox: 'allow-scripts allow-same-origin allow-forms allow-presentation' }
                  : {})}
                onLoad={() => {
                  setIframeLoaded(true);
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

            {/* Safety Warning Overlay if Blocked */}
            {safety.status === 'blocked' && !iframeLoaded && (
              <div className="absolute top-4 left-4 right-4 sm:right-auto sm:max-w-sm p-3 rounded-xl bg-[#3b0c1c]/92 border border-[#fb7185]/40 text-[#fecdd3] text-xs backdrop-blur-md">
                <strong className="block mb-0.5">Safety Alert: Blocked Trigger</strong>
                {safety.reason}
              </div>
            )}

            {/* Lightweight Focus / Pop-up Guard Alert (Xbox-safe, never blocks video) */}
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
                  Close any new tab that opened, or switch to the next server. Set AdGuard DNS on Xbox/router to block most ad domains automatically.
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
                      setShowAdShieldDrawer(true);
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

          {/* Bottom Controls: Server Selector + Synced Clock + Quick Skip Buttons */}
          <div className="px-4 py-2.5 bg-[#160f15] border-t border-[#3f2a3c] flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
            {/* Server Options */}
            <div className="flex flex-wrap items-center gap-1.5">
              {rankedServers.map((srv, idx) => (
                <button
                  key={srv.id}
                  type="button"
                  onClick={() => {
                    setUseTrailerMode(false);
                    setServerId(srv.id);
                    setIframeLoaded(false);
                    setIframeError(null);
                    loadStartRef.current = Date.now();
                    if (activeRoom) {
                      void pushRoomUpdate({ serverId: srv.id, lastActionLabel: `Switched to ${srv.name}` });
                    }
                  }}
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
              {trailerVideo && (
                <button
                  type="button"
                  onClick={() => {
                    setUseTrailerMode(true);
                    setIframeError(null);
                  }}
                  className={`px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                    useTrailerMode
                      ? 'bg-[#f472b6] text-[#1b0f17]'
                      : 'bg-[#2b1d29] text-[#cbb0c0] hover:text-white'
                  }`}
                >
                  YouTube Trailer
                </button>
              )}
              {!useTrailerMode && activeServer && (
                <button
                  type="button"
                  onClick={() => tryNextServer(activeServer.id, 'Manual server failover.')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#573a53] text-[#cbb0c0] hover:text-white whitespace-nowrap"
                  title="Switch to next reliable server"
                >
                  <RefreshCw className="w-3 h-3" />
                  Next Server
                </button>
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
                {isPlayingTimer ? <Pause className="w-3.5 h-3.5 text-[#f9a8d4]" /> : <Play className="w-3.5 h-3.5 text-[#f9a8d4]" />}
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
                  className="hidden lg:inline-flex px-2 py-1.5 rounded-md bg-[#2b1d29] hover:bg-[#3f2a3c] text-[#f9a8d4] whitespace-nowrap"
                >
                  Auto-Next (8s)
                </button>
              )}
            </div>
          </div>

          {iframeError && (
            <div className="px-4 py-1.5 bg-[#352307] text-[#fcd34d] text-[11px] shrink-0">
              {iframeError}
            </div>
          )}
        </div>

        {/* Episode Selector Drawer (TV Shows) */}
        {showDrawer && item.mediaType === 'tv' && (
          <aside className="w-72 sm:w-80 bg-[#160f15] border-l border-[#3f2a3c] flex flex-col shrink-0">
            <div className="p-3 border-b border-[#3f2a3c] flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#fceef4]">Episodes</span>
              <select
                value={season}
                onChange={(e) => {
                  const s = Number(e.target.value);
                  setSeason(s);
                  setEpisode(1);
                  setClockSeconds(0);
                }}
                className="rounded-md bg-[#2b1d29] border border-[#573a53] px-2 py-1 text-xs text-white"
              >
                {(detail?.seasons || [{ id: 1, season_number: season, name: `Season ${season}`, episode_count: episodes.length }]).map(
                  (s) => (
                    <option key={s.id} value={s.season_number}>
                      {s.name}
                    </option>
                  )
                )}
              </select>
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {episodes.map((ep) => {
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
                      onClick={() => {
                        setEpisode(ep.episode_number);
                        setClockSeconds(0);
                        if (activeRoom) {
                          void pushRoomUpdate({
                            seasonNumber: ep.season_number,
                            episodeNumber: ep.episode_number,
                            positionSeconds: 0,
                            lastActionLabel: `Switched to S${ep.season_number}E${ep.episode_number}`,
                          });
                        }
                      }}
                      className="w-20 aspect-video rounded overflow-hidden bg-[#160f15] shrink-0"
                    >
                      {thumb ? (
                        <img src={thumb} alt={ep.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#9f8194] text-[10px]">
                          E{ep.episode_number}
                        </div>
                      )}
                    </button>
                    <div className="flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEpisode(ep.episode_number);
                          setClockSeconds(0);
                        }}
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
              })}
            </div>
          </aside>
        )}
        {/* Ad-Reduction, Focus Guard & Xbox DNS Guide Drawer */}
        {showAdShieldDrawer && (
          <aside className="w-72 sm:w-80 bg-[#160f15] border-l border-[#3f2a3c] flex flex-col shrink-0 overflow-y-auto p-4 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-[#3f2a3c] pb-2.5">
              <div className="flex items-center gap-1.5 font-semibold text-white text-sm">
                <Shield className="w-4 h-4 text-[#f472b6]" />
                Ad Shield &amp; DNS Guide
              </div>
              <button
                type="button"
                onClick={() => setShowAdShieldDrawer(false)}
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
