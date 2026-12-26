import React from 'react';
import { AlertTriangle, CheckCircle2, Film, HelpCircle, ShieldAlert, Star } from 'lucide-react';
import { SafetyStatus } from '../../types';

export const BowMark: React.FC<{ className?: string }> = ({ className = 'w-6 h-4' }) => (
  <svg viewBox="0 0 36 22" fill="none" className={className} aria-hidden="true">
    <path
      d="M15.5 11C13 6.5 6.5 3.5 3.5 7.5C1.2 10.5 3 15.8 7 15.8C10.5 15.8 14 13.5 15.5 11Z"
      fill="currentColor"
      opacity="0.92"
    />
    <path
      d="M20.5 11C23 6.5 29.5 3.5 32.5 7.5C34.8 10.5 33 15.8 29 15.8C25.5 15.8 22 13.5 20.5 11Z"
      fill="currentColor"
      opacity="0.92"
    />
    <ellipse cx="18" cy="11" rx="4.2" ry="4.5" fill="currentColor" />
  </svg>
);

export const SafetyBadge: React.FC<{
  status: SafetyStatus;
  label?: string;
  compact?: boolean;
  onOverlay?: boolean;
}> = ({ status, label, compact = false, onOverlay = false }) => {
  const meta: Record<SafetyStatus, { text: string; icon: React.ReactNode; lightClass: string; overlayClass: string }> = {
    safe: {
      text: label || 'Safe',
      icon: <CheckCircle2 className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />,
      lightClass: 'bg-[var(--safe-soft)] text-[var(--safe)]',
      overlayClass: 'bg-[#0b2a19]/85 text-[#86efac]',
    },
    warn: {
      text: label || 'Warn',
      icon: <AlertTriangle className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />,
      lightClass: 'bg-[var(--warn-soft)] text-[var(--warn)]',
      overlayClass: 'bg-[#352307]/85 text-[#fcd34d]',
    },
    blocked: {
      text: label || 'Blocked',
      icon: <ShieldAlert className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />,
      lightClass: 'bg-[var(--block-soft)] text-[var(--block)]',
      overlayClass: 'bg-[#3b0c1c]/88 text-[#fda4af]',
    },
    unknown: {
      text: label || 'Unknown',
      icon: <HelpCircle className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />,
      lightClass: 'bg-[var(--unknown-soft)] text-[var(--unknown)]',
      overlayClass: 'bg-[#211620]/85 text-[#f5d0e2]',
    },
  };
  const cfg = meta[status];
  return (
    <span
      className={`inline-flex items-center gap-1 font-medium whitespace-nowrap shrink-0 rounded-md backdrop-blur-sm ${
        compact ? 'px-1.5 py-0.5 text-[11px] leading-tight' : 'px-2 py-1 text-xs'
      } ${onOverlay ? cfg.overlayClass : cfg.lightClass}`}
      title={`Safety status: ${cfg.text}`}
    >
      {cfg.icon}
      <span>{cfg.text}</span>
    </span>
  );
};

export const PosterFallback: React.FC<{ title: string; className?: string }> = ({ title, className = '' }) => (
  <div
    className={`w-full h-full flex flex-col items-center justify-center p-3 text-center bg-gradient-to-br from-[var(--surface-soft)] via-[var(--accent-soft)] to-[var(--hairline)] text-[var(--ink-muted)] ${className}`}
  >
    <Film className="w-6 h-6 mb-2 opacity-60 text-[var(--accent)]" />
    <span className="text-xs font-medium leading-snug line-clamp-3">{title}</span>
  </div>
);

export const StarRatingDisplay: React.FC<{ value: number; size?: 'sm' | 'md' }> = ({ value, size = 'sm' }) => {
  const stars = [1, 2, 3, 4, 5];
  const dim = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5 stars`}>
      {stars.map((s) => {
        const filled = value >= s;
        const half = !filled && value >= s - 0.5;
        return (
          <span key={s} className="relative inline-block">
            <Star className={`${dim} text-[var(--hairline-strong)]`} />
            {(filled || half) && (
              <span
                className="absolute inset-0 overflow-hidden"
                style={{ width: filled ? '100%' : '50%' }}
              >
                <Star className={`${dim} fill-[var(--accent)] text-[var(--accent)]`} />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
};

export const StarRatingPicker: React.FC<{
  value: number;
  onChange: (next: number) => void;
}> = ({ value, onChange }) => {
  const values = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <div className="inline-flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = value >= star;
          const half = !filled && value >= star - 0.5;
          return (
            <div key={star} className="relative w-7 h-7 flex items-center justify-center">
              <button
                type="button"
                aria-label={`Rate ${star - 0.5} stars`}
                onClick={() => onChange(value === star - 0.5 ? 0 : star - 0.5)}
                className="absolute left-0 top-0 bottom-0 w-1/2 z-10 cursor-pointer"
              />
              <button
                type="button"
                aria-label={`Rate ${star} stars`}
                onClick={() => onChange(value === star ? 0 : star)}
                className="absolute right-0 top-0 bottom-0 w-1/2 z-10 cursor-pointer"
              />
              <Star className="w-6 h-6 text-[var(--hairline-strong)] pointer-events-none" />
              {(filled || half) && (
                <span
                  className="absolute left-0.5 top-0.5 bottom-0.5 overflow-hidden pointer-events-none"
                  style={{ width: filled ? '24px' : '12px' }}
                >
                  <Star className="w-6 h-6 fill-[var(--accent)] text-[var(--accent)]" />
                </span>
              )}
            </div>
          );
        })}
      </div>
      <span className="font-mono-num text-xs text-[var(--ink-muted)] ml-1">
        {value > 0 ? `${value.toFixed(1)} / 5.0` : 'Unrated'}
      </span>
      <select
        aria-label="Exact star rating"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="ml-auto text-xs bg-[var(--surface-soft)] border border-[var(--hairline)] rounded-md px-2 py-1 text-[var(--ink)]"
      >
        <option value={0}>No rating</option>
        {values.map((v) => (
          <option key={v} value={v}>
            {v.toFixed(1)} stars
          </option>
        ))}
      </select>
    </div>
  );
};

export const SkeletonPosterRow: React.FC<{ count?: number }> = ({ count = 7 }) => (
  <div className="flex gap-4 overflow-hidden">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="shrink-0 w-[156px] sm:w-[172px] lg:w-[184px]">
        <div className="aspect-[2/3] rounded-xl skeleton-shimmer" />
        <div className="h-3.5 w-3/4 mt-2.5 rounded skeleton-shimmer" />
        <div className="h-3 w-1/2 mt-1.5 rounded skeleton-shimmer" />
      </div>
    ))}
  </div>
);

export const SkeletonPosterGrid: React.FC<{ count?: number }> = ({ count = 12 }) => (
  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i}>
        <div className="aspect-[2/3] rounded-xl skeleton-shimmer" />
        <div className="h-3.5 w-4/5 mt-2.5 rounded skeleton-shimmer" />
        <div className="h-3 w-1/2 mt-1.5 rounded skeleton-shimmer" />
      </div>
    ))}
  </div>
);

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Something went wrong.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--canvas)] text-[var(--ink)]">
          <div className="max-w-md w-full bg-[var(--surface)] border border-[var(--hairline)] rounded-2xl p-6 text-center space-y-3">
            <h2 className="text-xl font-semibold">Something hiccuped</h2>
            <p className="text-sm text-[var(--ink-muted)] break-words">{this.state.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
