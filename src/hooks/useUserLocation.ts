'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { UserCoordinates } from '@/lib/location-traffic';

export type LocationPermissionState =
  | 'idle'
  | 'locating'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'error';

const PINNED_LOCATION_KEY = 'jamfree_pinned_location_v1';

export const KAMPALA_DEMO_SPOTS: { label: string; lat: number; lng: number }[] = [
  { label: 'Clock Tower (Entebbe Rd)', lat: 0.3088, lng: 32.5784 },
  { label: 'Nakawa (Jinja Rd)', lat: 0.3264, lng: 32.6175 },
  { label: 'Busega (Northern Bypass)', lat: 0.3025, lng: 32.5236 },
  { label: 'Wandegeya (Bombo Rd)', lat: 0.3316, lng: 32.5702 },
];

export function useUserLocation() {
  const [coords, setCoords] = useState<UserCoordinates | null>(null);
  const [state, setState] = useState<LocationPermissionState>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [liveTracking, setLiveTracking] = useState(false);
  const watchIdRef = useRef<number | null>(null);
  const bestFixRef = useRef<{ accuracy: number; timestamp: number } | null>(null);
  const coordsRef = useRef<UserCoordinates | null>(null);

  useEffect(() => {
    coordsRef.current = coords;
  }, [coords]);

  const stopWatch = useCallback(() => {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== 'undefined' &&
      'geolocation' in navigator
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const handleSuccess = useCallback((pos: GeolocationPosition) => {
    const incomingAccuracy = Number.isFinite(pos.coords.accuracy)
      ? pos.coords.accuracy
      : 9999;
    const now = Date.now();
    const prev = bestFixRef.current;

    // Ignore coarse IP/cell-tower fallbacks if we already have a recent accurate GPS/Wi-Fi fix
    if (
      prev &&
      now - prev.timestamp < 60_000 &&
      prev.accuracy <= 150 &&
      incomingAccuracy > Math.max(500, prev.accuracy * 3)
    ) {
      setState('active');
      setErrorMessage(null);
      return;
    }

    bestFixRef.current = { accuracy: incomingAccuracy, timestamp: now };
    setCoords({
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
      heading:
        typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
          ? pos.coords.heading
          : null,
      speed:
        typeof pos.coords.speed === 'number' &&
        Number.isFinite(pos.coords.speed) &&
        pos.coords.speed >= 0
          ? pos.coords.speed
          : null,
      isSimulated: false,
    });
    setState('active');
    setErrorMessage(null);
  }, []);

  const handleError = useCallback((err: GeolocationPositionError) => {
    if (err.code === err.PERMISSION_DENIED) {
      setState('denied');
      setErrorMessage(
        'Location permission was blocked. Enable GPS in your browser or pick a Kampala spot in Settings.'
      );
      return;
    }

    // If we already have a real live GPS fix, don't overwrite active state on transient watch timeouts
    if (coordsRef.current && !coordsRef.current.isSimulated) {
      setState('active');
      return;
    }

    if (err.code === err.POSITION_UNAVAILABLE) {
      setState('unavailable');
      setErrorMessage('GPS signal unavailable right now. Tap locate to retry.');
    } else {
      setState('error');
      setErrorMessage('Location request timed out. Tap locate to try again.');
    }
  }, []);

  const requestLocation = useCallback(
    (enableWatch = true, ignoreSavedPin = false) => {
      if (ignoreSavedPin) {
        bestFixRef.current = null;
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.removeItem(PINNED_LOCATION_KEY);
          } catch {
            // ignore
          }
        }
      }

      // If user previously pinned their exact spot on the map, honor it on initial load
      if (!ignoreSavedPin && typeof window !== 'undefined') {
        try {
          const saved = window.localStorage.getItem(PINNED_LOCATION_KEY);
          if (saved) {
            const parsed = JSON.parse(saved) as {
              lat: number;
              lng: number;
              label?: string;
            };
            if (Number.isFinite(parsed.lat) && Number.isFinite(parsed.lng)) {
              stopWatch();
              setLiveTracking(false);
              setCoords({
                lat: parsed.lat,
                lng: parsed.lng,
                accuracy: 10,
                isSimulated: true,
                label: parsed.label ?? 'Pinned Spot',
              });
              setState('active');
              setErrorMessage(null);
              return;
            }
          }
        } catch {
          // ignore localStorage errors
        }
      }

      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        setState('unavailable');
        setErrorMessage('Geolocation is not supported by this browser.');
        return;
      }

      setState('locating');
      setErrorMessage(null);

      // Request fresh high-accuracy GPS position with maximumAge: 0 so iOS/Android
      // never returns an old cached location on first tap.
      navigator.geolocation.getCurrentPosition(
        handleSuccess,
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            handleError(err);
            return;
          }
          if (ignoreSavedPin) {
            if (!enableWatch || !coordsRef.current) {
              handleError(err);
            }
            return;
          }
          navigator.geolocation.getCurrentPosition(
            handleSuccess,
            (fallbackErr) => {
              if (!enableWatch || !coordsRef.current) {
                handleError(fallbackErr);
              }
            },
            {
              enableHighAccuracy: false,
              timeout: 4_000,
              maximumAge: 15_000,
            }
          );
        },
        {
          enableHighAccuracy: true,
          timeout: 10_000,
          maximumAge: 0,
        }
      );

      if (enableWatch) {
        stopWatch();
        setLiveTracking(true);
        watchIdRef.current = navigator.geolocation.watchPosition(
          handleSuccess,
          handleError,
          {
            enableHighAccuracy: true,
            maximumAge: 0,
            timeout: 10_000,
          }
        );
      }
    },
    [handleError, handleSuccess, stopWatch]
  );

  const setManualLocation = useCallback(
    (lat: number, lng: number, label = 'My Pinned Spot') => {
      stopWatch();
      bestFixRef.current = null;
      setLiveTracking(false);
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(
            PINNED_LOCATION_KEY,
            JSON.stringify({ lat, lng, label })
          );
        } catch {
          // ignore
        }
      }
      setCoords({
        lat,
        lng,
        accuracy: 10,
        isSimulated: true,
        label,
      });
      setState('active');
      setErrorMessage(null);
    },
    [stopWatch]
  );

  const setDemoLocation = useCallback(
    (spot: { label: string; lat: number; lng: number }) => {
      stopWatch();
      setLiveTracking(false);
      setCoords({
        lat: spot.lat,
        lng: spot.lng,
        accuracy: 60,
        isSimulated: true,
        label: spot.label,
      });
      setState('active');
      setErrorMessage(null);
    },
    [stopWatch]
  );

  const clearLocation = useCallback(() => {
    stopWatch();
    bestFixRef.current = null;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(PINNED_LOCATION_KEY);
      } catch {
        // ignore
      }
    }
    setLiveTracking(false);
    setCoords(null);
    setState('idle');
    setErrorMessage(null);
  }, [stopWatch]);

  useEffect(() => {
    return () => stopWatch();
  }, [stopWatch]);

  return {
    coords,
    state,
    errorMessage,
    liveTracking,
    requestLocation,
    setDemoLocation,
    setManualLocation,
    clearLocation,
  };
}
