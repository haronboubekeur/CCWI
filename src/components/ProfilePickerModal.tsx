import React, { useState } from 'react';
import { Check, Pencil, Tv, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { UserProfileMeta } from '../types';
import { BowMark } from './ui/Primitives';

const AVATAR_CHOICES = ['🎀', '🌸', '🎬', '🍿', '🎧', '🐻', '🐱', '🍓', '🌙', '⭐', '💜', '🎮'];
const ACCENT_CHOICES = [
  { hex: '#d9468f', label: 'Berry Blush' },
  { hex: '#f472b6', label: 'Soft Pink' },
  { hex: '#8b5cf6', label: 'Lavender' },
  { hex: '#0ea5e9', label: 'Sky Blue' },
  { hex: '#10b981', label: 'Mint' },
  { hex: '#f59e0b', label: 'Amber' },
];

export const ProfilePickerModal: React.FC = () => {
  const {
    profiles,
    activeProfileId,
    profilePickerOpen,
    setProfilePickerOpen,
    switchProfile,
    updateProfileMeta,
    liteMode,
    toggleLiteMode,
  } = useApp();

  const [manageMode, setManageMode] = useState(false);
  const [editingProfile, setEditingProfile] = useState<UserProfileMeta | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftTagline, setDraftTagline] = useState('');
  const [draftEmoji, setDraftEmoji] = useState('🎀');
  const [draftColor, setDraftColor] = useState('#d9468f');
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  if (!profilePickerOpen) return null;

  const openEditor = (p: UserProfileMeta) => {
    setEditingProfile(p);
    setDraftName(p.name);
    setDraftTagline(p.tagline);
    setDraftEmoji(p.avatarEmoji);
    setDraftColor(p.accentColor);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProfile || !draftName.trim()) return;
    await updateProfileMeta(editingProfile.id, {
      name: draftName.trim().slice(0, 40),
      tagline: draftTagline.trim().slice(0, 80),
      avatarEmoji: draftEmoji,
      accentColor: draftColor,
    });
    setEditingProfile(null);
  };

  const handlePickProfile = async (p: UserProfileMeta) => {
    if (manageMode) {
      openEditor(p);
      return;
    }
    setSwitchingId(p.id);
    try {
      await switchProfile(p.id);
    } finally {
      setSwitchingId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Who is watching"
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center p-6 bg-[var(--canvas)] overflow-y-auto"
    >
      <div className="w-full max-w-2xl mx-auto flex flex-col items-center text-center space-y-8 py-8">
        <div className="inline-flex items-center gap-2 font-display text-lg font-bold text-[var(--ink)] tracking-tight">
          <BowMark className="w-6 h-4 text-[var(--accent)]" />
          <span>Can Chelsea Watch It</span>
        </div>

        <div className="space-y-2">
          <h1 className="text-3xl sm:text-5xl font-bold text-[var(--ink)] tracking-tight">
            {manageMode ? 'Customize Profiles' : "Who's watching?"}
          </h1>
          <p className="text-sm text-[var(--ink-muted)]">
            {manageMode
              ? 'Select a profile to change its name, avatar, tagline, or accent color.'
              : 'Each profile keeps its own watchlist, diary, favorites, and recommendations.'}
          </p>
        </div>

        {editingProfile ? (
          <form
            onSubmit={(e) => void handleSaveEdit(e)}
            className="w-full max-w-md p-6 rounded-2xl border border-[var(--hairline-strong)] bg-[var(--surface)] text-left space-y-5 shadow-lg"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[var(--ink)]">Edit {editingProfile.name}</h2>
              <button
                type="button"
                onClick={() => setEditingProfile(null)}
                aria-label="Close editor"
                className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-soft)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-4">
              <div
                className="w-20 h-20 rounded-2xl flex items-center justify-center text-4xl shrink-0 border-2"
                style={{ backgroundColor: `${draftColor}20`, borderColor: draftColor }}
              >
                {draftEmoji}
              </div>
              <div className="flex-1 space-y-2">
                <label className="block">
                  <span className="text-xs font-medium text-[var(--ink-muted)] block mb-1">Display Name</span>
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    maxLength={40}
                    required
                    className="w-full rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-3 py-2 text-sm text-[var(--ink)]"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[var(--ink-muted)] block mb-1">Tagline</span>
                  <input
                    type="text"
                    value={draftTagline}
                    onChange={(e) => setDraftTagline(e.target.value)}
                    maxLength={80}
                    placeholder="Movie night vibe..."
                    className="w-full rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-3 py-2 text-xs text-[var(--ink)]"
                  />
                </label>
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-medium text-[var(--ink-muted)] block">Avatar</span>
              <div className="grid grid-cols-6 gap-2">
                {AVATAR_CHOICES.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => setDraftEmoji(emoji)}
                    className={`h-11 rounded-xl text-2xl flex items-center justify-center border transition-colors ${
                      draftEmoji === emoji
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--hairline)] bg-[var(--surface-soft)] hover:border-[var(--hairline-strong)]'
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-medium text-[var(--ink-muted)] block">Accent Color</span>
              <div className="flex flex-wrap gap-2">
                {ACCENT_CHOICES.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setDraftColor(c.hex)}
                    title={c.label}
                    className={`w-9 h-9 rounded-full flex items-center justify-center border-2 transition-transform ${
                      draftColor === c.hex ? 'border-[var(--ink)] scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  >
                    {draftColor === c.hex && <Check className="w-4 h-4 text-white" />}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProfile(null)}
                className="px-4 py-2 rounded-lg text-xs font-medium text-[var(--ink-muted)] hover:bg-[var(--surface-soft)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold hover:bg-[var(--accent-hover)]"
              >
                Save Profile
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-center gap-6 sm:gap-10">
              {profiles.map((p) => {
                const isActive = p.id === activeProfileId;
                const isBusy = switchingId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => void handlePickProfile(p)}
                    disabled={isBusy}
                    className="group flex flex-col items-center gap-3 w-36 sm:w-44 focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)] rounded-2xl p-2 transition-transform duration-150 hover:scale-105 disabled:opacity-70"
                  >
                    <div
                      className="relative w-28 h-28 sm:w-36 sm:h-36 rounded-3xl flex items-center justify-center text-5xl sm:text-6xl border-2 transition-colors shadow-sm"
                      style={{
                        backgroundColor: `${p.accentColor}22`,
                        borderColor: isActive || manageMode ? p.accentColor : 'var(--hairline-strong)',
                      }}
                    >
                      <span>{p.avatarEmoji}</span>
                      {manageMode && (
                        <span className="absolute inset-0 rounded-3xl bg-black/45 flex items-center justify-center text-white">
                          <Pencil className="w-7 h-7" />
                        </span>
                      )}
                      {!manageMode && isActive && (
                        <span
                          className="absolute -bottom-2 px-2.5 py-0.5 rounded-full text-[10px] font-semibold text-white"
                          style={{ backgroundColor: p.accentColor }}
                        >
                          Active
                        </span>
                      )}
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-lg sm:text-xl font-semibold text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors">
                        {isBusy ? 'Opening...' : p.name}
                      </div>
                      {p.tagline && (
                        <div className="text-xs text-[var(--ink-muted)] line-clamp-1">{p.tagline}</div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-4">
              <button
                type="button"
                onClick={() => setManageMode((m) => !m)}
                className={`inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium transition-colors ${
                  manageMode
                    ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-ink)]'
                    : 'bg-[var(--surface)] border-[var(--hairline-strong)] text-[var(--ink)] hover:bg-[var(--surface-soft)]'
                }`}
              >
                <Pencil className="w-4 h-4" />
                {manageMode ? 'Done Editing' : 'Manage Profiles'}
              </button>
              <button
                type="button"
                onClick={toggleLiteMode}
                className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-medium transition-colors ${
                  liteMode
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                    : 'bg-[var(--surface)] border-[var(--hairline)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
                title="Reduces blur, shadows, and offscreen rendering for Xbox & Smart TVs"
              >
                <Tv className="w-4 h-4" />
                {liteMode ? 'TV / Xbox Lite: On' : 'TV / Xbox Lite: Off'}
              </button>
              <button
                type="button"
                onClick={() => setProfilePickerOpen(false)}
                className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                Continue as {profiles.find((p) => p.id === activeProfileId)?.name || 'Chelsea'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
