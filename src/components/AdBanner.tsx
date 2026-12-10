'use client';

import { Crown } from 'lucide-react';
import Script from 'next/script';
import { useEffect, useRef } from 'react';

interface AdBannerProps {
  isPro: boolean;
  onOpenProModal: () => void;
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

export function AdBanner({ isPro, onOpenProModal }: AdBannerProps) {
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
    <div className="z-20 mx-3 mb-[72px] flex h-[58px] shrink-0 items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#11151c]/95 px-2.5 shadow-lg backdrop-blur-md lg:mb-1.5">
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
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-300">
            Pro
          </span>
          <span className="line-clamp-2 text-[11px] font-medium leading-tight text-[#d1d5db]">
            Upgrade to JamFree Pro for Rush-Hour Alerts &amp; Ad-Free Maps
          </span>
        </button>
      )}

      <button
        type="button"
        onClick={onOpenProModal}
        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-amber-400/30 bg-amber-500/15 px-2.5 py-1.5 text-[10px] font-semibold text-amber-300 transition hover:bg-amber-500/25 active:scale-95"
      >
        <Crown className="h-3 w-3 shrink-0" />
        <span>No Ads • Go Pro</span>
      </button>
    </div>
  );
}
