'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APP_VERSION,
  CLIENT_BUILD_ID,
  INSTALLED_VERSION_STORAGE_KEY,
} from '@/lib/version';

const POLL_INTERVAL_MS = 45_000; // 45 seconds
const SEEN_VERSION_STORAGE_KEY = 'jamfree_seen_version';
const LEGACY_APP_VERSION_KEY = 'jamfree_app_version';
const INSTALLED_BUILD_STORAGE_KEY = 'jamfree_installed_build_id';

function isSemanticVersion(val: string | null | undefined): val is string {
  return Boolean(val && /^\d+\.\d+\.\d+$/.test(val.trim()));
}

function compareSemver(a: string, b: string): number {
  const pa = a.trim().split('.').map(Number);
  const pb = b.trim().split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

function readSeenVersion(): string | null {
  try {
    const seen = window.localStorage.getItem(SEEN_VERSION_STORAGE_KEY);
    if (isSemanticVersion(seen)) return seen.trim();
    return null;
  } catch {
    return null;
  }
}

function readSavedVersion(): string | null {
  try {
    const seen = readSeenVersion();
    if (seen) return seen;
    const current = window.localStorage.getItem(INSTALLED_VERSION_STORAGE_KEY);
    if (isSemanticVersion(current)) return current.trim();
    const legacy = window.localStorage.getItem(LEGACY_APP_VERSION_KEY);
    if (isSemanticVersion(legacy)) {
      window.localStorage.setItem(INSTALLED_VERSION_STORAGE_KEY, legacy.trim());
      return legacy.trim();
    }
    return null;
  } catch {
    return null;
  }
}

function writeSavedVersion(version: string, buildId?: string): void {
  try {
    const cleanVersion = isSemanticVersion(version) ? version.trim() : APP_VERSION;
    window.localStorage.setItem(SEEN_VERSION_STORAGE_KEY, cleanVersion);
    window.localStorage.setItem(INSTALLED_VERSION_STORAGE_KEY, cleanVersion);
    window.localStorage.setItem(LEGACY_APP_VERSION_KEY, cleanVersion);
    if (buildId) {
      window.localStorage.setItem(INSTALLED_BUILD_STORAGE_KEY, buildId.trim());
    }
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
  const latestBuildIdRef = useRef<string>(CLIENT_BUILD_ID);
  const userClickedUpdateRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const hadControllerOnMount =
      'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller);
    const seenOnMount = readSeenVersion();
    const effectiveInstalled = seenOnMount ?? APP_VERSION;

    // On first-time visit / fresh PWA install (null) or matching current APP_VERSION,
    // immediately record APP_VERSION and never show an update banner on load.
    if (!seenOnMount || seenOnMount === APP_VERSION) {
      writeSavedVersion(APP_VERSION, CLIENT_BUILD_ID);
    }

    const isExistingInstall =
      seenOnMount !== null && compareSemver(APP_VERSION, seenOnMount) > 0;

    const markUpdateAvailable = (targetVersion?: string) => {
      if (cancelled) return;
      const nextVer = isSemanticVersion(targetVersion)
        ? targetVersion.trim()
        : latestVersionRef.current;
      if (nextVer) {
        latestVersionRef.current = nextVer;
        setLatestVersion(nextVer);
      }
      setUpdateAvailable(true);
      setDismissed(false);
    };

    if (isExistingInstall) {
      markUpdateAvailable(APP_VERSION);
    }

    // Strip ?show_update=1 / ?updateAvailable=1 / ?checkUpdate=true from notification click.
    // Never auto-reload on notification open; show the Update Now banner instead.
    let notifParamVersion: string | null = null;
    try {
      const params = new URLSearchParams(window.location.search);
      const hasShowUpdate = params.get('show_update') === '1';
      const hasUpdateParam =
        hasShowUpdate ||
        params.get('updateAvailable') === '1' ||
        params.get('checkUpdate') === 'true';
      notifParamVersion = params.get('v');

      if (hasUpdateParam) {
        if (hasShowUpdate) {
          markUpdateAvailable(
            isSemanticVersion(notifParamVersion) ? notifParamVersion : APP_VERSION
          );
        } else if (
          seenOnMount &&
          isSemanticVersion(notifParamVersion) &&
          compareSemver(notifParamVersion, effectiveInstalled) > 0
        ) {
          markUpdateAvailable(notifParamVersion);
        }
        params.delete('show_update');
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

    const handleNewWorker = (worker: ServiceWorker | null, fromUpdateFound = false) => {
      if (!worker) return;
      if (!hadControllerOnMount) {
        // Fresh install: activate silently without showing "Update Available"
        worker.postMessage({ type: 'SKIP_WAITING' });
        return;
      }
      // Only show update prompt for a genuine waiting SW when either:
      // 1) a new worker finished installing after initial page load, or
      // 2) an existing user already had a seen version on mount
      if (fromUpdateFound || seenOnMount) {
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
              handleNewWorker(worker, true);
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
              handleNewWorker(newWorker, true);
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
        const data = (await res.json()) as { version?: string; buildId?: string };
        if (!data.version || cancelled) return;

        const serverVersion = isSemanticVersion(data.version)
          ? data.version.trim()
          : APP_VERSION;
        const serverBuildId = (data.buildId || serverVersion).trim();

        latestVersionRef.current = serverVersion;
        latestBuildIdRef.current = serverBuildId;
        setLatestVersion(serverVersion);

        const savedSeenVersion = readSeenVersion();
        if (!savedSeenVersion) {
          // Brand-new first install: silently record current version, never prompt
          writeSavedVersion(serverVersion, serverBuildId);
          setInstalledVersion(serverVersion);
        } else if (compareSemver(serverVersion, savedSeenVersion) > 0) {
          markUpdateAvailable(serverVersion);
        } else if (!registrationRef.current?.waiting) {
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
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as
        | { type?: string; showUpdate?: boolean; version?: string }
        | undefined;
      if (data?.type === 'JAMFREE_NOTIFICATION_CLICK' || data?.showUpdate) {
        markUpdateAvailable(
          isSemanticVersion(data?.version) ? data.version : APP_VERSION
        );
      }
      void checkForUpdates();
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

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
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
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
        const data = (await res.json()) as { version?: string; buildId?: string };
        const serverVersion = isSemanticVersion(data.version)
          ? data.version.trim()
          : APP_VERSION;
        const serverBuildId = (data.buildId || serverVersion).trim();
        const savedSeenVersion = readSeenVersion() ?? installedVersion;
        if (compareSemver(serverVersion, savedSeenVersion) > 0) {
          foundUpdate = true;
          latestVersionRef.current = serverVersion;
          latestBuildIdRef.current = serverBuildId;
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
    userClickedUpdateRef.current = true;
    setUpdating(true);
    setUpdateProgress(10);

    let targetVersion = latestVersionRef.current || APP_VERSION;
    let targetBuildId = latestBuildIdRef.current || CLIENT_BUILD_ID;

    try {
      const reg =
        registrationRef.current ??
        (typeof navigator !== 'undefined' && 'serviceWorker' in navigator
          ? await navigator.serviceWorker.getRegistration()
          : undefined);
      const waiting = reg?.waiting;

      setUpdateProgress(25);

      // Clear old Service Worker caches so fresh assets load immediately
      if (typeof window !== 'undefined' && 'caches' in window) {
        try {
          const keys = await window.caches.keys();
          await Promise.all(keys.map((key) => window.caches.delete(key)));
        } catch {
          // Ignore cache clear errors
        }
      }

      setUpdateProgress(48);

      if (waiting) {
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            resolve();
          };
          const handleControllerChange = () => {
            if (userClickedUpdateRef.current) {
              finish();
            }
          };
          navigator.serviceWorker.addEventListener(
            'controllerchange',
            handleControllerChange,
            { once: true }
          );
          waiting.postMessage({ type: 'SKIP_WAITING' });
          window.setTimeout(finish, 900);
        });
      }

      setUpdateProgress(72);

      // Fetch latest version & pre-warm updated shell cleanly
      const [versionRes] = await Promise.allSettled([
        fetch('/api/version', { cache: 'no-store', signal: AbortSignal.timeout(3500) }),
        fetch('/', { cache: 'reload', signal: AbortSignal.timeout(3500) }),
        fetch('/manifest.json', { cache: 'reload', signal: AbortSignal.timeout(3500) }),
      ]);

      if (versionRes.status === 'fulfilled' && versionRes.value.ok) {
        try {
          const vData = (await versionRes.value.json()) as {
            version?: string;
            buildId?: string;
          };
          if (isSemanticVersion(vData.version)) {
            targetVersion = vData.version.trim();
          }
          if (vData.buildId) {
            targetBuildId = vData.buildId.trim();
          }
        } catch {
          // ignore JSON parse error
        }
      }

      setUpdateProgress(90);
      await sleep(150);

      writeSavedVersion(targetVersion, targetBuildId);
      setInstalledVersion(targetVersion);
      setUpdateProgress(100);

      await sleep(320);
      setUpdateAvailable(false);
      setDismissed(false);

      if (typeof window !== 'undefined' && userClickedUpdateRef.current) {
        window.location.reload();
      } else {
        router.refresh();
      }
    } catch {
      writeSavedVersion(targetVersion, targetBuildId);
      setInstalledVersion(targetVersion);
      setUpdateProgress(100);
      await sleep(260);
      setUpdateAvailable(false);
      if (typeof window !== 'undefined' && userClickedUpdateRef.current) {
        window.location.reload();
      }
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
