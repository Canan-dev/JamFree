'use client';

import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  PointerEvent,
  TouchEvent,
} from 'react';
import { useCallback } from 'react';

function setGlassPointerCoords(
  el: HTMLElement,
  clientX: number,
  clientY: number
) {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const x = ((clientX - rect.left) / rect.width) * 100;
  const y = ((clientY - rect.top) / rect.height) * 100;
  el.style.setProperty('--x', `${Math.max(0, Math.min(100, x)).toFixed(1)}%`);
  el.style.setProperty('--y', `${Math.max(0, Math.min(100, y)).toFixed(1)}%`);
  el.style.setProperty('--lg-glow-opacity', '1');
}

function resetGlassPointerCoords(el: HTMLElement) {
  el.style.setProperty('--lg-glow-opacity', '0');
  el.style.setProperty('--x', '50%');
  el.style.setProperty('--y', '50%');
}

/**
 * Lightweight pointer/touch handler that updates CSS custom properties (--x, --y)
 * directly on the target element without triggering React re-renders.
 */
export function useLiquidGlassPointer<T extends HTMLElement = HTMLElement>() {
  const onPointerMove = useCallback((e: PointerEvent<T>) => {
    setGlassPointerCoords(e.currentTarget, e.clientX, e.clientY);
  }, []);

  const onTouchMove = useCallback((e: TouchEvent<T>) => {
    const touch = e.touches[0];
    if (!touch) return;
    setGlassPointerCoords(e.currentTarget, touch.clientX, touch.clientY);
  }, []);

  const onPointerLeave = useCallback((e: PointerEvent<T>) => {
    resetGlassPointerCoords(e.currentTarget);
  }, []);

  const onTouchEnd = useCallback((e: TouchEvent<T>) => {
    resetGlassPointerCoords(e.currentTarget);
  }, []);

  return {
    onPointerMove,
    onTouchMove,
    onPointerLeave,
    onTouchEnd,
    onTouchCancel: onTouchEnd,
  };
}

export function LiquidGlassPillButton({
  className = '',
  children,
  onPointerMove,
  onTouchMove,
  onPointerLeave,
  onTouchEnd,
  onTouchCancel,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  const glassHandlers = useLiquidGlassPointer<HTMLButtonElement>();

  return (
    <button
      {...props}
      onPointerMove={(e) => {
        glassHandlers.onPointerMove(e);
        onPointerMove?.(e);
      }}
      onTouchMove={(e) => {
        glassHandlers.onTouchMove(e);
        onTouchMove?.(e);
      }}
      onPointerLeave={(e) => {
        glassHandlers.onPointerLeave(e);
        onPointerLeave?.(e);
      }}
      onTouchEnd={(e) => {
        glassHandlers.onTouchEnd(e);
        onTouchEnd?.(e);
      }}
      onTouchCancel={(e) => {
        glassHandlers.onTouchCancel(e);
        onTouchCancel?.(e);
      }}
      className={`liquid-glass-pill liquid-glass-interactive ${className}`}
    >
      {children}
    </button>
  );
}

export function LiquidGlassBar({
  className = '',
  children,
  ...props
}: HTMLAttributes<HTMLElement>) {
  return (
    <nav {...props} className={`liquid-glass-nav ${className}`}>
      {children}
    </nav>
  );
}

export function LiquidGlassHeader({
  className = '',
  children,
  ...props
}: HTMLAttributes<HTMLElement>) {
  return (
    <header {...props} className={`liquid-glass-header pt-safe ${className}`}>
      {children}
    </header>
  );
}

export function LiquidGlassModal({
  className = '',
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...props} className={`liquid-glass-modal pb-safe ${className}`}>
      {children}
    </div>
  );
}
