import React, { useState } from 'react';
import { ArrowDown, ArrowUp, ListOrdered, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaSummary } from '../types';
import { PosterCard } from '../components/PosterCard';

interface ListsViewProps {
  onOpenDetail: (item: MediaSummary) => void;
  onPlay: (item: MediaSummary) => void;
  onLog: (item: MediaSummary) => void;
}

export const ListsView: React.FC<ListsViewProps> = ({ onOpenDetail, onPlay, onLog }) => {
  const { workspace, createList, updateList, deleteList, removeItemFromList } = useApp();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isRanked, setIsRanked] = useState(false);
  const [selectedListId, setSelectedListId] = useState<string | null>(null);

  const lists = Object.values(workspace.lists).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const activeList = lists.find((l) => l.listId === selectedListId) || lists[0] || null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const id = createList(name, description, isRanked);
    setSelectedListId(id);
    setName('');
    setDescription('');
    setIsRanked(false);
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    if (!activeList) return;
    const target = index + delta;
    if (target < 0 || target >= activeList.items.length) return;
    const copy = [...activeList.items];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    updateList(activeList.listId, { items: copy });
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 pb-20">
      <div className="border-b border-[var(--hairline)] pb-4">
        <h1 className="text-3xl font-bold text-[var(--ink)] tracking-tight">Custom Lists</h1>
        <p className="text-sm text-[var(--ink-muted)] mt-0.5">
          Build ranked or unranked collections like "Date night", "Rainy Sunday comfort", or seasonal marathons.
        </p>
      </div>

      {/* Create New List Form */}
      <form
        onSubmit={handleCreate}
        className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 rounded-2xl border border-[var(--hairline)] bg-[var(--surface)]"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="List name (e.g., Date night)"
          required
          className="md:col-span-4 rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-3 py-2 text-sm text-[var(--ink)]"
        />
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short description (optional)"
          className="md:col-span-4 rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-3 py-2 text-sm text-[var(--ink)]"
        />
        <label className="md:col-span-2 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] text-xs font-medium text-[var(--ink)] cursor-pointer">
          <input
            type="checkbox"
            checked={isRanked}
            onChange={(e) => setIsRanked(e.target.checked)}
            className="accent-[var(--accent)]"
          />
          Ranked list
        </label>
        <button
          type="submit"
          className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-semibold hover:bg-[var(--accent-hover)] transition-colors"
        >
          <Plus className="w-4 h-4" />
          Create
        </button>
      </form>

      {lists.length === 0 ? (
        <div className="py-16 text-center space-y-2 border border-dashed border-[var(--hairline-strong)] rounded-2xl text-[var(--ink-muted)]">
          <ListOrdered className="w-7 h-7 mx-auto text-[var(--accent)] opacity-70" />
          <p className="text-sm">No custom lists yet. Create one above, then add titles from any movie or show page.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Sidebar list selector */}
          <aside className="space-y-2">
            {lists.map((list) => (
              <button
                key={list.listId}
                type="button"
                onClick={() => setSelectedListId(list.listId)}
                className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                  activeList?.listId === list.listId
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--ink)]'
                    : 'bg-[var(--surface)] border-[var(--hairline)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                <div className="font-semibold text-sm truncate">{list.name}</div>
                <div className="text-xs font-mono-num mt-0.5 opacity-80">
                  {list.items.length} titles · {list.isRanked ? 'Ranked' : 'Unranked'}
                </div>
              </button>
            ))}
          </aside>

          {/* Selected List Contents */}
          {activeList && (
            <div className="lg:col-span-3 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold text-[var(--ink)]">{activeList.name}</h2>
                  {activeList.description && (
                    <p className="text-sm text-[var(--ink-muted)] mt-1">{activeList.description}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateList(activeList.listId, { isRanked: !activeList.isRanked })}
                    className="px-3 py-1.5 rounded-lg border border-[var(--hairline)] bg-[var(--surface)] text-xs font-medium text-[var(--ink)]"
                  >
                    {activeList.isRanked ? 'Switch to Unranked' : 'Switch to Ranked'}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteList(activeList.listId)}
                    className="p-2 rounded-lg text-[var(--ink-subtle)] hover:text-[var(--block)] hover:bg-[var(--block-soft)]"
                    title="Delete list"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {activeList.items.length === 0 ? (
                <div className="py-12 text-center text-sm text-[var(--ink-muted)] rounded-2xl border border-dashed border-[var(--hairline)]">
                  Open any title detail page and click <strong>List</strong> to add it to "{activeList.name}".
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                  {activeList.items.map((ref, idx) => {
                    const summary: MediaSummary = {
                      mediaKey: ref.mediaKey,
                      tmdbId: ref.tmdbId,
                      mediaType: ref.mediaType,
                      title: ref.title,
                      overview: ref.note || '',
                      posterPath: ref.posterPath,
                      backdropPath: '',
                      releaseDate: ref.releaseYear,
                      releaseYear: ref.releaseYear,
                      voteAverage: 0,
                      voteCount: 0,
                      genreIds: [],
                    };
                    return (
                      <div key={ref.mediaKey} className="space-y-1.5">
                        <PosterCard
                          item={summary}
                          fluid
                          rankNumber={activeList.isRanked ? idx + 1 : undefined}
                          onOpenDetail={onOpenDetail}
                          onPlay={onPlay}
                          onLog={onLog}
                        />
                        <div className="flex items-center justify-between px-0.5">
                          <div className="flex items-center gap-0.5">
                            {activeList.isRanked && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => moveItem(idx, -1)}
                                  disabled={idx === 0}
                                  className="p-1 rounded text-[var(--ink-subtle)] hover:text-[var(--ink)] disabled:opacity-30"
                                  title="Move up"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveItem(idx, 1)}
                                  disabled={idx === activeList.items.length - 1}
                                  className="p-1 rounded text-[var(--ink-subtle)] hover:text-[var(--ink)] disabled:opacity-30"
                                  title="Move down"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => removeItemFromList(activeList.listId, ref.mediaKey)}
                            className="p-1 rounded text-[var(--ink-subtle)] hover:text-[var(--block)]"
                            title="Remove from list"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
