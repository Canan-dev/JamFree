'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const POLL_INTERVAL_MS = 180_000; // 3 minutes

export function usePwaUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updating, setUpdating] = useState(false);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const reloadingRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const attachWorkerListeners = (reg: ServiceWorkerRegistration) => {
      registrationRef.current = reg;

      // Immediately reveal Update button if a waiting SW already exists (critical for iOS standalone PWAs)
      if (reg.waiting) {
        setUpdateAvailable(true);
      }

      if (reg.installing) {
        const worker = reg.installing;
        worker.onstatechange = () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            setUpdateAvailable(true);
          }
        };
      }

      reg.onupdatefound = () => {
        const newWorker = reg.installing;
        if (!newWorker) return;

        newWorker.onstatechange = () => {
          if (
            newWorker.state === 'installed' &&
            navigator.serviceWorker.controller
          ) {
            setUpdateAvailable(true);
          }
        };
      };
    };

    const checkForUpdates = async () => {
      try {
        const existing = await navigator.serviceWorker.getRegistration();
        if (cancelled) return;
        const reg = existing ?? (await navigator.serviceWorker.register('/sw.js'));
        if (cancelled) return;

        attachWorkerListeners(reg);

        if (navigator.onLine) {
          await reg.update().catch(() => {});
          if (!cancelled && reg.waiting) {
            setUpdateAvailable(true);
          }
        }
      } catch {
        // Non-fatal in unsupported contexts
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdates();
      }
    };

    const handleControllerChange = () => {
      if (reloadingRef.current) return;
      reloadingRef.current = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);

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
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    };
  }, []);

  const applyUpdate = useCallback(async () => {
    setUpdating(true);
    try {
      const reg =
        registrationRef.current ??
        (typeof navigator !== 'undefined' && 'serviceWorker' in navigator
          ? await navigator.serviceWorker.getRegistration()
          : undefined);
      const waiting = reg?.waiting;

      if (waiting) {
        waiting.postMessage({ type: 'SKIP_WAITING' });
        // Safety fallback in case iOS Safari misses controllerchange
        window.setTimeout(() => {
          if (!reloadingRef.current) {
            reloadingRef.current = true;
            window.location.reload();
          }
        }, 1200);
        return;
      }

      // If waiting is null on iOS, clear caches and reload cleanly
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      reloadingRef.current = true;
      window.location.reload();
    } catch {
      window.location.reload();
    }
  }, []);

  return { updateAvailable, updating, applyUpdate };
}
