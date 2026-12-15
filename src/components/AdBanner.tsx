'use client';

import { Crown } from 'lucide-react';
import Script from 'next/script';
import { useEffect, useRef } from 'react';

interface AdBannerProps {
  isPro: boolean;
  onOpenProModal: () => void;
  className?: string;
}

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

const ADSENSE_CLIENT_ID =
  process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID?.trim() || '';
const ADSENSE_SLOT_ID =
  process.env.NEXT_PUBLIC_ADSENSE_SLOT_ID?.trim() || '';

export function AdBanner({
  isPro,
  onOpenProModal,
  className = '',
}: AdBannerProps) {
  const pushedRef = useRef(false);

  useEffect(() => {
    if (isPro || !ADSENSE_CLIENT_ID || pushedRef.current) return;
    pushedRef.current = true;
    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
    } catch {
      // Ignore AdSense initialization errors in dev/blocked environments
    }
  }, [isPro]);

  if (isPro) {
    return null;
  }

  return (
    <div
      className={`z-20 flex min-h-[54px] shrink-0 items-center justify-between gap-2.5 rounded-2xl border border-amber-400/20 bg-gradient-to-r from-[#131924]/95 via-[#111620]/95 to-[#171c26]/95 px-3 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.4)] backdrop-blur-md ${className}`}
    >
      {ADSENSE_CLIENT_ID ? (
        <>
          <Script
            id="jamfree-adsense-script"
            strategy="afterInteractive"
            src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ADSENSE_CLIENT_ID)}`}
            crossOrigin="anonymous"
          />
          <div className="min-w-0 flex-1 overflow-hidden">
            <ins
              className="adsbygoogle"
              style={{ display: 'block', width: '100%', height: '50px' }}
              data-ad-client={ADSENSE_CLIENT_ID}
              {...(ADSENSE_SLOT_ID ? { 'data-ad-slot': ADSENSE_SLOT_ID } : {})}
              data-ad-format="horizontal"
              data-full-width-responsive="true"
            />
          </div>
        </>
      ) : (
        <button
          type="button"
          onClick={onOpenProModal}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-400/15 text-amber-300">
            <Crown className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold leading-tight text-white">
              JamFree Pro
            </p>
            <p className="mt-0.5 truncate text-[11px] leading-tight text-slate-300">
              Live bypass &amp; alerts
            </p>
          </div>
        </button>
      )}

      <button
        type="button"
        onClick={onOpenProModal}
        className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-300/70 bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-[#0A0F1C] shadow-sm transition hover:bg-amber-300 active:scale-95"
      >
        <Crown className="h-3.5 w-3.5 shrink-0" />
        <span>Go Pro</span>
      </button>
    </div>
  );
}
