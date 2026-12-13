'use client';

interface AdsterraBannerProps {
  isPro: boolean;
  driverMode?: boolean;
  onOpenProModal?: () => void;
  className?: string;
}

const ADSTERRA_SRC_DOC = `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:0;overflow:hidden;background:transparent;display:flex;justify-content:center;align-items:center;">
    <script>
      atOptions = {
        'key' : '2cfcb7ed39d297b14e4f14b95d5d24ec',
        'format' : 'iframe',
        'height' : 50,
        'width' : 320,
        'params' : {}
      };
    </script>
    <script data-cfasync="false" src="https://bicea.org/22/2cfcb7ed39d297b14e4f14b95d5d24ec"></script>
  </body>
</html>`;

export function AdsterraBanner({
  isPro,
  driverMode = false,
  onOpenProModal,
  className = '',
}: AdsterraBannerProps) {
  if (isPro || driverMode) {
    return null;
  }

  return (
    <div
      className={`ios-liquid-glass mx-auto flex w-fit max-w-full flex-col items-center justify-center gap-1 rounded-2xl border border-white/10 px-3 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.35)] ${className}`}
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

      <div className="flex w-full max-w-full items-center justify-center overflow-hidden">
        <iframe
          title="Sponsored advertisement"
          srcDoc={ADSTERRA_SRC_DOC}
          width={320}
          height={50}
          scrolling="no"
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-same-origin"
          className="h-[50px] w-[320px] max-w-full overflow-hidden border-0 bg-transparent"
          loading="lazy"
        />
      </div>
    </div>
  );
}
