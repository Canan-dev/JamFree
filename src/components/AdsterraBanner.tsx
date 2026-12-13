'use client';

import { useEffect, useMemo, useState } from 'react';

export type AdsterraVariant = 'large' | 'compact';

interface AdsterraBannerProps {
  isPro: boolean;
  driverMode?: boolean;
  variant?: AdsterraVariant;
  staggerMs?: number;
  onOpenProModal?: () => void;
  className?: string;
}

const AD_CONFIG: Record<
  AdsterraVariant,
  { key: string; width: number; height: number }
> = {
  large: {
    key: '478dd269fa6082e15176f21a72b141bc',
    width: 300,
    height: 250,
  },
  compact: {
    key: '2cfcb7ed39d297b14e4f14b95d5d24ec',
    width: 320,
    height: 50,
  },
};

function buildAdSrcDoc(variant: AdsterraVariant): string {
  const { key, width, height } = AD_CONFIG[variant];
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <base href="https://jamfree.vercel.app/" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: ${width}px;
        height: ${height}px;
        overflow: hidden;
        background: transparent;
        display: flex;
        align-items: center;
        justify-content: center;
      }
    </style>
  </head>
  <body>
    <script type="text/javascript">
      atOptions = {
        'key': '${key}',
        'format': 'iframe',
        'height': ${height},
        'width': ${width},
        'params': {}
      };
    </script>
    <script type="text/javascript" data-cfasync="false" src="https://bicea.org/22/${key}"></script>
  </body>
</html>`;
}

export function AdsterraBanner({
  isPro,
  driverMode = false,
  variant = 'large',
  staggerMs = 0,
  onOpenProModal,
  className = '',
}: AdsterraBannerProps) {
  const config = AD_CONFIG[variant];
  const srcDoc = useMemo(() => buildAdSrcDoc(variant), [variant]);
  const [ready, setReady] = useState(staggerMs <= 0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setLoaded(false);
    if (isPro || driverMode || staggerMs <= 0) {
      setReady(true);
      return;
    }
    setReady(false);
    const timer = window.setTimeout(() => {
      setReady(true);
    }, staggerMs);
    return () => window.clearTimeout(timer);
  }, [isPro, driverMode, staggerMs, variant]);

  if (isPro || driverMode) {
    return null;
  }

  const isCompact = variant === 'compact';

  return (
    <div
      className={`ios-liquid-glass mx-auto flex max-w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/10 shadow-[0_8px_24px_rgba(0,0,0,0.35)] ${
        isCompact ? 'w-fit gap-1 px-2.5 py-1.5' : 'w-[316px] gap-2 p-2'
      } ${className}`}
    >
      <div className="flex items-center justify-center gap-1 text-[10px] font-medium tracking-wide text-[#9ca3af]">
        <span>SPONSORED</span>
        <span>•</span>
        {onOpenProModal ? (
          <button
            type="button"
            onClick={onOpenProModal}
            className="text-[#9ca3af] underline-offset-2 transition hover:text-amber-300 hover:underline"
          >
            Remove ads with Pro
          </button>
        ) : (
          <span>Remove ads with Pro</span>
        )}
      </div>

      <div
        style={{ width: config.width, height: config.height }}
        className="relative mx-auto max-w-full overflow-hidden rounded-xl bg-[#090b0e]/40"
      >
        {!loaded && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 animate-pulse rounded-xl bg-gradient-to-br from-white/[0.07] via-white/[0.02] to-white/[0.06]"
          />
        )}
        {ready && (
          <iframe
            title={`Sponsored advertisement (${config.width}x${config.height})`}
            srcDoc={srcDoc}
            width={config.width}
            height={config.height}
            scrolling="no"
            onLoad={() => setLoaded(true)}
            className={`block max-w-full overflow-hidden rounded-xl border-0 transition-opacity duration-200 ${
              isCompact ? 'h-[50px] w-[320px]' : 'h-[250px] w-[300px]'
            } ${loaded ? 'opacity-100' : 'opacity-0'}`}
          />
        )}
      </div>
    </div>
  );
}
