import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { fetchCatalogPage } from '../lib/api';
import { BrowseParams, MediaSummary } from '../types';
import { PosterCard } from '../components/PosterCard';
import { SkeletonPosterGrid } from '../components/ui/Primitives';

interface BrowseGridViewProps {
  params: BrowseParams;
  onBack: () => void;
  onOpenDetail: (item: MediaSummary) => void;
  onPlay: (item: MediaSummary) => void;
  onLog: (item: MediaSummary) => void;
}

export const BrowseGridView: React.FC<BrowseGridViewProps> = ({
  params,
  onBack,
  onOpenDetail,
  onPlay,
  onLog,
}) => {
  const [items, setItems] = useState<MediaSummary[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    const reqId = ++reqIdRef.current;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setItems([]);
    setPage(1);
    setTotalPages(1);
    setLoadingMore(false);
    fetchCatalogPage(params.endpoint, 1, params.mediaType || 'movie', params.query)
      .then((res) => {
        if (cancelled || reqIdRef.current !== reqId) return;
        setItems(res.items);
        setPage(res.page);
        setTotalPages(res.totalPages);
      })
      .catch((err) => {
        if (cancelled || reqIdRef.current !== reqId) return;
        setError(err instanceof Error ? err.message : 'Unable to load catalog.');
      })
      .finally(() => {
        if (!cancelled && reqIdRef.current === reqId) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [params]);

  const loadMore = async () => {
    if (loadingMore || page >= totalPages) return;
    const reqId = reqIdRef.current;
    setLoadingMore(true);
    try {
      const res = await fetchCatalogPage(params.endpoint, page + 1, params.mediaType || 'movie', params.query);
      if (reqIdRef.current !== reqId) return;
      setItems((prev) => {
        const seen = new Set(prev.map((i) => i.mediaKey));
        return [...prev, ...res.items.filter((i) => !seen.has(i.mediaKey))];
      });
      setPage(res.page);
      setTotalPages(res.totalPages);
    } catch (err) {
      if (reqIdRef.current !== reqId) return;
      setError(err instanceof Error ? err.message : 'Could not load more items.');
    } finally {
      if (reqIdRef.current === reqId) setLoadingMore(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex items-center justify-between gap-4 border-b border-[var(--hairline)] pb-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--hairline)] bg-[var(--surface)] text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            <ArrowLeft className="w-4 h-4" />
            Home
          </button>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--ink)]">{params.title}</h1>
        </div>
        <span className="text-xs font-mono-num text-[var(--ink-muted)]">
          {items.length} titles · Page {page}/{totalPages}
        </span>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-[var(--block-soft)] text-[var(--block)] text-sm">{error}</div>
      )}

      {loading ? (
        <SkeletonPosterGrid count={18} />
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
            {items.map((item) => (
              <PosterCard
                key={item.mediaKey}
                item={item}
                fluid
                onOpenDetail={onOpenDetail}
                onPlay={onPlay}
                onLog={onLog}
              />
            ))}
          </div>

          {page < totalPages && (
            <div className="flex justify-center pt-6">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-semibold hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
              >
                {loadingMore && <Loader2 className="w-4 h-4 animate-spin" />}
                {loadingMore ? 'Loading...' : 'Load More'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
