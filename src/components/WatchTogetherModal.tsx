import React, { useState } from 'react';
import { Check, Copy, Link2, Play, Users, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatClock } from '../lib/safety';
import { WatchRoomState } from '../types';

interface WatchTogetherModalProps {
  open: boolean;
  onClose: () => void;
  onOpenRoomInPlayer: (room: WatchRoomState) => void;
}

export const WatchTogetherModal: React.FC<WatchTogetherModalProps> = ({
  open,
  onClose,
  onOpenRoomInPlayer,
}) => {
  const { user, signIn, activeRoom, roomError, joinWatchRoom, leaveWatchRoom, pushToast } = useApp();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    const room = await joinWatchRoom(code);
    setBusy(false);
    if (room) {
      onOpenRoomInPlayer(room);
      onClose();
    }
  };

  const copyCode = () => {
    if (!activeRoom) return;
    navigator.clipboard?.writeText(activeRoom.roomCode);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
    pushToast(`Copied ${activeRoom.roomCode}`, 'success');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--scrim)] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[var(--surface)] border border-[var(--hairline)] rounded-2xl shadow-2xl p-6 space-y-5 animate-fade-in-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[var(--ink)] flex items-center gap-2">
              <Users className="w-5 h-5 text-[var(--accent)]" />
              Watch Together
            </h2>
            <p className="text-xs text-[var(--ink-muted)] mt-1">
              Link watch time so you both stay on the exact same title, episode, and second.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-soft)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!user ? (
          <div className="p-4 rounded-xl bg-[var(--surface-soft)] space-y-3 text-center">
            <p className="text-sm text-[var(--ink-muted)]">
              Sign in with Google to create or join a live synced watch room.
            </p>
            <button
              type="button"
              onClick={() => void signIn()}
              className="px-5 py-2.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-semibold"
            >
              Sign in with Google
            </button>
          </div>
        ) : activeRoom ? (
          <div className="p-4 rounded-xl border border-[var(--hairline)] bg-[var(--surface-soft)] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--ink-muted)]">Active Room</span>
              <span className="font-mono-num text-sm font-bold text-[var(--accent)]">{activeRoom.roomCode}</span>
            </div>
            <div className="text-sm font-semibold text-[var(--ink)]">
              {activeRoom.title}
              {activeRoom.mediaType === 'tv' ? ` · S${activeRoom.seasonNumber}E${activeRoom.episodeNumber}` : ''}
            </div>
            <div className="text-xs font-mono-num text-[var(--ink-muted)]">
              Synced at {formatClock(activeRoom.positionSeconds)} · {activeRoom.participantCount} watching
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onOpenRoomInPlayer(activeRoom);
                  onClose();
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Open in Player
              </button>
              <button
                type="button"
                onClick={copyCode}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[var(--hairline)] bg-[var(--surface)] text-xs"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[var(--safe)]" /> : <Copy className="w-3.5 h-3.5" />}
                Copy Code
              </button>
              <button
                type="button"
                onClick={() => void leaveWatchRoom()}
                className="px-3 py-2 rounded-lg text-xs text-[var(--block)] hover:bg-[var(--block-soft)]"
              >
                Leave
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleJoin} className="space-y-3">
            <label className="block">
              <span className="text-xs font-medium text-[var(--ink-muted)] block mb-1.5">
                Join an existing room code
              </span>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. CCWI7K9A"
                className="w-full rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-3 py-2.5 text-sm font-mono-num text-[var(--ink)] tracking-wider"
              />
            </label>
            {roomError && <p className="text-xs text-[var(--block)]">{roomError}</p>}
            <button
              type="submit"
              disabled={busy || code.trim().length < 4}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-semibold disabled:opacity-50"
            >
              <Link2 className="w-4 h-4" />
              {busy ? 'Joining...' : 'Join Watch Room'}
            </button>
            <p className="text-xs text-[var(--ink-subtle)] text-center pt-1">
              To start a new room, open any title and click <strong>Watch Together</strong> or open the player.
            </p>
          </form>
        )}
      </div>
    </div>
  );
};
