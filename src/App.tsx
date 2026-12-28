import React, { useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Home,
  ListOrdered,
  Moon,
  Save,
  Search,
  Sun,
  Tv,
  Undo2,
  User,
  X,
} from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { AppRoute, BrowseParams, DiaryLog, MediaDetail, MediaSummary, WatchRoomState } from './types';
import { BowMark, ErrorBoundary } from './components/ui/Primitives';
import { SearchModal } from './components/SearchModal';
import { DetailModal } from './components/DetailModal';
import { LogModal } from './components/LogModal';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { SurpriseDoubleModal } from './components/SurpriseDoubleModal';
import { WatchTogetherModal } from './components/WatchTogetherModal';
import { ProfilePickerModal } from './components/ProfilePickerModal';
import { HomeView } from './views/HomeView';
import { BrowseGridView } from './views/BrowseGridView';
import { WatchlistView } from './views/WatchlistView';
import { ListsView } from './views/ListsView';
import { DiaryView } from './views/DiaryView';
import { ProfileView } from './views/ProfileView';
import { SettingsView } from './views/SettingsView';

const NAV_ITEMS: Array<{ id: AppRoute; label: string; icon: React.ReactNode }> = [
  { id: 'home', label: 'Home', icon: <Home className="w-4 h-4" /> },
  { id: 'watchlist', label: 'Watchlist', icon: <Bookmark className="w-4 h-4" /> },
  { id: 'lists', label: 'Lists', icon: <ListOrdered className="w-4 h-4" /> },
  { id: 'diary', label: 'Diary', icon: <BookOpen className="w-4 h-4" /> },
  { id: 'profile', label: 'Profile', icon: <User className="w-4 h-4" /> },
];

const AppShell: React.FC = () => {
  const {
    theme,
    toggleTheme,
    isDirty,
    dirtyCount,
    isSaving,
    saveNow,
    discardChanges,
    hasRecoverableDraft,
    recoverDraft,
    discardRecoverableDraft,
    undoAction,
    triggerUndo,
    dismissUndo,
    completionPrompt,
    dismissCompletionPrompt,
    confirmRemoveCompleted,
    toasts,
    startWatchRoom,
    activeRoom,
    activeProfile,
    setProfilePickerOpen,
    liteMode,
    toggleLiteMode,
  } = useApp();

  const [route, setRoute] = useState<AppRoute>('home');
  const [browseParams, setBrowseParams] = useState<BrowseParams | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [detailItem, setDetailItem] = useState<MediaSummary | null>(null);
  const [logTarget, setLogTarget] = useState<{ item: MediaSummary | MediaDetail; existingLog?: DiaryLog | null } | null>(null);
  const [playerState, setPlayerState] = useState<{
    open: boolean;
    item: MediaSummary | MediaDetail | null;
    season: number;
    episode: number;
    preferTrailer: boolean;
  }>({ open: false, item: null, season: 1, episode: 1, preferTrailer: false });
  const [surpriseOpen, setSurpriseOpen] = useState(false);
  const [surprisePool, setSurprisePool] = useState<MediaSummary[]>([]);
  const [watchTogetherOpen, setWatchTogetherOpen] = useState(false);

  const openPlay = (
    item: MediaSummary | MediaDetail,
    season = 1,
    episode = 1,
    preferTrailer = false
  ) => {
    setDetailItem(null);
    setPlayerState({ open: true, item, season, episode, preferTrailer });
  };

  const handleLinkWatchTime = async (item: MediaSummary | MediaDetail, season = 1, episode = 1) => {
    if (!activeRoom) {
      await startWatchRoom({
        mediaKey: item.mediaKey,
        mediaType: item.mediaType,
        tmdbId: item.tmdbId,
        title: item.title,
        seasonNumber: item.mediaType === 'tv' ? season : 0,
        episodeNumber: item.mediaType === 'tv' ? episode : 0,
        serverId: '',
        positionSeconds: 0,
      });
    }
    openPlay(item, season, episode, false);
  };

  const openRoomInPlayer = (room: WatchRoomState) => {
    const summary: MediaSummary = {
      mediaKey: room.mediaKey,
      tmdbId: room.tmdbId,
      mediaType: room.mediaType,
      title: room.title,
      overview: '',
      posterPath: '',
      backdropPath: '',
      releaseDate: '',
      releaseYear: '',
      voteAverage: 0,
      voteCount: 0,
      genreIds: [],
    };
    openPlay(summary, room.seasonNumber || 1, room.episodeNumber || 1, false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--canvas)] text-[var(--ink)] transition-colors duration-200">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-16 border-b border-[var(--hairline)] bg-[var(--canvas)]/90 backdrop-blur-md">
        <div className="max-w-[1440px] h-full mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single wordmark */}
          <button
            type="button"
            onClick={() => setRoute('home')}
            className="inline-flex items-center gap-2 font-display text-xl font-bold tracking-tight text-[var(--ink)] whitespace-nowrap shrink-0"
          >
            <BowMark className="w-6 h-4 text-[var(--accent)]" />
            <span>ccwi</span>
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {NAV_ITEMS.map((nav) => {
              const active = route === nav.id || (nav.id === 'home' && route === 'browse');
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setRoute(nav.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors ${
                    active ? 'text-[var(--accent)] font-semibold' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {nav.label}
                  {active && (
                    <span className="absolute left-0 right-0 -bottom-0.5 h-0.5 rounded-full bg-[var(--accent)]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Search + Profile Avatar Switcher */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search</span>
            </button>
            <button
              type="button"
              onClick={() => setProfilePickerOpen(true)}
              title={`Switch profile (${activeProfile.name})`}
              aria-label={`Switch profile from ${activeProfile.name}`}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border text-lg transition-colors shrink-0 hover:brightness-95"
              style={{
                backgroundColor: `${activeProfile.accentColor}20`,
                borderColor: activeProfile.accentColor,
              }}
            >
              {activeProfile.avatarEmoji}
            </button>
          </div>
        </div>
      </header>

      {/* Unsaved Draft Recovery Banner */}
      {hasRecoverableDraft && (
        <div className="bg-[var(--accent-soft)] border-b border-[var(--hairline-strong)] px-4 py-2.5">
          <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[var(--ink)] font-medium">
              We found unsaved local edits from an earlier session. Recover them before saving?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={recoverDraft}
                className="px-3 py-1 rounded-md bg-[var(--accent)] text-[var(--accent-ink)] font-semibold"
              >
                Recover Draft
              </button>
              <button
                type="button"
                onClick={discardRecoverableDraft}
                className="px-2.5 py-1 rounded-md text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Route Viewport */}
      <main className="flex-1">
        {route === 'home' && (
          <HomeView
            onOpenDetail={(item) => setDetailItem(item)}
            onPlay={(item, s, e) => openPlay(item, s, e, false)}
            onLog={(item) => setLogTarget({ item })}
            onSeeAll={(params) => {
              setBrowseParams(params);
              setRoute('browse');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenSurprise={(pool) => {
              setSurprisePool(pool);
              setSurpriseOpen(true);
            }}
            onOpenWatchTogether={() => setWatchTogetherOpen(true)}
            onOpenSettings={() => setRoute('settings')}
          />
        )}

        {route === 'browse' && browseParams && (
          <BrowseGridView
            params={browseParams}
            onBack={() => setRoute('home')}
            onOpenDetail={(item) => setDetailItem(item)}
            onPlay={(item) => openPlay(item, 1, 1, false)}
            onLog={(item) => setLogTarget({ item })}
          />
        )}

        {route === 'watchlist' && (
          <WatchlistView
            onOpenDetail={(item) => setDetailItem(item)}
            onPlay={(item) => openPlay(item, 1, 1, false)}
            onLog={(item) => setLogTarget({ item })}
            onOpenSearch={() => setSearchOpen(true)}
          />
        )}

        {route === 'lists' && (
          <ListsView
            onOpenDetail={(item) => setDetailItem(item)}
            onPlay={(item) => openPlay(item, 1, 1, false)}
            onLog={(item) => setLogTarget({ item })}
          />
        )}

        {route === 'diary' && (
          <DiaryView
            onOpenDetail={(item) => setDetailItem(item)}
            onEditLog={(log) =>
              setLogTarget({
                item: {
                  mediaKey: log.mediaKey,
                  tmdbId: log.tmdbId,
                  mediaType: log.mediaType,
                  title: log.title,
                  overview: '',
                  posterPath: log.posterPath,
                  backdropPath: '',
                  releaseDate: log.releaseYear,
                  releaseYear: log.releaseYear,
                  voteAverage: 0,
                  voteCount: 0,
                  genreIds: log.genres?.map((g) => g.id) || [],
                  genres: log.genres,
                  runtime: log.runtime,
                },
                existingLog: log,
              })
            }
            onOpenSearch={() => setSearchOpen(true)}
          />
        )}

        {route === 'profile' && (
          <ProfileView
            onOpenDetail={(item) => setDetailItem(item)}
            onOpenSettings={() => setRoute('settings')}
          />
        )}

        {route === 'settings' && <SettingsView />}
      </main>

      {/* Quiet Editorial Footer with Day/Night Toggle & Settings */}
      <footer className="border-t border-[var(--hairline)] bg-[var(--surface-soft)]/40 py-6 px-4 sm:px-6 lg:px-8 mb-14 md:mb-0">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--ink-muted)]">
          <span>Can Chelsea Watch It · Chelsea &amp; Haron Cinema Sanctuary</span>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setProfilePickerOpen(true)}
              className="hover:text-[var(--accent)] transition-colors"
            >
              Switch Profile ({activeProfile.name})
            </button>
            <button
              type="button"
              onClick={toggleLiteMode}
              className={`inline-flex items-center gap-1.5 transition-colors ${
                liteMode ? 'text-[var(--accent)] font-semibold' : 'hover:text-[var(--accent)]'
              }`}
            >
              <Tv className="w-3.5 h-3.5" />
              {liteMode ? 'Xbox / TV Lite: On' : 'Xbox / TV Lite'}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 hover:text-[var(--accent)] transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {theme === 'dark' ? 'Day Blush' : 'Night Plum'}
            </button>
            <button
              type="button"
              onClick={() => setRoute('settings')}
              className="hover:text-[var(--accent)] transition-colors"
            >
              Settings & Backup
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation (stays compact under 15% viewport height) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-[var(--surface)]/95 backdrop-blur-md border-t border-[var(--hairline)] grid grid-cols-5">
        {NAV_ITEMS.map((nav) => {
          const active = route === nav.id || (nav.id === 'home' && route === 'browse');
          return (
            <button
              key={nav.id}
              type="button"
              onClick={() => setRoute(nav.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-[var(--accent)]' : 'text-[var(--ink-muted)]'
              }`}
            >
              {nav.icon}
              <span>{nav.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Manual Save Floating Bar (shows when unsaved changes exist) */}
      {isDirty && (
        <div className="fixed bottom-16 md:bottom-5 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--accent)]/40 shadow-2xl animate-fade-in-up">
          <span className="text-xs font-medium text-[var(--ink)] font-mono-num whitespace-nowrap">
            {dirtyCount} unsaved {dirtyCount === 1 ? 'change' : 'changes'}
          </span>
          <button
            type="button"
            onClick={discardChanges}
            className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            Discard
          </button>
          <button
            type="button"
            onClick={() => void saveNow()}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {isSaving ? 'Saving...' : 'Save'}
          </button>
        </div>
      )}

      {/* Undo Toast */}
      {undoAction && (
        <div className="fixed bottom-32 md:bottom-20 right-4 z-50 flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[#211620] text-[#fceef4] border border-[#573a53] shadow-xl text-xs animate-fade-in-up">
          <span>{undoAction.message}</span>
          <button
            type="button"
            onClick={triggerUndo}
            className="inline-flex items-center gap-1 font-semibold text-[#f9a8d4] hover:underline"
          >
            <Undo2 className="w-3.5 h-3.5" />
            Undo
          </button>
          <button type="button" onClick={dismissUndo} aria-label="Dismiss" className="text-[#9f8194] hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Transient Feedback Toasts */}
      <div className="fixed top-20 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium shadow-lg border animate-fade-in-up ${
              t.tone === 'error'
                ? 'bg-[var(--block-soft)] text-[var(--block)] border-[var(--block)]/30'
                : t.tone === 'success'
                ? 'bg-[var(--surface)] text-[var(--safe)] border-[var(--safe)]/30'
                : 'bg-[var(--surface)] text-[var(--ink)] border-[var(--hairline)]'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>

      {/* Completion Prompt (NEVER auto-removes from watchlist!) */}
      {completionPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--scrim)] backdrop-blur-sm">
          <div className="max-w-sm w-full bg-[var(--surface)] border border-[var(--hairline)] rounded-2xl p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-semibold text-[var(--ink)]">Remove from Watchlist?</h3>
            <p className="text-sm text-[var(--ink-muted)]">
              You marked <strong>{completionPrompt.title}</strong> as completed. Would you like to remove it from your Watchlist?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={dismissCompletionPrompt}
                className="px-4 py-2 rounded-lg text-xs font-medium text-[var(--ink-muted)] hover:bg-[var(--surface-soft)]"
              >
                Keep in Watchlist
              </button>
              <button
                type="button"
                onClick={confirmRemoveCompleted}
                className="px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals & Theater Player */}
      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectTitle={(item) => setDetailItem(item)}
        onPlayTitle={(item) => openPlay(item, 1, 1, false)}
      />

      <DetailModal
        item={detailItem}
        onClose={() => setDetailItem(null)}
        onPlay={(item, s, e, trailer) => openPlay(item, s, e, trailer)}
        onLog={(item) => setLogTarget({ item })}
        onOpenDetail={(item) => setDetailItem(item)}
        onLinkWatchTime={(item, s, e) => void handleLinkWatchTime(item, s, e)}
      />

      <LogModal
        open={Boolean(logTarget)}
        item={logTarget?.item || null}
        existingLog={logTarget?.existingLog}
        onClose={() => setLogTarget(null)}
      />

      <VideoPlayerModal
        open={playerState.open}
        item={playerState.item}
        initialSeason={playerState.season}
        initialEpisode={playerState.episode}
        preferTrailer={playerState.preferTrailer}
        onClose={() => setPlayerState((p) => ({ ...p, open: false }))}
        onOpenSettings={() => {
          setPlayerState((p) => ({ ...p, open: false }));
          setRoute('settings');
        }}
        onSwitchMedia={(mediaType, tmdbId, s, ep) => {
          openPlay(
            {
              mediaKey: `${mediaType}_${tmdbId}`,
              tmdbId,
              mediaType,
              title: activeRoom?.title || 'Synced Title',
              overview: '',
              posterPath: '',
              backdropPath: '',
              releaseDate: '',
              releaseYear: '',
              voteAverage: 0,
              voteCount: 0,
              genreIds: [],
            },
            s,
            ep,
            false
          );
        }}
      />

      <SurpriseDoubleModal
        open={surpriseOpen}
        onClose={() => setSurpriseOpen(false)}
        pool={surprisePool}
        onPlay={(item) => openPlay(item, 1, 1, false)}
        onOpenDetail={(item) => setDetailItem(item)}
      />

      <WatchTogetherModal
        open={watchTogetherOpen}
        onClose={() => setWatchTogetherOpen(false)}
        onOpenRoomInPlayer={openRoomInPlayer}
      />

      <ProfilePickerModal />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
