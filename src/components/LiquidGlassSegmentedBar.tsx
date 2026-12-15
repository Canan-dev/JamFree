'use client';

import type { ComponentType, PointerEvent, TouchEvent } from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface SegmentedTabItem<T extends string = string> {
  id: T;
  label: string;
  icon?: ComponentType<{ className?: string }>;
  badge?: number;
}

interface LiquidGlassSegmentedBarProps<T extends string = string> {
  items: ReadonlyArray<T | SegmentedTabItem<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  fullWidth?: boolean;
  size?: 'sm' | 'md';
  stacked?: boolean;
  className?: string;
}

function normalizeItem<T extends string>(
  item: T | SegmentedTabItem<T>
): SegmentedTabItem<T> {
  if (typeof item === 'string') {
    return { id: item, label: item };
  }
  return item;
}

export function LiquidGlassSegmentedBar<T extends string = string>({
  items,
  value,
  onChange,
  ariaLabel = 'Segmented navigation',
  fullWidth = false,
  size = 'md',
  stacked = false,
  className = '',
}: LiquidGlassSegmentedBarProps<T>) {
  const normalized = items.map(normalizeItem);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [lensStyle, setLensStyle] = useState<{ x: number; width: number } | null>(
    null
  );
  const [isSnapping, setIsSnapping] = useState(false);
  const [canScrollOverflow, setCanScrollOverflow] = useState(false);
  const [hoveredId, setHoveredId] = useState<T | null>(null);
  const snapTimerRef = useRef<number | null>(null);

  const measureActiveLens = useCallback(() => {
    const activeEl = itemRefs.current[value];
    const scrollEl = scrollRef.current;
    if (!activeEl || !scrollEl) return;

    const trackPad = trackRef.current
      ? parseFloat(getComputedStyle(trackRef.current).paddingLeft) || 5
      : 5;
    const x = activeEl.offsetLeft - scrollEl.scrollLeft + trackPad;
    const width = activeEl.offsetWidth;
    setLensStyle({ x, width });
    setCanScrollOverflow(scrollEl.scrollWidth > scrollEl.clientWidth + 2);
  }, [value]);

  useLayoutEffect(() => {
    measureActiveLens();
  }, [measureActiveLens, normalized.length]);

  useEffect(() => {
    const scrollEl = scrollRef.current;
    if (!scrollEl) return;

    const onScroll = () => measureActiveLens();
    scrollEl.addEventListener('scroll', onScroll, { passive: true });

    const ro = new ResizeObserver(() => measureActiveLens());
    ro.observe(scrollEl);

    return () => {
      scrollEl.removeEventListener('scroll', onScroll);
      ro.disconnect();
    };
  }, [measureActiveLens]);

  useEffect(() => {
    return () => {
      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
      }
    };
  }, []);

  const updatePointerGlow = useCallback((clientX: number, clientY: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const x = ((clientX - rect.left) / rect.width) * 100;
    const y = ((clientY - rect.top) / rect.height) * 100;
    track.style.setProperty('--x', `${Math.max(0, Math.min(100, x)).toFixed(1)}%`);
    track.style.setProperty('--y', `${Math.max(0, Math.min(100, y)).toFixed(1)}%`);
    track.style.setProperty('--lg-glow-opacity', '1');
  }, []);

  const resetPointerGlow = useCallback(() => {
    const track = trackRef.current;
    if (track) {
      track.style.setProperty('--lg-glow-opacity', '0');
      track.style.setProperty('--x', '50%');
      track.style.setProperty('--y', '50%');
    }
    setHoveredId(null);
  }, []);

  const handlePointerMove = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      updatePointerGlow(e.clientX, e.clientY);
    },
    [updatePointerGlow]
  );

  const handleTouchMove = useCallback(
    (e: TouchEvent<HTMLDivElement>) => {
      const touch = e.touches[0];
      if (!touch) return;
      updatePointerGlow(touch.clientX, touch.clientY);
      const target = document.elementFromPoint(touch.clientX, touch.clientY);
      const btn = target?.closest<HTMLButtonElement>('[data-seg-id]');
      if (btn?.dataset.segId) {
        setHoveredId(btn.dataset.segId as T);
      }
    },
    [updatePointerGlow]
  );

  const handleSelect = (id: T) => {
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
    }
    setIsSnapping(true);
    snapTimerRef.current = window.setTimeout(() => {
      setIsSnapping(false);
    }, 240);
    onChange(id);
  };

  return (
    <div
      ref={trackRef}
      role="tablist"
      aria-label={ariaLabel}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetPointerGlow}
      onTouchMove={handleTouchMove}
      onTouchEnd={resetPointerGlow}
      onTouchCancel={resetPointerGlow}
      className={`lg-segmented-track ${fullWidth ? 'w-full' : ''} ${className}`}
    >
      {/* Fluid pointer-tracking glass shimmer */}
      <span aria-hidden="true" className="lg-segmented-shimmer" />

      {/* Sliding Liquid Glass active lens */}
      {lensStyle && (
        <span
          aria-hidden="true"
          data-snapping={isSnapping ? 'true' : 'false'}
          className="lg-segmented-lens"
          style={
            {
              width: `${lensStyle.width}px`,
              '--lens-x': `${lensStyle.x}px`,
            } as React.CSSProperties
          }
        />
      )}

      <div
        ref={scrollRef}
        className={`lg-segmented-scroll ${
          canScrollOverflow ? 'lg-segmented-scroll-fade' : ''
        }`}
      >
        {normalized.map((item) => {
          const Icon = item.icon;
          const active = value === item.id;
          const hovered = hoveredId === item.id && !active;

          return (
            <button
              key={item.id}
              ref={(el) => {
                itemRefs.current[item.id] = el;
              }}
              type="button"
              role="tab"
              aria-selected={active}
              data-seg-id={item.id}
              data-active={active ? 'true' : 'false'}
              data-hovered={hovered ? 'true' : 'false'}
              onPointerEnter={() => setHoveredId(item.id)}
              onPointerLeave={() =>
                setHoveredId((prev) => (prev === item.id ? null : prev))
              }
              onClick={() => handleSelect(item.id)}
              className={`lg-segmented-item flex items-center justify-center ${
                fullWidth ? 'flex-1' : ''
              } ${
                stacked
                  ? 'min-h-[48px] flex-col gap-1 px-2 py-1.5 text-[10px] font-semibold sm:px-3'
                  : size === 'sm'
                    ? 'min-h-[32px] gap-1.5 px-3 py-1 text-[10px]'
                    : 'min-h-[36px] gap-1.5 px-3.5 py-1.5 text-[11px]'
              }`}
            >
              {Icon && (
                <span className="relative inline-flex">
                  <Icon className={stacked ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
                  {typeof item.badge === 'number' && item.badge > 0 && stacked && (
                    <span className="absolute -right-2 -top-1 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[#ef4444] px-1 text-[9px] font-bold tracking-normal text-white">
                      {item.badge}
                    </span>
                  )}
                </span>
              )}
              <span>{item.label}</span>
              {typeof item.badge === 'number' && item.badge > 0 && !stacked && (
                <span className="ml-0.5 rounded-full bg-[#ef4444] px-1.5 py-0.2 text-[9px] font-bold tracking-normal text-white">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
