'use client';

import dynamic from 'next/dynamic';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  Copy,
  Crown,
  LocateFixed,
  Lock,
  LogOut,
  Map as MapIcon,
  MapPin,
  Navigation,
  RefreshCw,
  Route,
  Search,
  Settings as SettingsIcon,
  Share,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import Image from 'next/image';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdBanner } from '@/components/AdBanner';
import { CorridorCard } from '@/components/CorridorCard';
import { DestinationPlanner } from '@/components/DestinationPlanner';
import { DriverModeHud } from '@/components/DriverModeHud';
import { MapErrorBoundary } from '@/components/MapErrorBoundary';
import { ProStatusState, ProUpgradeModal } from '@/components/ProUpgradeModal';
import { RoadsOverview } from '@/components/RoadsOverview';
import { SavedRushHourRoutesCard } from '@/components/SavedRushHourRoutesCard';
import { SplashScreen } from '@/components/SplashScreen';
import { INITIAL_KAMPALA_CORRIDORS } from '@/data/kampala-corridors';
import { useDriverAudio, VoiceSpeed } from '@/hooks/useDriverAudio';
import { usePwaUpdate } from '@/hooks/usePwaUpdate';
import { KAMPALA_DEMO_SPOTS, useUserLocation } from '@/hooks/useUserLocation';
import { useWakeLock } from '@/hooks/useWakeLock';
import { isInAppBrowser, isStandalonePwa } from '@/lib/in-app-browser';
import {
  analyzeLocationTraffic,
  distanceToCorridorKm,
  formatDistance,
  haversineKm,
} from '@/lib/location-traffic';
import { normalizeUgandanPhone } from '@/lib/phone';
import {
  analyzeDestinationRoute,
  DestinationPlace,
  formatEtaDuration,
  formatRemainingDistance,
  trimRouteToOrigin,
} from '@/lib/route-planner';
import { useLiquidGlassPointer } from '@/components/LiquidGlass';
import { LiquidGlassSegmentedBar } from '@/components/LiquidGlassSegmentedBar';
import { FloatingSearchPill } from '@/components/FloatingSearchPill';
import { CAUSE_META, formatRelativeTime, STATUS_META } from '@/lib/status-styles';
import {
  Corridor,
  Direction,
  RoutePoint,
  SavedRushHourRoute,
} from '@/types/traffic';

const KampalaMap = dynamic(() => import('@/components/KampalaMap'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#141921] text-sm text-[#9ca3af]">
      Loading Kampala map…
    </div>
  ),
});

type AppTab = 'map' | 'roads' | 'alerts' | 'settings';
type DirectionFilter = 'all' | Direction;

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

const CORRIDORS_CACHE_KEY = 'jamfree_corridors_cache_v1';
const PRO_STATUS_CACHE_KEY = 'jamfree_pro_status_cache_v1';

function readCachedCorridors(): Corridor[] {
  if (typeof window === 'undefined') return INITIAL_KAMPALA_CORRIDORS;
  try {
    const raw = window.localStorage.getItem(CORRIDORS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Corridor[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return INITIAL_KAMPALA_CORRIDORS;
}

const OWNER_PRO_PHONE = '+256768939806';
const OWNER_PRO_PLAN = 'Owner Lifetime Pro';
const OWNER_PRO_EXPIRES_AT = '2099-12-31T23:59:59.000Z';

function isOwnerProPhone(phone: string | null | undefined): boolean {
  if (!phone) return false;
  const trimmed = phone.trim();
  if (trimmed === OWNER_PRO_PHONE) return true;
  return normalizeUgandanPhone(trimmed) === OWNER_PRO_PHONE;
}

function readCachedProStatus(): ProStatusState {
  const fallback: ProStatusState = {
    isPro: false,
    expiresAt: null,
    phone: null,
    planType: null,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(PRO_STATUS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ProStatusState;
      if (typeof parsed.isPro === 'boolean') return parsed;
    }
  } catch {
    // ignore
  }
  return fallback;
}

export function JamFreeApp() {
  const {
    updateAvailable,
    updating,
    updateProgress,
    checkingUpdate,
    updateCheckMessage,
    installedVersion,
    latestVersion,
    applyUpdate,
    dismissUpdate,
    checkForUpdates,
  } = usePwaUpdate();
  const [corridors, setCorridors] = useState<Corridor[]>(readCachedCorridors);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('map');
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('all');
  const [query, setQuery] = useState('');
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState<string>('Updating…');
  const [lastUpdatedTime, setLastUpdatedTime] = useState<number | null>(null);
  const [clockLabel, setClockLabel] = useState<string>('');
  const [autoSpeakLocation, setAutoSpeakLocation] = useState(true);
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null);
  const [pickingLocation, setPickingLocation] = useState(false);
  const [destination, setDestination] = useState<DestinationPlace | null>(null);
  const [showIosInstallBanner, setShowIosInstallBanner] = useState(false);
  const [showInAppBrowserBanner, setShowInAppBrowserBanner] = useState(false);
  const [pushStatus, setPushStatus] = useState<
    'idle' | 'subscribing' | 'enabled' | 'denied' | 'unsupported' | 'error'
  >('idle');
  const [updateAlertsEnabled, setUpdateAlertsEnabled] = useState(false);
  const [jamAlertsEnabled, setJamAlertsEnabled] = useState(false);
  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const [proStatus, setProStatus] = useState<ProStatusState>(
    readCachedProStatus
  );
  const [proModalOpen, setProModalOpen] = useState(false);
  const [proModalInitialView, setProModalInitialView] = useState<
    'upgrade' | 'access'
  >('upgrade');
  const [savedRecoveryCode, setSavedRecoveryCode] = useState<string | null>(
    () => {
      if (typeof window === 'undefined') return null;
      try {
        return window.localStorage.getItem('jamfree_recovery_code_v1');
      } catch {
        return null;
      }
    }
  );
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [savedRoutes, setSavedRoutes] = useState<SavedRushHourRoute[]>([]);
  const [savingRoute, setSavingRoute] = useState(false);
  const [tripStart, setTripStart] = useState<{
    destId: string;
    lat: number;
    lng: number;
  } | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [routeState, setRouteState] = useState<{
    destId: string;
    coords: [number, number][];
    alternatives: [number, number][][];
    distanceKm: number | null;
    offlineError: string | null;
  } | null>(null);
  const lastFetchedRouteRef = useRef<{
    destId: string;
    lat: number;
    lng: number;
  } | null>(null);
  const glassHandlers = useLiquidGlassPointer<HTMLButtonElement>();

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const location = useUserLocation();

  // Smart GPS permission check: auto-locate returning users with 'granted' permission, zero popup on first load
  useEffect(() => {
    let active = true;
    const checkPermissionAndAutoLocate = async () => {
      try {
        if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
          const status = await navigator.permissions.query({
            name: 'geolocation' as PermissionName,
          });
          if (active && status.state === 'granted') {
            location.requestLocation(true, true);
          }
        }
      } catch {
        // Unsupported (e.g., iOS Safari) — stay centered on Kampala with zero popup
      }
    };
    void checkPermissionAndAutoLocate();
    return () => {
      active = false;
    };
    // Run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Detect iOS Safari (non-standalone) for "Add to Home Screen" install guide
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const ua = navigator.userAgent || '';
    const isNonIosDesktopOrAndroid = /Android|Windows|Win32|Win64|Linux|CrOS/i.test(ua);
    const isIosDevice =
      !isNonIosDesktopOrAndroid &&
      (/iPhone|iPad|iPod/i.test(ua) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) &&
      !('MSStream' in window);
    const navWithStandalone = window.navigator as Navigator & {
      standalone?: boolean;
    };
    const isStandalone =
      Boolean(navWithStandalone.standalone) ||
      window.matchMedia('(display-mode: standalone)').matches;
    if (!isIosDevice || isStandalone) return;
    try {
      if (window.localStorage.getItem('jamfree_ios_install_dismissed_v1') === '1') {
        return;
      }
    } catch {
      // ignore
    }
    const timer = window.setTimeout(() => setShowIosInstallBanner(true), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const dismissIosInstallBanner = useCallback(() => {
    setShowIosInstallBanner(false);
    try {
      window.localStorage.setItem('jamfree_ios_install_dismissed_v1', '1');
    } catch {
      // ignore
    }
  }, []);

  // Detect embedded social in-app browsers (Instagram, TikTok, Facebook) when not running as PWA
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!isInAppBrowser() || isStandalonePwa()) return;
    try {
      if (
        window.sessionStorage.getItem('jamfree_inapp_banner_dismissed_v1') === '1'
      ) {
        return;
      }
    } catch {
      // ignore
    }
    const timer = window.setTimeout(() => setShowInAppBrowserBanner(true), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const dismissInAppBrowserBanner = useCallback(() => {
    setShowInAppBrowserBanner(false);
    try {
      window.sessionStorage.setItem('jamfree_inapp_banner_dismissed_v1', '1');
    } catch {
      // ignore
    }
  }, []);

  const persistAlertPrefs = useCallback(
    (nextUpdate: boolean, nextJam: boolean) => {
      try {
        window.localStorage.setItem(
          'jamfree_alert_prefs_v1',
          JSON.stringify({ updateAlerts: nextUpdate, jamAlerts: nextJam })
        );
      } catch {
        // ignore
      }
    },
    []
  );

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('Notification' in window) ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      return;
    }

    let savedPrefs = { updateAlerts: true, jamAlerts: true };
    try {
      const raw = window.localStorage.getItem('jamfree_alert_prefs_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as {
          updateAlerts?: boolean;
          jamAlerts?: boolean;
        };
        savedPrefs = {
          updateAlerts: parsed.updateAlerts !== false,
          jamAlerts: parsed.jamAlerts !== false,
        };
      }
    } catch {
      // ignore
    }

    if (Notification.permission === 'denied') {
      const timer = window.setTimeout(() => {
        setPushStatus('denied');
        setUpdateAlertsEnabled(false);
        setJamAlertsEnabled(false);
      }, 0);
      return () => window.clearTimeout(timer);
    }

    let active = true;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (!active) return;
        if (sub && Notification.permission === 'granted') {
          setPushStatus('enabled');
          setUpdateAlertsEnabled(savedPrefs.updateAlerts);
          setJamAlertsEnabled(savedPrefs.jamAlerts);
          persistAlertPrefs(savedPrefs.updateAlerts, savedPrefs.jamAlerts);
          void fetch('/api/push/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...sub.toJSON(),
              preferences: savedPrefs,
            }),
          }).catch(() => {});
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [persistAlertPrefs]);

  const openProModal = useCallback((view: 'upgrade' | 'access' = 'upgrade') => {
    setProModalInitialView(view);
    setProModalOpen(true);
  }, []);

  useEffect(() => {
    let active = true;
    let pollTimer: number | null = null;
    const initTimer = window.setTimeout(() => setNowMs(Date.now()), 0);

    const params =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search)
        : null;
    const isPaymentReturn = params?.get('payment') === 'success';
    const paymentRef =
      params?.get('ref')?.trim() || params?.get('orderId')?.trim() || '';
    if (isPaymentReturn && typeof window !== 'undefined') {
      window.history.replaceState({}, '', window.location.pathname);
    }

    const applyUnlockedStatus = (data: ProStatusState): boolean => {
      if (!active) return false;
      setProStatus(data);
      try {
        window.localStorage.setItem(
          PRO_STATUS_CACHE_KEY,
          JSON.stringify({
            isPro: data.isPro,
            expiresAt: data.expiresAt,
            phone: data.phone,
            planType: data.planType,
          })
        );
      } catch {
        // ignore
      }
      if (data.recoveryCode) {
        setSavedRecoveryCode(data.recoveryCode);
        try {
          window.localStorage.setItem(
            'jamfree_recovery_code_v1',
            data.recoveryCode
          );
        } catch {
          // ignore
        }
        setProModalInitialView('upgrade');
        setProModalOpen(true);
      }
      return data.isPro;
    };

    const checkStatus = async () => {
      try {
        if (isPaymentReturn && paymentRef) {
          const verifyRes = await fetch(
            `/api/payments/verify?ref=${encodeURIComponent(paymentRef)}`,
            {
              cache: 'no-store',
              signal: AbortSignal.timeout(4500),
            }
          );
          if (verifyRes.ok && active) {
            const vData = (await verifyRes.json()) as ProStatusState & {
              paid?: boolean;
            };
            if (vData.paid || vData.isPro) {
              return applyUnlockedStatus(vData);
            }
          }
        }

        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 4000);
        try {
          const res = await fetch('/api/user/status', {
            cache: 'no-store',
            signal: controller.signal,
          });
          if (!res.ok || !active) return false;
          const data = (await res.json()) as ProStatusState;
          return applyUnlockedStatus(data);
        } finally {
          window.clearTimeout(timeoutId);
        }
      } catch {
        return false;
      }
    };

    void checkStatus().then((unlocked) => {
      if (!active || unlocked || !isPaymentReturn) return;
      let attempts = 0;
      pollTimer = window.setInterval(() => {
        attempts += 1;
        void checkStatus().then((nowUnlocked) => {
          if ((nowUnlocked || attempts >= 10) && pollTimer !== null) {
            window.clearInterval(pollTimer);
            pollTimer = null;
          }
        });
      }, 1500);
    });

    return () => {
      active = false;
      window.clearTimeout(initTimer);
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
      }
    };
  }, []);

  const handleToggleAlertPreference = useCallback(
    async (kind: 'update' | 'jam') => {
      if (kind === 'jam' && !jamAlertsEnabled && !proStatus.isPro) {
        openProModal('upgrade');
        return;
      }
      const nextUpdate =
        kind === 'update' ? !updateAlertsEnabled : updateAlertsEnabled;
      const nextJam = kind === 'jam' ? !jamAlertsEnabled : jamAlertsEnabled;

      if (!nextUpdate && !nextJam) {
        setUpdateAlertsEnabled(false);
        setJamAlertsEnabled(false);
        persistAlertPrefs(false, false);
        void (async () => {
          try {
            const timeoutPromise = new Promise<never>((_, reject) => {
              window.setTimeout(() => reject(new Error('timeout')), 4000);
            });
            const reg = await Promise.race([
              navigator.serviceWorker.ready,
              timeoutPromise,
            ]);
            const sub = await reg.pushManager.getSubscription();
            if (sub) {
              const controller = new AbortController();
              const timer = window.setTimeout(() => controller.abort(), 4000);
              try {
                await fetch('/api/push/subscribe', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  signal: controller.signal,
                  body: JSON.stringify({
                    ...sub.toJSON(),
                    preferences: { updateAlerts: false, jamAlerts: false },
                  }),
                });
              } finally {
                window.clearTimeout(timer);
              }
            }
          } catch {
            // ignore
          }
        })();
        return;
      }

      if (
        typeof window === 'undefined' ||
        !('Notification' in window) ||
        !('serviceWorker' in navigator) ||
        !('PushManager' in window)
      ) {
        setPushStatus('unsupported');
        setPushMessage(
          'Push alerts on iPhone require adding JamFree to your Home Screen first (Share → Add to Home Screen).'
        );
        return;
      }

      setPushStatus('subscribing');
      setPushMessage(null);

      try {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          setPushStatus('denied');
          setUpdateAlertsEnabled(false);
          setJamAlertsEnabled(false);
          persistAlertPrefs(false, false);
          setPushMessage(
            'Notifications were blocked. Enable them in your browser or iPhone Settings.'
          );
          return;
        }

        // Immediately reflect ON / Enabled state in UI & localStorage
        const prefs = { updateAlerts: nextUpdate, jamAlerts: nextJam };
        setUpdateAlertsEnabled(nextUpdate);
        setJamAlertsEnabled(nextJam);
        persistAlertPrefs(nextUpdate, nextJam);
        setPushStatus('enabled');
        setPushMessage(
          'Notifications enabled! Syncing push alerts in the background…'
        );

        // Complete service worker push subscription in the background with 4s timeouts
        void (async () => {
          const withTimeout = <T,>(promise: Promise<T>, ms = 4000): Promise<T> =>
            new Promise<T>((resolve, reject) => {
              const timer = window.setTimeout(
                () => reject(new Error('Push setup timed out')),
                ms
              );
              promise.then(
                (value) => {
                  window.clearTimeout(timer);
                  resolve(value);
                },
                (err) => {
                  window.clearTimeout(timer);
                  reject(err);
                }
              );
            });

          const fetchWithTimeout = async (
            input: RequestInfo | URL,
            init?: RequestInit,
            ms = 4000
          ) => {
            const controller = new AbortController();
            const timer = window.setTimeout(() => controller.abort(), ms);
            try {
              return await fetch(input, { ...init, signal: controller.signal });
            } finally {
              window.clearTimeout(timer);
            }
          };

          try {
            const reg = await withTimeout(navigator.serviceWorker.ready, 4000);
            let subscription = await withTimeout(
              reg.pushManager.getSubscription(),
              4000
            );
            if (!subscription) {
              let publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';
              if (!publicKey) {
                const keyRes = await fetchWithTimeout('/api/push/subscribe');
                if (keyRes.ok) {
                  const keyData = (await keyRes.json()) as {
                    publicKey?: string | null;
                  };
                  publicKey = keyData.publicKey ?? '';
                }
              }
              if (!publicKey) return;
              subscription = await withTimeout(
                reg.pushManager.subscribe({
                  userVisibleOnly: true,
                  applicationServerKey: urlBase64ToUint8Array(publicKey),
                }),
                4000
              );
            }

            const saveRes = await fetchWithTimeout('/api/push/subscribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ...subscription.toJSON(),
                preferences: prefs,
              }),
            });

            if (saveRes.ok) {
              setPushMessage(
                'Alert preferences saved! You will receive background push notifications even when JamFree is closed.'
              );
            }
          } catch {
            // Keep UI enabled because permission is granted; background sync will retry on next visit
            setPushMessage('Notifications enabled on this device.');
          }
        })();
      } catch {
        setPushStatus('error');
        setPushMessage(
          'Unable to enable push alerts right now. Make sure JamFree is installed on your Home Screen.'
        );
      }
    },
    [jamAlertsEnabled, openProModal, persistAlertPrefs, proStatus.isPro, updateAlertsEnabled]
  );

  const formatUpdatedLabel = useCallback((timestampMs: number | null) => {
    if (!timestampMs) return 'Updating…';
    const diffSec = Math.max(1, Math.floor((Date.now() - timestampMs) / 1000));
    if (diffSec < 10) return 'Updated just now';
    if (diffSec < 60) return `Updated ${diffSec} sec ago`;
    return `Updated ${Math.floor(diffSec / 60)}m ago`;
  }, []);

  const fetchCorridors = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 4000);
      try {
        const res = await fetch('/api/traffic', {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { corridors?: Corridor[] };
        if (!Array.isArray(data.corridors)) return;
        const now = Date.now();
        setCorridors(data.corridors);
        try {
          window.localStorage.setItem(
            CORRIDORS_CACHE_KEY,
            JSON.stringify(data.corridors)
          );
        } catch {
          // ignore
        }
        setLastUpdatedTime(now);
        setLastUpdatedLabel('Updated just now');
      } catch {
        // Keep existing corridors if offline or slow network
      } finally {
        window.clearTimeout(timeoutId);
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 4000);
      try {
        const res = await fetch('/api/traffic', {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok || !active) return;
        const data = (await res.json()) as { corridors?: Corridor[] };
        if (!active || !Array.isArray(data.corridors)) return;
        setCorridors(data.corridors);
        try {
          window.localStorage.setItem(
            CORRIDORS_CACHE_KEY,
            JSON.stringify(data.corridors)
          );
        } catch {
          // ignore
        }
        setLastUpdatedTime(Date.now());
        setLastUpdatedLabel('Updated just now');
      } catch {
        // Keep initial state gracefully when offline
      } finally {
        window.clearTimeout(timeoutId);
        if (active) setLoading(false);
      }
    };
    void loadInitial();
    const interval = window.setInterval(() => void fetchCorridors(false), 60_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [fetchCorridors]);

  useEffect(() => {
    const updateClock = () => {
      setClockLabel(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );
      setLastUpdatedLabel(formatUpdatedLabel(lastUpdatedTime));
    };
    const raf = window.requestAnimationFrame(updateClock);
    const t = window.setInterval(updateClock, 15_000);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearInterval(t);
    };
  }, [formatUpdatedLabel, lastUpdatedTime]);

  // Fetch real road-following polyline from /api/route when destination changes or user moves > 350m
  useEffect(() => {
    if (!destination) {
      lastFetchedRouteRef.current = null;
      return;
    }

    const originLat = location.coords?.lat ?? 0.3136;
    const originLng = location.coords?.lng ?? 32.5811;
    const prev = lastFetchedRouteRef.current;

    if (
      prev &&
      prev.destId === destination.id &&
      haversineKm(prev.lat, prev.lng, originLat, originLng) < 0.35
    ) {
      return;
    }

    lastFetchedRouteRef.current = {
      destId: destination.id,
      lat: originLat,
      lng: originLng,
    };

    let active = true;
    const destId = destination.id;
    const destLat = destination.lat;
    const destLng = destination.lng;

    const loadRoute = async () => {
      const fetchWithTimeout = async (url: string, ms: number) => {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), ms);
        try {
          return await fetch(url, { signal: controller.signal });
        } finally {
          window.clearTimeout(timer);
        }
      };

      try {
        const res = await fetchWithTimeout(
          `/api/route?startLng=${originLng}&startLat=${originLat}&endLng=${destLng}&endLat=${destLat}`,
          9000
        );
        if (res.ok && active) {
          const data = (await res.json()) as {
            coordinates?: [number, number][];
            alternatives?: Array<{ coordinates?: [number, number][] }>;
            distanceKm?: number | null;
            source?: string;
            error?: string;
          };
          if (!active) return;
          if (Array.isArray(data.coordinates) && data.coordinates.length >= 2) {
            const altCoords = (data.alternatives ?? [])
              .map((a) => a.coordinates)
              .filter(
                (c): c is [number, number][] => Array.isArray(c) && c.length >= 2
              );
            setRouteState({
              destId,
              coords: data.coordinates,
              alternatives: altCoords,
              distanceKm:
                typeof data.distanceKm === 'number' &&
                Number.isFinite(data.distanceKm)
                  ? data.distanceKm
                  : null,
              offlineError: null,
            });
            return;
          }
        }
      } catch {
        // Try direct OSRM fallback below if online
      }

      if (active && typeof navigator !== 'undefined' && navigator.onLine) {
        try {
          const directRes = await fetchWithTimeout(
            `https://router.project-osrm.org/route/v1/driving/${originLng},${originLat};${destLng},${destLat}?overview=full&geometries=geojson&alternatives=true`,
            8000
          );
          if (directRes.ok && active) {
            const osrmData = (await directRes.json()) as {
              routes?: Array<{
                distance: number;
                geometry?: { coordinates?: [number, number][] };
              }>;
            };
            const valid = (osrmData.routes ?? []).filter(
              (r) =>
                Array.isArray(r.geometry?.coordinates) &&
                r.geometry.coordinates.length >= 2
            );
            if (valid.length > 0) {
              setRouteState({
                destId,
                coords: valid[0].geometry!.coordinates!,
                alternatives: valid
                  .slice(1, 3)
                  .map((r) => r.geometry!.coordinates!),
                distanceKm: valid[0].distance / 1000,
                offlineError: null,
              });
              return;
            }
          }
        } catch {
          // Offline or OSRM unreachable
        }
      }

      if (active) {
        setRouteState({
          destId,
          coords: [
            [originLng, originLat],
            [destLng, destLat],
          ],
          alternatives: [],
          distanceKm: null,
          offlineError:
            'Road routing is unavailable offline. Showing direct route.',
        });
      }
    };

    void loadRoute();
    return () => {
      active = false;
    };
  }, [destination, location.coords?.lat, location.coords?.lng]);

  const liveRouteCoordinates = useMemo(() => {
    if (
      !destination ||
      !routeState ||
      routeState.destId !== destination.id ||
      routeState.coords.length < 2
    ) {
      return null;
    }
    const origin = location.coords
      ? { lat: location.coords.lat, lng: location.coords.lng }
      : { lat: 0.3136, lng: 32.5811 };
    return trimRouteToOrigin(routeState.coords, origin);
  }, [destination, routeState, location.coords]);

  const alternativeRouteCoordinates = useMemo(() => {
    if (
      !destination ||
      !routeState ||
      routeState.destId !== destination.id ||
      routeState.alternatives.length === 0
    ) {
      return null;
    }
    return routeState.alternatives;
  }, [destination, routeState]);

  const routeOfflineError =
    destination && routeState && routeState.destId === destination.id
      ? routeState.offlineError
      : null;

  const osrmDistanceKm =
    destination && routeState && routeState.destId === destination.id
      ? routeState.distanceKm
      : null;

  const locationSummary = useMemo(() => {
    if (!location.coords) return null;
    return analyzeLocationTraffic(location.coords, corridors);
  }, [location.coords, corridors]);

  useEffect(() => {
    if (!proStatus.isPro) {
      return;
    }
    let active = true;
    fetch('/api/user/routes', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { routes?: typeof savedRoutes } | null) => {
        if (active && Array.isArray(data?.routes)) {
          setSavedRoutes(data.routes);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [proStatus.isPro]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!destination || !location.coords) {
        if (tripStart !== null) setTripStart(null);
        return;
      }
      if (!tripStart || tripStart.destId !== destination.id) {
        setTripStart({
          destId: destination.id,
          lat: location.coords.lat,
          lng: location.coords.lng,
        });
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [destination, location.coords, tripStart]);

  const handleSaveRushHourRoute = async (payload: {
    origin: RoutePoint;
    destination: RoutePoint;
  }): Promise<boolean> => {
    if (!proStatus.isPro) {
      openProModal('upgrade');
      return false;
    }
    setSavingRoute(true);
    try {
      const res = await fetch('/api/user/routes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = (await res.json()) as { routes?: SavedRushHourRoute[] };
        if (Array.isArray(data.routes)) setSavedRoutes(data.routes);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      setSavingRoute(false);
    }
  };

  const handleDeleteRushHourRoute = async (id: string) => {
    try {
      const res = await fetch(`/api/user/routes?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        const data = (await res.json()) as { routes?: typeof savedRoutes };
        if (Array.isArray(data.routes)) setSavedRoutes(data.routes);
      }
    } catch {
      // ignore
    }
  };

  const handleSignOutPro = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setProStatus({
      isPro: false,
      expiresAt: null,
      phone: null,
      planType: null,
    });
    try {
      window.localStorage.removeItem(PRO_STATUS_CACHE_KEY);
    } catch {
      // ignore
    }
    setSavedRoutes([]);
    void fetchCorridors(false);
  };

  const hasMoved60m = useMemo(() => {
    if (!destination || !location.coords || !tripStart) return false;
    if (tripStart.destId !== destination.id) return false;
    return (
      haversineKm(
        tripStart.lat,
        tripStart.lng,
        location.coords.lat,
        location.coords.lng
      ) >= 0.06
    );
  }, [destination, location.coords, tripStart]);

  const routeAnalysis = useMemo(() => {
    if (!destination) {
      return null;
    }
    return analyzeDestinationRoute(
      location.coords,
      destination,
      corridors,
      liveRouteCoordinates,
      osrmDistanceKm
    );
  }, [
    location.coords,
    destination,
    corridors,
    liveRouteCoordinates,
    osrmDistanceKm,
  ]);

  const driverAudio = useDriverAudio(
    corridors,
    locationSummary,
    routeAnalysis,
    hasMoved60m,
    proStatus.isPro
  );

  // Keep phone screen awake while Driver Mode is active (Free & Pro)
  useWakeLock(driverAudio.enabled);

  const [arrivedBanner, setArrivedBanner] = useState<{ name: string } | null>(
    null
  );
  const arrivedDestIdRef = useRef<string | null>(null);

  // Automatic arrival detection (<= 60m) whenever live GPS location updates:
  // show green arrival toast, speak if audio is unmuted, and clear the blue route line after 2s.
  useEffect(() => {
    if (!destination || !location.coords) {
      return;
    }
    const distanceKm = haversineKm(
      location.coords.lat,
      location.coords.lng,
      destination.lat,
      destination.lng
    );
    if (distanceKm > 0.06) {
      if (arrivedDestIdRef.current === destination.id) {
        arrivedDestIdRef.current = null;
      }
      return;
    }
    if (arrivedDestIdRef.current === destination.id) {
      return;
    }
    arrivedDestIdRef.current = destination.id;
    const arrivedDest = destination;

    if (driverAudio.enabled) {
      driverAudio.announceArrival(arrivedDest.id);
    }

    const showTimer = window.setTimeout(() => {
      setArrivedBanner({ name: arrivedDest.name });
    }, 0);
    const clearTimer = window.setTimeout(() => {
      setDestination((prev) => (prev?.id === arrivedDest.id ? null : prev));
    }, 2000);

    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(clearTimer);
    };
  }, [destination, location.coords, driverAudio]);

  const handleToggleDriverMode = () => {
    if (!driverAudio.enabled && !location.coords) {
      location.requestLocation(true, true);
    }
    driverAudio.toggle();
  };

  const handleStartDriverMode = () => {
    if (!location.coords) {
      location.requestLocation(true, true);
    }
    driverAudio.enable();
  };

  const corridorMap = useMemo(
    () => new Map(corridors.map((c) => [c.id, c])),
    [corridors]
  );

  const alertCorridors = useMemo(() => {
    const issues = corridors.filter(
      (c) => c.status === 'jammed' || c.status === 'slow'
    );
    return issues.sort((a, b) => {
      if (a.status === b.status) return 0;
      return a.status === 'jammed' ? -1 : 1;
    });
  }, [corridors]);

  const distanceMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!location.coords) return map;
    for (const c of corridors) {
      map.set(c.id, distanceToCorridorKm(location.coords.lat, location.coords.lng, c));
    }
    return map;
  }, [corridors, location.coords]);

  const filteredCorridors = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = corridors.filter((c) => {
      if (directionFilter !== 'all' && c.direction !== directionFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.segment.toLowerCase().includes(q) ||
        (c.cause?.toLowerCase().includes(q) ?? false)
      );
    });

    if (location.coords) {
      return [...list].sort(
        (a, b) => (distanceMap.get(a.id) ?? 999) - (distanceMap.get(b.id) ?? 999)
      );
    }
    return list;
  }, [corridors, directionFilter, query, location.coords, distanceMap]);

  const handleFocusCorridor = (corridorId: string) => {
    setSelectedId(corridorId);
    setActiveTab('map');
  };

  const renderLocationTrafficCard = (compact = false) => {
    if (!location.coords) {
      return (
        <div className="rounded-2xl border border-white/10 bg-[#11151c] p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#22c55e]/30 bg-[#16a34a]/15 text-[#4ade80]">
                <LocateFixed className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">
                  Traffic Near Your Location
                </p>
                <p className="truncate text-[11px] text-[#9ca3af]">
                  {location.errorMessage ??
                    'Turn on location to see live traffic on your road'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => location.requestLocation(true)}
              className="min-h-[38px] shrink-0 rounded-xl bg-[#22c55e] px-3 py-1.5 text-xs font-semibold text-[#090b0e] transition hover:bg-[#16a34a]"
            >
              {location.state === 'locating' ? 'Locating…' : 'Use GPS'}
            </button>
          </div>
        </div>
      );
    }

    if (!locationSummary) return null;
    const nearestMeta = STATUS_META[locationSummary.nearest.corridor.status];

    return (
      <div className="rounded-2xl border border-white/10 bg-[#11151c] p-3.5">
        {/* Top header row: icon + label + status badge on left, action buttons on right */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${nearestMeta.iconBgClass}`}
            >
              <Navigation className="h-4 w-4" />
            </div>
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-[#9ca3af]">
                {location.coords.isSimulated
                  ? location.coords.label ?? 'Pinned Spot'
                  : 'Traffic Near You'}
              </span>
              <span
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold ${nearestMeta.badgeClass}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${nearestMeta.dotClass}`} />
                {nearestMeta.label}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {driverAudio.supported && (
              <button
                type="button"
                onClick={() =>
                  driverAudio.speakText(
                    `${locationSummary.headline}. ${locationSummary.detail}`
                  )
                }
                aria-label="Speak traffic near me"
                title="Speak traffic near me"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#171c25] text-[#d1d5db] hover:border-[#22c55e]/50 hover:text-white"
              >
                <Volume2 className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                handleFocusCorridor(locationSummary.nearest.corridor.id)
              }
              aria-label="Focus nearest road on map"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#171c25] text-[#d1d5db] hover:border-[#22c55e]/50 hover:text-white"
            >
              <MapPin className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Full-width body below header row */}
        <div className="mt-2.5 w-full">
          {!location.coords.isSimulated &&
            typeof location.coords.accuracy === 'number' &&
            location.coords.accuracy > 500 && (
              <span className="mb-1 inline-block rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                Approx. GPS (±{(location.coords.accuracy / 1000).toFixed(1)} km)
              </span>
            )}
          <p className="w-full text-xs font-semibold leading-snug text-white">
            {locationSummary.headline}
          </p>
          <p
            className={`mt-0.5 w-full text-[11px] text-[#9ca3af] ${
              compact ? 'truncate' : 'leading-relaxed'
            }`}
          >
            {locationSummary.detail}
          </p>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveTab('map');
                setPickingLocation((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:border-white/25 hover:bg-white/10"
            >
              <MapPin className="h-3 w-3 shrink-0 text-[#FFD60A]" />
              <span>{pickingLocation ? 'Tap map to pin…' : 'Pin exact spot'}</span>
            </button>
            {location.coords.label === 'My Pinned Spot' && (
              <button
                type="button"
                onClick={() => {
                  location.clearLocation();
                  location.requestLocation(true, true);
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:border-white/25 hover:text-white"
              >
                <LocateFixed className="h-3 w-3 shrink-0 text-[#4ade80]" />
                <span>Use Live GPS</span>
              </button>
            )}
          </div>
        </div>

        {locationSummary.freeRoads.length > 0 && (
          <div className="mt-3 rounded-xl border border-[#22c55e]/25 bg-[#16a34a]/10 p-2.5">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="truncate whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-[#4ade80]">
                Free Roads You Can Use
              </span>
              <span className="shrink-0 whitespace-nowrap text-[10px] text-[#86efac]">
                Tap to view
              </span>
            </div>
            <div className="space-y-1.5">
              {locationSummary.freeRoads.map((opt) => (
                <button
                  key={opt.corridor.id}
                  type="button"
                  onClick={() => handleFocusCorridor(opt.corridor.id)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg bg-[#090b0e]/75 px-2.5 py-1.5 text-left transition hover:bg-[#171c25]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-[#22c55e]" />
                      <span className="truncate">{opt.corridor.name}</span>
                      <span className="shrink-0 text-[10px] font-normal text-[#9ca3af]">
                        • {formatDistance(opt.distanceKm)}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-[#9ca3af]">
                      {opt.hint}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full border border-[#22c55e]/30 bg-[#16a34a]/20 px-2 py-0.5 text-[10px] font-semibold text-[#4ade80]">
                    Free
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderAlertsList = (limit?: number) => {
    const items = limit ? alertCorridors.slice(0, limit) : alertCorridors;

    if (items.length === 0) {
      return (
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#11151c] p-4 text-xs text-[#9ca3af]">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-[#22c55e]" />
          <span>All monitored Kampala corridors are currently clear.</span>
        </div>
      );
    }

    return (
      <div className="space-y-2">
        {items.map((c) => {
          const meta = STATUS_META[c.status];
          const title =
            c.status === 'jammed'
              ? 'Heavy Traffic'
              : c.cause || 'Slow Flow';
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => handleFocusCorridor(c.id)}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#11151c] p-3 text-left transition hover:border-white/20 hover:bg-[#171c25]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${meta.iconBgClass}`}
                >
                  <AlertTriangle className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-xs font-semibold text-white">
                      {title}
                    </p>
                    {c.cause && c.status === 'jammed' && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.2 text-[10px] font-semibold ${CAUSE_META[c.cause].pillClass}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${CAUSE_META[c.cause].dotClass}`}
                        />
                        {c.cause}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-[11px] text-[#9ca3af]">
                    {c.name} ({c.segment})
                  </p>
                  {c.causeReason && (
                    <p className="truncate text-[10px] text-slate-300/80">
                      {c.causeReason}
                    </p>
                  )}
                </div>
              </div>
              <span className="shrink-0 text-[11px] text-[#6b7280]">
                {formatRelativeTime(c.updatedAt, nowMs)}
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  const renderSettingsPanel = () => (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <div className="rounded-2xl border border-white/10 bg-[#11151c] p-4">
        <h2 className="text-sm font-semibold text-white">
          Location-Based Traffic
        </h2>
        <p className="mt-1 text-xs text-[#9ca3af]">
          JamFree uses your GPS coordinates to detect your nearest Kampala road
          and warn you about jams or bypasses nearby.
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => location.requestLocation(true)}
            className="min-h-[40px] rounded-xl bg-[#22c55e] px-4 py-2 text-xs font-semibold text-[#090b0e] transition hover:bg-[#16a34a]"
          >
            {location.state === 'locating'
              ? 'Locating…'
              : location.coords && !location.coords.isSimulated
                ? 'Refresh GPS Location'
                : 'Enable Live GPS'}
          </button>

          {location.coords && (
            <button
              type="button"
              onClick={location.clearLocation}
              className="min-h-[40px] rounded-xl border border-white/10 bg-[#171c25] px-4 py-2 text-xs font-medium text-[#d1d5db] hover:bg-[#1f2530]"
            >
              Turn Off Location
            </button>
          )}
        </div>

        {location.errorMessage && (
          <p className="mt-2.5 text-xs text-[#fbbf24]">
            {location.errorMessage}
          </p>
        )}

        <div className="mt-4 border-t border-white/10 pt-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9ca3af]">
            Test with a Kampala Location
          </p>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {KAMPALA_DEMO_SPOTS.map((spot) => {
              const active = location.coords?.label === spot.label;
              return (
                <button
                  key={spot.label}
                  type="button"
                  onClick={() => {
                    location.setDemoLocation(spot);
                    setActiveTab('map');
                  }}
                  className={`flex min-h-[40px] items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                    active
                      ? 'border-[#22c55e]/60 bg-[#16a34a]/15 text-[#4ade80]'
                      : 'border-white/10 bg-[#171c25] text-[#d1d5db] hover:border-white/20'
                  }`}
                >
                  <span className="truncate">{spot.label}</span>
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-[#11151c] p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Driver Mode & Voice
            </h2>
            <p className="mt-0.5 text-[11px] text-[#9ca3af]">
              Choose how Driver Mode speaks when announcing nearby traffic
            </p>
          </div>
          {driverAudio.supported && (
            <button
              type="button"
              onClick={driverAudio.speakBriefing}
              className="min-h-[34px] shrink-0 rounded-xl bg-[#22c55e] px-3 py-1.5 text-xs font-semibold text-[#090b0e] transition hover:bg-[#16a34a]"
            >
              Test Voice
            </button>
          )}
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-white">
              Auto-announce traffic near my location
            </p>
            <p className="text-[11px] text-[#9ca3af]">
              Reads out your road status when Driver Mode is active
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAutoSpeakLocation((v) => !v)}
            className={`min-h-[34px] rounded-full px-3.5 text-xs font-semibold transition ${
              autoSpeakLocation
                ? 'bg-[#22c55e] text-[#090b0e]'
                : 'border border-white/10 bg-[#171c25] text-[#9ca3af]'
            }`}
          >
            {autoSpeakLocation ? 'On' : 'Off'}
          </button>
        </div>

        {/* Speaking Speed */}
        <div className="mt-4 border-t border-white/10 pt-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9ca3af]">
            Speaking Speed
          </p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {(
              [
                { id: 'slow', label: 'Clear & Slow' },
                { id: 'normal', label: 'Normal' },
                { id: 'fast', label: 'Fast' },
              ] as { id: VoiceSpeed; label: string }[]
            ).map((opt) => {
              const active = driverAudio.speed === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => driverAudio.changeSpeed(opt.id)}
                  className={`min-h-[38px] rounded-xl border px-3 text-xs font-semibold transition ${
                    active
                      ? 'border-[#22c55e]/60 bg-[#16a34a]/20 text-[#4ade80]'
                      : 'border-white/10 bg-[#171c25] text-[#d1d5db] hover:border-white/20'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Clickable Voices List */}
        <div className="mt-4 border-t border-white/10 pt-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9ca3af]">
            Driver Mode Voice ({driverAudio.voices.length})
          </p>
          {driverAudio.voices.length === 0 ? (
            <p className="mt-2 text-xs text-[#6b7280]">
              Using your device default speech voice.
            </p>
          ) : (
            <div className="jamfree-scroll mt-2 grid max-h-56 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {driverAudio.voices.map((voice) => {
                const active = driverAudio.selectedVoiceURI === voice.voiceURI;
                return (
                  <button
                    key={voice.voiceURI}
                    type="button"
                    onClick={() => driverAudio.selectVoice(voice.voiceURI)}
                    className={`flex min-h-[42px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                      active
                        ? 'border-[#22c55e]/60 bg-[#16a34a]/15 text-white'
                        : 'border-white/10 bg-[#171c25] text-[#d1d5db] hover:border-white/20'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold">
                        {voice.name}
                      </p>
                      <p className="truncate text-[10px] text-[#9ca3af]">
                        {voice.lang}
                      </p>
                    </div>
                    <Volume2
                      className={`h-3.5 w-3.5 shrink-0 ${
                        active ? 'text-[#4ade80]' : 'text-[#6b7280]'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-[#11151c] p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Background Update &amp; Jam Alerts
            </h2>
            <p className="mt-1 text-xs text-[#9ca3af]">
              Get notified even when JamFree is closed whenever new Kampala routes or app updates are deployed.
            </p>
          </div>
          <Bell
            className={`mt-0.5 h-5 w-5 shrink-0 ${
              pushStatus === 'enabled' ? 'text-[#4ade80]' : 'text-[#38bdf8]'
            }`}
          />
        </div>

        <div className="mt-3 space-y-2.5">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#171c25] px-3 py-2.5">
            <div>
              <p className="text-xs font-medium text-white">Update Alerts</p>
              <p className="text-[11px] text-[#9ca3af]">
                Notify when a new version of JamFree is deployed
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleToggleAlertPreference('update')}
              disabled={pushStatus === 'subscribing'}
              className={`min-h-[34px] rounded-full px-3.5 text-xs font-semibold transition ${
                updateAlertsEnabled
                  ? 'bg-[#22c55e] text-[#090b0e]'
                  : 'border border-white/10 bg-[#0d1117] text-[#9ca3af]'
              }`}
            >
              {updateAlertsEnabled ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#171c25] px-3 py-2.5">
            <div>
              <div className="flex items-center gap-1.5">
                <p className="text-xs font-medium text-white">
                  Rush-Hour Jam Alerts
                </p>
                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                  <Crown className="h-2.5 w-2.5" />
                  Pro
                </span>
              </div>
              <p className="text-[11px] text-[#9ca3af]">
                Notify about major Kampala road jams &amp; bypasses
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleToggleAlertPreference('jam')}
              disabled={pushStatus === 'subscribing'}
              className={`min-h-[34px] rounded-full px-3.5 text-xs font-semibold transition ${
                jamAlertsEnabled && proStatus.isPro
                  ? 'bg-[#22c55e] text-[#090b0e]'
                  : 'border border-white/10 bg-[#0d1117] text-[#9ca3af]'
              }`}
            >
              {jamAlertsEnabled && proStatus.isPro
                ? 'On'
                : proStatus.isPro
                  ? 'Off'
                  : 'Unlock'}
            </button>
          </div>
        </div>

        {pushMessage && (
          <p
            className={`mt-2.5 text-xs ${
              pushStatus === 'enabled' ? 'text-[#4ade80]' : 'text-amber-300'
            }`}
          >
            {pushMessage}
          </p>
        )}
      </div>

      {/* JamFree Pro Account Card */}
      <div className="rounded-2xl border border-amber-400/25 bg-[#11151c] p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300">
              <Crown className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                {proStatus.isPro ? 'JamFree Pro Active' : 'JamFree Pro'}
              </h2>
              {proStatus.isPro && proStatus.expiresAt ? (
                <div className="mt-0.5 space-y-0.5 text-xs text-[#9ca3af]">
                  <p className="font-medium text-white">{proStatus.phone}</p>
                  {isOwnerProPhone(proStatus.phone) ||
                  proStatus.planType === OWNER_PRO_PLAN ||
                  proStatus.plan === OWNER_PRO_PLAN ? (
                    <p className="text-amber-300">
                      {OWNER_PRO_PLAN} • Never expires
                    </p>
                  ) : (
                    <p>
                      Expires {new Date(proStatus.expiresAt).toLocaleDateString()}
                      {nowMs !== null
                        ? ` • ${Math.max(
                            1,
                            Math.ceil(
                              (new Date(proStatus.expiresAt).getTime() - nowMs) /
                                (1000 * 60 * 60 * 24)
                            )
                          )} days left`
                        : ''}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[#9ca3af]">
                  Ad-free maps, live jam causes &amp; smart detours
                </p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => openProModal(proStatus.isPro ? 'access' : 'upgrade')}
              className="rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-[#090b0e] transition hover:bg-amber-300"
            >
              {proStatus.isPro ? 'Extend' : 'Go Pro'}
            </button>
            {proStatus.isPro && (
              <button
                type="button"
                onClick={() => void handleSignOutPro()}
                aria-label="Sign out of JamFree Pro"
                className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-[#d1d5db] transition hover:bg-white/10 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </div>

        {proStatus.isPro && savedRecoveryCode && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#090b0e]/80 px-3 py-2">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#9ca3af]">
                Backup Recovery Code
              </p>
              <code className="font-mono text-xs font-bold text-amber-300">
                {savedRecoveryCode}
              </code>
            </div>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(savedRecoveryCode);
                setCopiedRecovery(true);
                window.setTimeout(() => setCopiedRecovery(false), 1800);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/10"
            >
              <Copy className="h-3 w-3" />
              <span>{copiedRecovery ? 'Copied!' : 'Copy'}</span>
            </button>
          </div>
        )}
      </div>

      {/* App Version Badge & Manual Update Check */}
      <div className="rounded-2xl border border-white/10 bg-[#11151c] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <p className="text-xs font-semibold text-white">App Version</p>
            <p className="text-[11px] text-[#9ca3af]">
              Installed build on this device
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#22c55e]/40 bg-[#16a34a]/15 px-3 py-1 text-xs font-semibold text-[#4ade80]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#22c55e]" />
              JamFree v{installedVersion}
            </span>
            <button
              type="button"
              onClick={() => void checkForUpdates()}
              disabled={checkingUpdate || updating}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#38bdf8]/50 bg-[#38bdf8]/15 px-3 py-1.5 text-xs font-semibold text-[#7dd3fc] transition hover:bg-[#38bdf8]/25 active:scale-95 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 shrink-0 ${checkingUpdate ? 'animate-spin' : ''}`}
              />
              <span>{checkingUpdate ? 'Checking…' : 'Check for Updates'}</span>
            </button>
          </div>
        </div>
        {updateCheckMessage && !updateAvailable && (
          <p className="mt-2 text-[11px] text-[#9ca3af]">{updateCheckMessage}</p>
        )}
      </div>
    </div>
  );

  const renderFilterAndList = (compact = false) => (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b7280]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search road, junction, or cause…"
            className="min-h-[40px] w-full touch-manipulation rounded-xl border border-white/10 bg-[#11151c] pl-9 pr-3 text-base text-white placeholder:text-sm placeholder:text-[#6b7280] focus:border-[#22c55e]/60 focus:outline-none"
          />
        </div>
      </div>

      <LiquidGlassSegmentedBar
        ariaLabel="Filter roads by direction"
        fullWidth
        size="sm"
        value={directionFilter}
        onChange={setDirectionFilter}
        items={[
          { id: 'all', label: 'All Roads' },
          { id: 'inbound', label: compact ? 'Inbound' : 'Inbound to CBD' },
          { id: 'outbound', label: 'Outbound' },
        ]}
      />

      {!proStatus.isPro && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/25 bg-amber-500/10 p-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
              <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              <span>Standard Map View</span>
            </div>
            <p className="mt-0.5 text-[11px] text-amber-100/85">
              Upgrade to JamFree Pro for Real-Time Traffic &amp; Exact Delay Times
            </p>
          </div>
          <button
            type="button"
            onClick={() => openProModal('upgrade')}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-[#090b0e] transition hover:bg-amber-300"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>Go Pro</span>
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-16 animate-pulse rounded-2xl border border-white/10 bg-[#11151c]"
            />
          ))}
        </div>
      ) : filteredCorridors.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#11151c] p-5 text-center text-xs text-[#9ca3af]">
          No corridors match your filter.
        </div>
      ) : (
        <div className="space-y-2">
          {filteredCorridors.map((corridor, idx) => {
            const distKm = distanceMap.get(corridor.id);
            return (
              <CorridorCard
                key={corridor.id}
                corridor={corridor}
                corridorMap={corridorMap}
                index={idx}
                isSelected={corridor.id === selectedId}
                distanceLabel={
                  distKm !== undefined && distKm < 30
                    ? formatDistance(distKm)
                    : null
                }
                isPro={proStatus.isPro}
                nowMs={nowMs}
                onOpenProModal={() => openProModal('upgrade')}
                onSelect={(c) => setSelectedId(c.id)}
                onFocusBypass={handleFocusCorridor}
              />
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="relative flex h-full min-h-[100dvh] w-full flex-col overflow-hidden bg-[#0A0F1C] text-[#f3f4f6]">
      <SplashScreen dataReady={!loading} />

      {/* Top Navigation Bar */}
      <header className="liquid-glass-header pt-safe relative z-30 flex shrink-0 flex-nowrap items-center justify-between gap-1.5 px-2.5 pb-2.5 opacity-100 sm:gap-2 sm:px-3 md:px-5">
        <div className="relative z-30 flex min-w-0 shrink items-center gap-2 opacity-100 sm:gap-2.5">
          <div className="relative z-30 h-8 w-8 shrink-0 overflow-hidden rounded-xl border border-white/20 bg-[#fa0001] opacity-100 shadow-sm sm:h-9 sm:w-9">
            <Image
              src="/logo.png?v=2"
              alt="JamFree"
              fill
              unoptimized
              sizes="36px"
              className="object-cover opacity-100"
            />
          </div>
          <div className="relative z-30 min-w-0 opacity-100">
            <h1 className="truncate text-sm font-bold leading-tight tracking-tight text-white opacity-100 sm:text-base">
              Jam<span className="text-[#22c55e]">Free</span>
            </h1>
            <p className="whitespace-nowrap text-[11px] leading-tight text-slate-200 opacity-100">
              Kampala Live Traffic
            </p>
          </div>
        </div>

        {/* Desktop Center Liquid Glass Segmented Navigation */}
        <div className="relative z-30 hidden opacity-100 lg:block">
          <LiquidGlassSegmentedBar
            ariaLabel="Primary navigation"
            value={activeTab}
            onChange={setActiveTab}
            items={[
              { id: 'map', label: 'Live Map', icon: MapIcon },
              { id: 'roads', label: 'Roads', icon: Route },
              {
                id: 'alerts',
                label: 'Alerts',
                icon: Bell,
                badge: alertCorridors.length,
              },
              { id: 'settings', label: 'Settings', icon: SettingsIcon },
            ]}
          />
        </div>

        {/* Right Controls: Live clock, Driver Mode, Refresh */}
        <div className="relative z-30 flex shrink-0 flex-nowrap items-center gap-1 opacity-100 sm:gap-2">
          <div className="hidden items-center gap-1.5 px-2 text-xs text-slate-300 opacity-100 xl:flex">
            <span className="h-2 w-2 rounded-full bg-[#22c55e]" />
            <span className="font-medium text-white">Live</span>
            {clockLabel && <span>{clockLabel}</span>}
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={() => openProModal(proStatus.isPro ? 'access' : 'upgrade')}
            aria-label={
              proStatus.isPro ? 'JamFree Pro active' : 'Upgrade to JamFree Pro'
            }
            {...glassHandlers}
            className={`relative z-30 flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1.5 text-xs font-bold opacity-100 shadow-sm transition sm:min-h-[38px] sm:px-3 ${
              proStatus.isPro
                ? 'border-amber-400/70 bg-amber-500/25 text-amber-200'
                : 'border-amber-400/60 bg-amber-400/20 text-amber-200 hover:bg-amber-400/30'
            }`}
          >
            <Crown className="relative z-20 h-3.5 w-3.5 shrink-0 opacity-100" />
            <span className="relative z-20 whitespace-nowrap opacity-100">
              {proStatus.isPro ? 'Pro' : 'Go Pro'}
            </span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={handleToggleDriverMode}
            disabled={!driverAudio.supported}
            aria-pressed={driverAudio.enabled}
            {...glassHandlers}
            className={`relative z-30 flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1.5 text-xs font-semibold opacity-100 shadow-sm transition sm:min-h-[38px] sm:px-3.5 ${
              driverAudio.enabled
                ? 'border-[#22c55e]/80 bg-[#22c55e] text-[#090b0e]'
                : 'border-white/25 bg-[#171c25] text-white hover:border-white/40'
            }`}
          >
            {driverAudio.enabled ? (
              <Volume2 className="relative z-20 h-4 w-4 shrink-0 opacity-100" />
            ) : (
              <VolumeX className="relative z-20 h-4 w-4 shrink-0 opacity-100" />
            )}
            <span className="relative z-20 hidden opacity-100 sm:inline">
              Driver Mode
            </span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.93 }}
            onClick={() => fetchCorridors(true)}
            aria-label="Refresh traffic status"
            {...glassHandlers}
            className="relative z-30 flex min-h-[34px] min-w-[34px] shrink-0 items-center justify-center rounded-full border border-white/25 bg-[#171c25] text-white opacity-100 shadow-sm transition hover:border-white/40 sm:min-h-[38px] sm:min-w-[38px]"
          >
            <RefreshCw
              className={`relative z-20 h-4 w-4 opacity-100 ${refreshing ? 'animate-spin text-[#22c55e]' : ''}`}
            />
          </motion.button>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {updating && (
          <div
            className="pointer-events-none fixed left-1/2 z-[950] w-[calc(100%-32px)] max-w-sm -translate-x-1/2"
            style={{ top: 'calc(env(safe-area-inset-top, 0px) + 68px)' }}
          >
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="pointer-events-auto rounded-2xl p-3.5"
              style={{
                background: 'rgba(18, 22, 30, 0.88)',
                backdropFilter: 'blur(22px) saturate(180%)',
                WebkitBackdropFilter: 'blur(22px) saturate(180%)',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                boxShadow: '0 12px 32px rgba(0, 0, 0, 0.5)',
              }}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-white">
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-[#38bdf8] shadow-[0_0_10px_rgba(56,189,248,0.9)]" />
                  <span>Updating JamFree to v{latestVersion}...</span>
                </span>
                <span className="font-mono text-[#38bdf8]">{updateProgress}%</span>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] to-[#22c55e] transition-all duration-300 ease-out"
                  style={{ width: `${updateProgress}%` }}
                />
              </div>
            </motion.div>
          </div>
        )}
        {updateAvailable && !updating && !proModalOpen && (
          <div
            className="pointer-events-none fixed left-1/2 z-[950] w-[calc(100%-32px)] max-w-sm -translate-x-1/2"
            style={{ top: 'calc(env(safe-area-inset-top, 0px) + 68px)' }}
          >
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="pointer-events-auto flex items-center justify-between gap-2.5 rounded-full px-3.5 py-2.5"
              style={{
                background: 'rgba(18, 22, 30, 0.88)',
                backdropFilter: 'blur(22px) saturate(180%)',
                WebkitBackdropFilter: 'blur(22px) saturate(180%)',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                boxShadow: '0 12px 32px rgba(0, 0, 0, 0.5)',
              }}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-[#38bdf8] shadow-[0_0_10px_rgba(56,189,248,0.9)]" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">
                    New JamFree Update Ready
                  </p>
                  <p className="truncate text-[10px] text-[#7dd3fc]">
                    JamFree v{latestVersion}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void applyUpdate()}
                  className="shrink-0 rounded-xl bg-amber-400 px-4 py-1.5 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-amber-300"
                >
                  Update Now
                </button>
                <button
                  type="button"
                  onClick={dismissUpdate}
                  aria-label="Dismiss update banner"
                  className="rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
                >
                  Later
                </button>
              </div>
            </motion.div>
          </div>
        )}
        {showInAppBrowserBanner && (
          <div className="z-20 flex shrink-0 justify-center px-3 pt-2 md:px-5">
            <div className="liquid-glass-pill flex max-w-full items-center gap-2 bg-[#0d121d]/90 px-3 py-1.5 text-[11px] text-slate-200 shadow-lg">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
              <p className="leading-snug">
                Opened in Instagram/TikTok • Tap{' '}
                <span className="font-semibold text-white">⋮</span> -&gt;{' '}
                <span className="font-semibold text-white">
                  &apos;Open in Chrome&apos;
                </span>{' '}
                to install app &amp; use live GPS
              </p>
              <button
                type="button"
                onClick={dismissInAppBrowserBanner}
                aria-label="Dismiss in-app browser tip"
                className="shrink-0 rounded-full p-0.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
        {showIosInstallBanner && (
          <div className="z-20 flex shrink-0 items-center justify-between gap-2.5 border-b border-[#38bdf8]/30 bg-[#0ea5e9]/15 px-3 py-2 text-xs text-[#e0f2fe] md:px-5">
            <div className="flex min-w-0 items-center gap-2">
              <Share className="h-4 w-4 shrink-0 text-[#38bdf8]" />
              <p className="leading-snug">
                To install JamFree on your iPhone: tap the{' '}
                <span className="font-semibold text-white">Share</span> icon (box with arrow) in Safari, then tap{' '}
                <span className="font-semibold text-white">&apos;Add to Home Screen&apos;</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={dismissIosInstallBanner}
              aria-label="Dismiss install guide"
              className="shrink-0 rounded-lg p-1 text-[#bae6fd] transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {activeTab === 'map' && (
          <>
            {/* PHONE / TABLET VIEW (< 1024px): Map-First top + Scrollable Overview & Roads below */}
            <div className="flex min-h-0 flex-1 flex-col lg:hidden">
              <div className="relative h-[38dvh] min-h-[220px] w-full shrink-0 border-b border-white/10">
                {isDesktop === false ? (
                  <MapErrorBoundary>
                    <KampalaMap
                      corridors={corridors}
                      selectedCorridorId={selectedId}
                      userLocation={location.coords}
                      locating={location.state === 'locating'}
                      locationError={location.errorMessage}
                      destination={destination}
                      routeOrigin={
                        routeAnalysis?.origin ??
                        location.coords ?? { lat: 0.3136, lng: 32.5811 }
                      }
                      routeCoordinates={liveRouteCoordinates}
                      alternativeRoutes={
                        proStatus.isPro ? alternativeRouteCoordinates : null
                      }
                      followUser={driverAudio.enabled}
                      isPro={proStatus.isPro}
                      onOpenProModal={() => openProModal('upgrade')}
                      onSelectCorridor={(c) => setSelectedId(c.id)}
                      onRequestLocation={() => location.requestLocation(true, true)}
                      pickingLocation={pickingLocation}
                      onPickLocation={(lat, lng) => {
                        location.setManualLocation(lat, lng, 'My Pinned Spot');
                        setPickingLocation(false);
                      }}
                      onCancelPickLocation={() => setPickingLocation(false)}
                      layoutKey={`mobile-${activeTab}`}
                      compactControls
                    />
                  </MapErrorBoundary>
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-[#141921] text-sm text-[#9ca3af]">
                    Loading Kampala map…
                  </div>
                )}
                {(driverAudio.enabled || arrivedBanner) && (
                  <DriverModeHud
                    isPro={proStatus.isPro}
                    driverModeEnabled={driverAudio.enabled}
                    coords={location.coords}
                    locationSummary={locationSummary}
                    routeAnalysis={routeAnalysis}
                    arrivedBanner={arrivedBanner}
                    onDismissArrival={() => setArrivedBanner(null)}
                    onSpeakBriefing={driverAudio.speakBriefing}
                    onOpenProModal={() => openProModal('upgrade')}
                    onFocusCorridor={handleFocusCorridor}
                  />
                )}
                {destination && (
                  <div className="absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2.5 whitespace-nowrap rounded-full border border-white/15 bg-[#0B101B]/90 px-3.5 py-2 shadow-xl backdrop-blur-xl">
                    <span className="max-w-[160px] truncate text-xs font-semibold text-white sm:max-w-[220px]">
                      To {destination.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDestination(null);
                        setArrivedBanner(null);
                      }}
                      className="rounded-full border border-rose-500/40 bg-rose-500/25 px-2.5 py-1 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/35"
                    >
                      End Route ✕
                    </button>
                  </div>
                )}
              </div>

              <div className="jamfree-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pt-3 pb-24 transition-all duration-200">
                <DestinationPlanner
                  destination={destination}
                  analysis={routeAnalysis}
                  driverModeEnabled={driverAudio.enabled}
                  driverAudioSupported={driverAudio.supported}
                  onSelectDestination={(place) => setDestination(place)}
                  onClearDestination={() => setDestination(null)}
                  onFocusCorridor={handleFocusCorridor}
                  onStartDriverMode={handleStartDriverMode}
                  onSpeakRouteUpdate={driverAudio.speakBriefing}
                  onSearchFocus={() => {
                    if (!location.coords && location.state !== 'locating') {
                      location.requestLocation(true, true);
                    }
                  }}
                  locationDenied={location.state === 'denied'}
                  manualStartSpots={KAMPALA_DEMO_SPOTS}
                  onManualRoadSelect={(spot) => location.setDemoLocation(spot)}
                  routeOfflineError={routeOfflineError}
                  compact
                  isPro={proStatus.isPro}
                  onOpenProModal={() => openProModal('upgrade')}
                />
                {renderLocationTrafficCard(true)}
                <RoadsOverview corridors={corridors} compact />
                {renderFilterAndList(true)}
              </div>
            </div>

            {/* DESKTOP VIEW (>= 1024px): Prominent Live Map + 3-Column Dashboard below */}
            <div className="hidden min-h-0 flex-1 flex-col lg:flex">
              <div className="relative h-[44dvh] min-h-[280px] w-full shrink-0 border-b border-white/10">
                {isDesktop === true ? (
                  <MapErrorBoundary>
                    <KampalaMap
                      corridors={corridors}
                      selectedCorridorId={selectedId}
                      userLocation={location.coords}
                      locating={location.state === 'locating'}
                      locationError={location.errorMessage}
                      destination={destination}
                      routeOrigin={
                        routeAnalysis?.origin ??
                        location.coords ?? { lat: 0.3136, lng: 32.5811 }
                      }
                      routeCoordinates={liveRouteCoordinates}
                      alternativeRoutes={
                        proStatus.isPro ? alternativeRouteCoordinates : null
                      }
                      followUser={driverAudio.enabled}
                      isPro={proStatus.isPro}
                      onOpenProModal={() => openProModal('upgrade')}
                      onSelectCorridor={(c) => setSelectedId(c.id)}
                      onRequestLocation={() => location.requestLocation(true, true)}
                      pickingLocation={pickingLocation}
                      onPickLocation={(lat, lng) => {
                        location.setManualLocation(lat, lng, 'My Pinned Spot');
                        setPickingLocation(false);
                      }}
                      onCancelPickLocation={() => setPickingLocation(false)}
                      layoutKey={`desktop-${activeTab}`}
                    />
                  </MapErrorBoundary>
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-[#141921] text-sm text-[#9ca3af]">
                    Loading Kampala map…
                  </div>
                )}
                {(driverAudio.enabled || arrivedBanner) && (
                  <DriverModeHud
                    isPro={proStatus.isPro}
                    driverModeEnabled={driverAudio.enabled}
                    coords={location.coords}
                    locationSummary={locationSummary}
                    routeAnalysis={routeAnalysis}
                    arrivedBanner={arrivedBanner}
                    onDismissArrival={() => setArrivedBanner(null)}
                    onSpeakBriefing={driverAudio.speakBriefing}
                    onOpenProModal={() => openProModal('upgrade')}
                    onFocusCorridor={handleFocusCorridor}
                  />
                )}
                {destination && (
                  <div className="absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2.5 whitespace-nowrap rounded-full border border-white/15 bg-[#0B101B]/90 px-3.5 py-2 shadow-xl backdrop-blur-xl">
                    <span className="max-w-[160px] truncate text-xs font-semibold text-white sm:max-w-[220px]">
                      To {destination.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDestination(null);
                        setArrivedBanner(null);
                      }}
                      className="rounded-full border border-rose-500/40 bg-rose-500/25 px-2.5 py-1 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/35"
                    >
                      End Route ✕
                    </button>
                  </div>
                )}
              </div>

              <div className="grid min-h-0 flex-1 grid-cols-12 gap-4 p-4 transition-all duration-200">
                  {/* Left Column: Destination Planner + Location Traffic + Roads Overview */}
                  <div className="jamfree-scroll col-span-3 flex min-h-0 flex-col gap-3 overflow-y-auto pr-1">
                    <DestinationPlanner
                      destination={destination}
                      analysis={routeAnalysis}
                      driverModeEnabled={driverAudio.enabled}
                      driverAudioSupported={driverAudio.supported}
                      onSelectDestination={(place) => setDestination(place)}
                      onClearDestination={() => setDestination(null)}
                      onFocusCorridor={handleFocusCorridor}
                      onStartDriverMode={handleStartDriverMode}
                      onSpeakRouteUpdate={driverAudio.speakBriefing}
                      onSearchFocus={() => {
                        if (!location.coords && location.state !== 'locating') {
                          location.requestLocation(true, true);
                        }
                      }}
                      locationDenied={location.state === 'denied'}
                      manualStartSpots={KAMPALA_DEMO_SPOTS}
                      onManualRoadSelect={(spot) => location.setDemoLocation(spot)}
                      routeOfflineError={routeOfflineError}
                      isPro={proStatus.isPro}
                      onOpenProModal={() => openProModal('upgrade')}
                    />
                    {renderLocationTrafficCard(false)}
                    <RoadsOverview corridors={corridors} />
                  </div>

                  {/* Middle Column: Filter Tabs + Road List */}
                  <div className="jamfree-scroll col-span-5 min-h-0 overflow-y-auto pr-1">
                    {renderFilterAndList(false)}
                  </div>

                  {/* Right Column: Alerts */}
                  <div className="jamfree-scroll col-span-4 flex min-h-0 flex-col gap-2.5 overflow-y-auto pr-1">
                    <div className="flex items-center justify-between px-1">
                      <div className="flex items-center gap-2">
                        <Bell className="h-4 w-4 text-[#fbbf24]" />
                        <h2 className="text-sm font-semibold text-white">
                          Alerts
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('alerts')}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#9ca3af] hover:text-white"
                      >
                        <span>See all</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {renderAlertsList(4)}
                  </div>
                </div>
            </div>
          </>
        )}

        {activeTab === 'roads' && (
          <div className="jamfree-scroll min-h-0 flex-1 overflow-y-auto p-4 pb-24">
            <div className="mx-auto max-w-3xl space-y-3">
              {renderLocationTrafficCard(false)}
              {renderFilterAndList(false)}
            </div>
          </div>
        )}

        {activeTab === 'alerts' && (
          <div className="jamfree-scroll min-h-0 flex-1 overflow-y-auto p-4 pb-24">
            <div className="mx-auto max-w-2xl space-y-4">
              {/* Saved Rush-Hour Routes (Pro) */}
              <SavedRushHourRoutesCard
                isPro={proStatus.isPro}
                onOpenProModal={() => openProModal('upgrade')}
                corridors={corridors}
                userLocation={location.coords}
                nearestLocationName={locationSummary?.nearest.corridor.name ?? null}
                onRequestLocation={() => location.requestLocation(true, true)}
                savedRoutes={savedRoutes}
                savingRoute={savingRoute}
                onSaveRoute={handleSaveRushHourRoute}
                onDeleteRoute={handleDeleteRushHourRoute}
                onFocusCorridor={handleFocusCorridor}
              />

              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-white">
                  Active Traffic Alerts ({alertCorridors.length})
                </h2>
              </div>
              {renderAlertsList()}
            </div>
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="jamfree-scroll min-h-0 flex-1 overflow-y-auto p-4 pb-24">
            {renderSettingsPanel()}
          </div>
        )}
          </div>
        </div>
      </main>

      {/* Desktop Bottom Ad Banner (Free users only; hidden when isPro === true) */}
      <AdBanner
        isPro={proStatus.isPro}
        onOpenProModal={() => openProModal('upgrade')}
        className="mx-3 mb-2 hidden lg:flex"
      />

      {/* Mobile Bottom Dock (< 1024px): Pro Banner + Search Pill + Liquid Glass Nav stacked cleanly */}
      <div className="z-50 flex shrink-0 flex-col gap-2 border-t border-white/15 bg-[#0B101B]/95 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl lg:hidden">
        <AdBanner
          isPro={proStatus.isPro}
          onOpenProModal={() => openProModal('upgrade')}
        />
        {(activeTab === 'map' || activeTab === 'roads') && (
          <FloatingSearchPill
            destination={destination}
            isPro={proStatus.isPro}
            onOpenProModal={() => openProModal('upgrade')}
            onSelectDestination={(place) => {
              setDestination(place);
              setActiveTab('map');
            }}
            onClearDestination={() => setDestination(null)}
            onSearchFocus={() => {
              if (!location.coords && location.state !== 'locating') {
                location.requestLocation(true, true);
              }
            }}
            onVoiceAction={() => {
              if (driverAudio.enabled) {
                driverAudio.speakBriefing();
              } else {
                handleStartDriverMode();
              }
            }}
          />
        )}
        <LiquidGlassSegmentedBar
          ariaLabel="Mobile navigation"
          fullWidth
          stacked
          value={activeTab === 'roads' ? 'map' : activeTab}
          onChange={setActiveTab}
          items={[
            { id: 'map', label: 'Map', icon: MapIcon },
            {
              id: 'alerts',
              label: 'Alerts',
              icon: Bell,
              badge: alertCorridors.length,
            },
            { id: 'settings', label: 'Settings', icon: SettingsIcon },
          ]}
        />
      </div>

      {proModalOpen && (
        <ProUpgradeModal
          key={`${proModalInitialView}-${proStatus.phone ?? 'anon'}`}
          open={proModalOpen}
          initialView={proModalInitialView}
          proStatus={proStatus}
          onClose={() => setProModalOpen(false)}
          onStatusUpdated={(next) => {
            setProStatus(next);
            try {
              window.localStorage.setItem(
                PRO_STATUS_CACHE_KEY,
                JSON.stringify({
                  isPro: next.isPro,
                  expiresAt: next.expiresAt,
                  phone: next.phone,
                  planType: next.planType,
                  ...(next.plan ? { plan: next.plan } : {}),
                })
              );
            } catch {
              // ignore
            }
            void fetchCorridors(false);
          }}
        />
      )}
    </div>
  );
}
