/**
 * Detects embedded social in-app browsers (Instagram, TikTok, Facebook) where
 * geolocation and PWA install prompts are often restricted.
 */
export function isInAppBrowser(userAgent?: string): boolean {
  const ua =
    userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');
  return /Instagram|BytedanceWebview|TikTok|FBAN|FBAV/i.test(ua);
}

/**
 * Returns true when running as an installed standalone PWA rather than a browser tab.
 */
export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const navWithStandalone = window.navigator as Navigator & {
    standalone?: boolean;
  };
  return (
    Boolean(navWithStandalone.standalone) ||
    window.matchMedia('(display-mode: standalone)').matches
  );
}
