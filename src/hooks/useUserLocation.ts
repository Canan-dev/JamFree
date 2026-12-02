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
    setCoords({
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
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
    } else if (err.code === err.POSITION_UNAVAILABLE) {
      setState('unavailable');
      setErrorMessage('GPS signal unavailable right now.');
    } else {
      setState('error');
      setErrorMessage('Location request timed out. Try again.');
    }
  }, []);

  const requestLocation = useCallback(
    (enableWatch = true) => {
      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        setState('unavailable');
        setErrorMessage('Geolocation is not supported by this browser.');
        return;
      }

      setState('locating');
      setErrorMessage(null);

      // Fast initial fix (network/Wi-Fi/cached) so the map jumps to the user right away
      navigator.geolocation.getCurrentPosition(
        handleSuccess,
        () => {
          // If fast lookup fails, high-accuracy watch below will still try and report errors
        },
        {
          enableHighAccuracy: false,
          timeout: 2_500,
          maximumAge: 120_000,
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
            maximumAge: 15_000,
            timeout: 12_000,
          }
        );
      } else {
        navigator.geolocation.getCurrentPosition(handleSuccess, handleError, {
          enableHighAccuracy: true,
          timeout: 8_000,
          maximumAge: 30_000,
        });
      }
    },
    [handleError, handleSuccess, stopWatch]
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
    clearLocation,
  };
}
