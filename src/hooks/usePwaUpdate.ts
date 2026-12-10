'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const POLL_INTERVAL_MS = 45_000; // 45 seconds
const APP_VERSION_KEY = 'jamfree_app_version';

function readSavedVersion(): string | null {
  try {
    return window.localStorage.getItem(APP_VERSION_KEY);
  } catch {
    return null;
  }
}

function writeSavedVersion(version: string): void {
  try {
    window.localStorage.setItem(APP_VERSION_KEY, version);
  } catch {
    // Ignore storage errors in private mode
  }
}

export function usePwaUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const latestVersionRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const hadControllerOnMount =
      'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller);
    const hadSavedVersionOnMount = Boolean(readSavedVersion());
    const isExistingInstall = hadControllerOnMount || hadSavedVersionOnMount;

    const markUpdateAvailable = () => {
      if (cancelled || !isExistingInstall) return;
      setUpdateAvailable(true);
      setDismissed(false);
    };

    // Detect ?updateAvailable=1 (or legacy ?checkUpdate=true) from push notification click,
    // but only surface the banner on existing installs (never on a fresh first visit).
    try {
      const params = new URLSearchParams(window.location.search);
      if (
        params.get('updateAvailable') === '1' ||
        params.get('checkUpdate') === 'true'
      ) {
        if (isExistingInstall) {
          markUpdateAvailable();
        }
        params.delete('updateAvailable');
        params.delete('checkUpdate');
        const nextSearch = params.toString();
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // Ignore URL parsing errors
    }

    const handleNewWorker = (worker: ServiceWorker | null) => {
      if (!worker) return;
      if (!hadControllerOnMount) {
        // Fresh install: activate silently without showing "Update Available"
        worker.postMessage({ type: 'SKIP_WAITING' });
        return;
      }
      markUpdateAvailable();
    };

    const attachWorkerListeners = (reg: ServiceWorkerRegistration) => {
      registrationRef.current = reg;

      if (reg.waiting) {
        handleNewWorker(reg.waiting);
      }

      if (reg.installing) {
        const worker = reg.installing;
        worker.onstatechange = () => {
          if (worker.state === 'installed') {
            if (navigator.serviceWorker.controller && hadControllerOnMount) {
              markUpdateAvailable();
            } else if (!hadControllerOnMount) {
              worker.postMessage({ type: 'SKIP_WAITING' });
            }
          }
        };
      }

      reg.onupdatefound = () => {
        const newWorker = reg.installing;
        if (!newWorker) return;

        newWorker.onstatechange = () => {
          if (newWorker.state === 'installed') {
            if (navigator.serviceWorker.controller && hadControllerOnMount) {
              markUpdateAvailable();
            } else if (!hadControllerOnMount) {
              newWorker.postMessage({ type: 'SKIP_WAITING' });
            }
          }
        };
      };
    };

    const checkServerVersion = async () => {
      if (!navigator.onLine) return;
      try {
        const res = await fetch('/api/version', { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { version?: string };
        if (!data.version || cancelled) return;

        latestVersionRef.current = data.version;
        const saved = readSavedVersion();
        if (!saved) {
          // First-time visit / fresh install: record baseline version without showing banner
          writeSavedVersion(data.version);
        } else if (saved !== data.version) {
          markUpdateAvailable();
        }
      } catch {
        // Ignore offline/network errors
      }
    };

    const checkForUpdates = async () => {
      void checkServerVersion();

      if (!('serviceWorker' in navigator)) return;
      try {
        const existing = await navigator.serviceWorker.getRegistration();
        if (cancelled) return;
        const reg =
          existing ?? (await navigator.serviceWorker.register('/sw.js'));
        if (cancelled) return;

        attachWorkerListeners(reg);

        if (navigator.onLine) {
          await reg.update().catch(() => {});
          if (!cancelled && reg.waiting) {
            handleNewWorker(reg.waiting);
          }
        }
      } catch {
        // Non-fatal in unsupported contexts
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdates();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    void checkForUpdates();

    pollTimer = setInterval(() => {
      if (navigator.onLine) {
        void checkForUpdates();
      }
    }, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      if (pollTimer !== null) {
        clearInterval(pollTimer);
      }
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, []);

  const dismissUpdate = useCallback(() => {
    setDismissed(true);
  }, []);

  const applyUpdate = useCallback(async () => {
    setUpdating(true);
    if (latestVersionRef.current) {
      writeSavedVersion(latestVersionRef.current);
    }

    try {
      const reg =
        registrationRef.current ??
        (typeof navigator !== 'undefined' && 'serviceWorker' in navigator
          ? await navigator.serviceWorker.getRegistration()
          : undefined);
      const waiting = reg?.waiting;

      if (waiting) {
        let reloaded = false;
        const reloadOnce = () => {
          if (reloaded) return;
          reloaded = true;
          window.location.reload();
        };

        navigator.serviceWorker.addEventListener('controllerchange', reloadOnce, {
          once: true,
        });
        waiting.postMessage({ type: 'SKIP_WAITING' });
        window.setTimeout(reloadOnce, 1200);
        return;
      }

      if (typeof caches !== 'undefined') {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      window.location.reload();
    } catch {
      window.location.reload();
    }
  }, []);

  return {
    updateAvailable: updateAvailable && !dismissed,
    updating,
    applyUpdate,
    dismissUpdate,
  };
}
