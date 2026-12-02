'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { formatDistance, LocationTrafficSummary } from '@/lib/location-traffic';
import { Corridor } from '@/types/traffic';

export function buildDriverBriefing(
  corridors: Corridor[],
  locationSummary?: LocationTrafficSummary | null
): string {
  // When user location is active, ONLY brief about roads near where they actually are
  if (locationSummary) {
    const { nearest, nearbyCorridors, nearbyIssues, freeRoads, outsideKampala } =
      locationSummary;

    if (outsideKampala) {
      return `${locationSummary.headline}. ${locationSummary.detail}`;
    }

    const parts: string[] = [];
    const current = nearest.corridor;
    const dist = formatDistance(nearest.distanceKm);

    if (current.status === 'clear') {
      parts.push(
        `You are near ${current.name}, ${dist}. Traffic is clear and moving smoothly.`
      );
    } else {
      const causeText = current.cause ? ` due to ${current.cause}` : '';
      parts.push(
        `Alert: ${current.name}, ${dist} from you, is ${current.status}${causeText}.`
      );
    }

    // Other nearby roads within 3.5 km (excluding the nearest one already announced)
    const otherNearbyIssues = nearbyIssues
      .filter((i) => i.corridor.id !== current.id)
      .slice(0, 2);

    if (otherNearbyIssues.length > 0) {
      const nearbyDesc = otherNearbyIssues
        .map((i) => {
          const c = i.corridor;
          const causePart = c.cause ? ` (${c.cause})` : '';
          return `${c.name} ${formatDistance(i.distanceKm)} is ${c.status}${causePart}`;
        })
        .join(', and ');
      parts.push(`Nearby: ${nearbyDesc}.`);
    } else if (nearbyCorridors.length > 1 && current.status === 'clear') {
      parts.push('All other roads right around you are clear.');
    }

    // Best free bypass road nearby if there is any traffic near them
    if ((current.status !== 'clear' || otherNearbyIssues.length > 0) && freeRoads.length > 0) {
      const bestFree = freeRoads[0];
      parts.push(
        `Best free road nearby: ${bestFree.corridor.name}, ${formatDistance(
          bestFree.distanceKm
        )}. ${bestFree.hint}.`
      );
    }

    return parts.join(' ');
  }

  // Fallback only when GPS location is unavailable
  const jammed = corridors.filter((c) => c.status === 'jammed');
  const slow = corridors.filter((c) => c.status === 'slow');

  if (jammed.length === 0 && slow.length === 0) {
    return 'Enable GPS for local road alerts. All Kampala corridors are currently clear.';
  }

  const summaryParts: string[] = ['Enable GPS for alerts on your current road.'];
  if (jammed.length > 0) {
    summaryParts.push(
      `Jammed right now: ${jammed.map((c) => c.name).join(', ')}.`
    );
  }
  if (slow.length > 0) {
    summaryParts.push(`Slow traffic: ${slow.map((c) => c.name).join(', ')}.`);
  }
  return summaryParts.join(' ');
}

const emptySubscribe = () => () => {};

function pickBestVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return null;
  }
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;
  return (
    voices.find((v) => v.lang.startsWith('en') && v.localService) ??
    voices.find((v) => v.lang.startsWith('en')) ??
    null
  );
}

export function useDriverAudio(
  corridors: Corridor[],
  locationSummary?: LocationTrafficSummary | null
) {
  const [enabled, setEnabled] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const supported = useSyncExternalStore(
    emptySubscribe,
    () => typeof window !== 'undefined' && 'speechSynthesis' in window,
    () => false
  );

  const briefingText = useMemo(
    () => buildDriverBriefing(corridors, locationSummary),
    [corridors, locationSummary]
  );

  const stop = useCallback(() => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }, [supported]);

  const speakText = useCallback(
    (text: string) => {
      if (!supported) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const voice = pickBestVoice();
      if (voice) utterance.voice = voice;
      utterance.rate = 0.96;
      utterance.pitch = 1;
      utterance.onstart = () => setSpeaking(true);
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utterance);
    },
    [supported]
  );

  const speakBriefing = useCallback(() => {
    speakText(briefingText);
  }, [briefingText, speakText]);

  const toggle = useCallback(() => {
    if (!supported) return;
    setEnabled((prev) => {
      const next = !prev;
      if (!next) {
        window.speechSynthesis.cancel();
        setSpeaking(false);
      }
      return next;
    });
  }, [supported]);

  // Speak when Driver Mode turns ON or when the user's nearby briefing changes meaningfully
  useEffect(() => {
    if (enabled) {
      const timer = window.setTimeout(() => {
        speakBriefing();
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [enabled, speakBriefing]);

  useEffect(() => {
    return () => {
      if (supported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [supported]);

  return {
    enabled,
    speaking,
    supported,
    briefingText,
    toggle,
    speakBriefing,
    speakText,
    stop,
  };
}
