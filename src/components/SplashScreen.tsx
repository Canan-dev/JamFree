'use client';

interface SplashScreenProps {
  dataReady: boolean;
}

/**
 * Non-blocking splash screen: renders nothing once initial shell/data is ready
 * so JamFree launches immediately on first paint without artificial startup delays.
 */
export function SplashScreen({ dataReady }: SplashScreenProps) {
  if (dataReady) {
    return null;
  }

  return null;
}
