'use client';

import { ExternalLink, MapPin } from 'lucide-react';
import React from 'react';

function openInExternalBrowser(): void {
  if (typeof window === 'undefined') return;
  const currentUrl = window.location.href;
  const isAndroid = /Android/i.test(navigator.userAgent || '');
  if (isAndroid) {
    const withoutScheme = currentUrl.replace(/^https?:\/\//i, '');
    const scheme = currentUrl.startsWith('http://') ? 'http' : 'https';
    window.location.href = `intent://${withoutScheme}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(currentUrl)};end`;
    return;
  }
  window.open(currentUrl, '_blank', 'noopener,noreferrer');
}

export function MapFallbackCard() {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center bg-[#141921] px-5 py-4 text-center">
      <div className="max-w-sm rounded-2xl border border-white/10 bg-[#1B2230]/95 p-4 shadow-xl">
        <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-amber-400/15 text-amber-300">
          <MapPin className="h-5 w-5" />
        </div>
        <h3 className="text-sm font-semibold text-white">
          Interactive Map Unavailable
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-300">
          This browser doesn&apos;t support WebGL 3D maps. Live Kampala road
          conditions are still shown below.
        </p>
        <button
          type="button"
          onClick={openInExternalBrowser}
          className="mt-3 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-amber-300"
        >
          <span>Open in Chrome / Safari</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

interface MapErrorBoundaryState {
  hasError: boolean;
}

export class MapErrorBoundary extends React.Component<
  { children: React.ReactNode },
  MapErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): MapErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return <MapFallbackCard />;
    }
    return this.props.children;
  }
}
