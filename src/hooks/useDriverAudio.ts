'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { LocationTrafficSummary } from '@/lib/location-traffic';
import { Corridor } from '@/types/traffic';

export function buildDriverBriefing(
  corridors: Corridor[],
  locationSummary?: LocationTrafficSummary | null
): string {
  const byId = new Map(corridors.map((c) => [c.id, c]));
  const jammed = corridors.filter((c) => c.status === 'jammed');
  const slow = corridors.filter((c) => c.status === 'slow');

  const parts: string[] = [];

  if (locationSummary) {
    parts.push(`${locationSummary.headline}. ${locationSummary.detail}`);
  }

  if (jammed.length === 0 && slow.length === 0) {
    if (!locationSummary) {
      return 'All major Kampala corridors are currently clear.';
    }
    parts.push('All other major Kampala corridors are clear.');
    return parts.join(' ');
  }

  if (jammed.length > 0) {
    const jamLines = jammed.map((c) => {
      const clearBypasses = c.bypasses
        .filter((b) => byId.get(b.corridorId)?.status === 'clear')
        .map((b) => b.name);
      const causePart = c.cause ? ` due to ${c.cause}` : '';
      const bypassPart =
        clearBypasses.length > 0
          ? ` Use clear bypass: ${clearBypasses.join(' or ')}.`
          : '';
      return `${c.name}, ${c.segment}, is jammed${causePart}.${bypassPart}`;
    });
    parts.push(...jamLines);
  }

  if (slow.length > 0) {
    const slowNames = slow.map((c) => c.name).join(', ');
    parts.push(`Slow traffic reported on ${slowNames}.`);
  }

  return parts.join(' ');
}

const emptySubscribe = () => () => {};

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
      utterance.rate = 0.98;
      utterance.pitch = 1;
      utterance.onstart = () => setSpeaking(true);
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utterance);
    },
    [supported]
  );

  const speakBriefing = useCallback(() => {
    speakText(buildDriverBriefing(corridors, locationSummary));
  }, [corridors, locationSummary, speakText]);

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

  useEffect(() => {
    if (enabled) {
      speakBriefing();
    }
  }, [enabled, speakBriefing]);

  useEffect(() => {
    return () => {
      if (supported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [supported]);

  return { enabled, speaking, supported, toggle, speakBriefing, speakText, stop };
}
