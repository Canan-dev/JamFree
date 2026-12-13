'use client';

import { useEffect, useRef } from 'react';

interface AdsterraBannerProps {
  isPro: boolean;
  driverMode?: boolean;
  onOpenProModal?: () => void;
  className?: string;
}

declare global {
  interface Window {
    atOptions?: {
      key: string;
      format: string;
      height: number;
      width: number;
      params: Record<string, unknown>;
    };
  }
}

const ADSTERRA_KEY = '478dd269fa6082e15176f21a72b141bc';
const ADSTERRA_SCRIPT_SRC = `https://bicea.org/22/${ADSTERRA_KEY}`;
const STAGGER_MS = 400;

let nextInjectAt = 0;

export function AdsterraBanner({
  isPro,
  driverMode = false,
  onOpenProModal,
  className = '',
}: AdsterraBannerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isPro || driverMode) return;
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    const now = Date.now();
    const scheduledAt = Math.max(now, nextInjectAt);
    nextInjectAt = scheduledAt + STAGGER_MS;
    const delay = Math.max(0, scheduledAt - now);

    const timer = window.setTimeout(() => {
      if (cancelled || !containerRef.current) return;
      const target = containerRef.current;
      target.innerHTML = '';

      window.atOptions = {
        key: ADSTERRA_KEY,
        format: 'iframe',
        height: 250,
        width: 300,
        params: {},
      };

      const configScript = document.createElement('script');
      configScript.type = 'text/javascript';
      configScript.text = `atOptions = { 'key': '${ADSTERRA_KEY}', 'format': 'iframe', 'height': 250, 'width': 300, 'params': {} };`;

      const adScript = document.createElement('script');
      adScript.type = 'text/javascript';
      adScript.src = ADSTERRA_SCRIPT_SRC;
      adScript.setAttribute('data-cfasync', 'false');
      adScript.async = true;

      target.appendChild(configScript);
      target.appendChild(adScript);
    }, delay);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (container) {
        container.innerHTML = '';
      }
    };
  }, [isPro, driverMode]);

  if (isPro || driverMode) {
    return null;
  }

  return (
    <div
      className={`ios-liquid-glass mx-auto flex w-fit max-w-full flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 px-3 py-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.35)] ${className}`}
    >
      {onOpenProModal ? (
        <button
          type="button"
          onClick={onOpenProModal}
          className="text-[10px] font-medium tracking-wide text-[#9ca3af] transition hover:text-amber-300"
        >
          Sponsored • Remove ads with Pro
        </button>
      ) : (
        <span className="text-[10px] font-medium tracking-wide text-[#9ca3af]">
          Sponsored • Remove ads with Pro
        </span>
      )}

      <div
        ref={containerRef}
        className="mx-auto h-[250px] w-[300px] max-w-full overflow-hidden rounded-xl bg-[#090b0e]/40"
      />
    </div>
  );
}
