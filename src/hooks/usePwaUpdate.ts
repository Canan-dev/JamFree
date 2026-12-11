'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { APP_VERSION, INSTALLED_VERSION_STORAGE_KEY } from '@/lib/version';

const POLL_INTERVAL_MS = 45_000; // 45 seconds
const LEGACY_APP_VERSION_KEY = 'jamfree_app_version';

function readSavedVersion(): string | null {
  try {
    const current = window.localStorage.getItem(INSTALLED_VERSION_STORAGE_KEY);
    if (current) return current;
    const legacy = window.localStorage.getItem(LEGACY_APP_VERSION_KEY);
    if (legacy) {
      window.localStorage.setItem(INSTALLED_VERSION_STORAGE_KEY, legacy);
      return legacy;
    }
    return null;
  } catch {
    return null;
  }
}

function writeSavedVersion(version: string): void {
  try {
    window.localStorage.setItem(INSTALLED_VERSION_STORAGE_KEY, version);
    window.localStorage.setItem(LEGACY_APP_VERSION_KEY, version);
  } catch {
    // Ignore storage errors in private mode
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export function usePwaUpdate() {
  const router = useRouter();
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [updateProgress, setUpdateProgress] = useState(0);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateCheckMessage, setUpdateCheckMessage] = useState<string | null>(null);
  const [installedVersion, setInstalledVersion] = useState<string>(() => {
    if (typeof window === 'undefined') return APP_VERSION;
    return readSavedVersion() ?? APP_VERSION;
  });
  const [latestVersion, setLatestVersion] = useState<string>(APP_VERSION);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const latestVersionRef = useRef<string>(APP_VERSION);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const hadControllerOnMount =
      'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller);
    const savedOnMount = readSavedVersion();
    const effectiveInstalled = savedOnMount ?? APP_VERSION;
    if (!savedOnMount) {
      writeSavedVersion(APP_VERSION);
    }

    const isExistingInstall = hadControllerOnMount || Boolean(savedOnMount);

    const markUpdateAvailable = (targetVersion?: string) => {
      if (cancelled || !isExistingInstall) return;
      const nextVer = targetVersion ?? latestVersionRef.current;
      const currentInstalled = readSavedVersion() ?? APP_VERSION;
      if (nextVer && currentInstalled === nextVer) {
        return;
      }
      if (nextVer) {
        latestVersionRef.current = nextVer;
        setLatestVersion(nextVer);
      }
      setUpdateAvailable(true);
      setDismissed(false);
    };

    // Strip ?updateAvailable=1 (or ?checkUpdate=true) from push notification click.
    // Only show the update banner if the deployed/notified version differs from installedVersion.
    let notifParamVersion: string | null = null;
    try {
      const params = new URLSearchParams(window.location.search);
      const hasUpdateParam =
        params.get('updateAvailable') === '1' ||
        params.get('checkUpdate') === 'true';
      notifParamVersion = params.get('v');

      if (hasUpdateParam) {
        if (
          isExistingInstall &&
          notifParamVersion &&
          notifParamVersion !== effectiveInstalled
        ) {
          markUpdateAvailable(notifParamVersion);
        }
        params.delete('updateAvailable');
        params.delete('checkUpdate');
        params.delete('v');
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
      const currentInstalled = readSavedVersion() ?? APP_VERSION;
      if (latestVersionRef.current !== currentInstalled) {
        markUpdateAvailable(latestVersionRef.current);
      }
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
              handleNewWorker(worker);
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
              handleNewWorker(newWorker);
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
        const res = await fetch('/api/version', {
          cache: 'no-store',
          signal: AbortSignal.timeout(4000),
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { version?: string };
        if (!data.version || cancelled) return;

        latestVersionRef.current = data.version;
        setLatestVersion(data.version);

        const saved = readSavedVersion();
        if (!saved) {
          writeSavedVersion(data.version);
          setInstalledVersion(data.version);
        } else if (saved !== data.version) {
          markUpdateAvailable(data.version);
        } else {
          // Device is already on the latest version — ensure no fake update banner is shown
          setUpdateAvailable(false);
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

  const checkForUpdates = useCallback(async () => {
    setCheckingUpdate(true);
    setUpdateCheckMessage(null);
    setDismissed(false);

    try {
      let foundUpdate = false;
      const reg =
        registrationRef.current ??
        (typeof navigator !== 'undefined' && 'serviceWorker' in navigator
          ? await navigator.serviceWorker.getRegistration()
          : undefined);

      if (reg) {
        registrationRef.current = reg;
        await reg.update().catch(() => undefined);
        if (reg.waiting) {
          foundUpdate = true;
          setLatestVersion((prev) => prev || APP_VERSION);
          setUpdateAvailable(true);
        }
      }

      const res = await fetch('/api/version', {
        cache: 'no-store',
        signal: AbortSignal.timeout(4500),
      });
      if (res.ok) {
        const data = (await res.json()) as { version?: string };
        const serverVersion = data.version?.trim();
        if (serverVersion && serverVersion !== installedVersion) {
          foundUpdate = true;
          latestVersionRef.current = serverVersion;
          setLatestVersion(serverVersion);
          setUpdateAvailable(true);
        }
      }

      if (!foundUpdate) {
        setUpdateCheckMessage(`You're up to date (v${installedVersion})`);
      }
    } catch {
      setUpdateCheckMessage('Unable to check right now. Try again.');
    } finally {
      setCheckingUpdate(false);
    }
  }, [installedVersion]);

  const applyUpdate = useCallback(async () => {
    setUpdating(true);
    setUpdateProgress(8);

    const targetVersion = latestVersionRef.current || APP_VERSION;

    try {
      const reg =
        registrationRef.current ??
        (typeof navigator !== 'undefined' && 'serviceWorker' in navigator
          ? await navigator.serviceWorker.getRegistration()
          : undefined);
      const waiting = reg?.waiting;

      setUpdateProgress(22);

      if (waiting) {
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            resolve();
          };
          navigator.serviceWorker.addEventListener('controllerchange', finish, {
            once: true,
          });
          waiting.postMessage({ type: 'SKIP_WAITING' });
          window.setTimeout(finish, 900);
        });
      }

      setUpdateProgress(52);

      // Pre-warm updated shell & version endpoint cleanly in the background
      await Promise.allSettled([
        fetch('/', { cache: 'reload', signal: AbortSignal.timeout(3500) }),
        fetch('/manifest.json', { cache: 'reload', signal: AbortSignal.timeout(3500) }),
        fetch('/api/version', { cache: 'no-store', signal: AbortSignal.timeout(3500) }),
      ]);

      setUpdateProgress(84);
      await sleep(180);

      writeSavedVersion(targetVersion);
      setInstalledVersion(targetVersion);
      setUpdateProgress(100);

      router.refresh();
      await sleep(420);

      setUpdateAvailable(false);
      setDismissed(false);
    } catch {
      writeSavedVersion(targetVersion);
      setInstalledVersion(targetVersion);
      setUpdateProgress(100);
      await sleep(300);
      setUpdateAvailable(false);
    } finally {
      setUpdating(false);
      setUpdateProgress(0);
    }
  }, [router]);

  return {
    updateAvailable: updateAvailable && !dismissed,
    updating,
    updateProgress,
    checkingUpdate,
    updateCheckMessage,
    installedVersion,
    latestVersion,
    applyUpdate,
    dismissUpdate,
    checkForUpdates,
  };
}
