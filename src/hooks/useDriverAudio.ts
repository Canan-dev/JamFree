'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { formatDistance, LocationTrafficSummary } from '@/lib/location-traffic';
import { Corridor } from '@/types/traffic';

export type VoiceSpeed = 'slow' | 'normal' | 'fast';

const SPEED_RATE: Record<VoiceSpeed, number> = {
  slow: 0.85,
  normal: 0.98,
  fast: 1.15,
};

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

    if (
      (current.status !== 'clear' || otherNearbyIssues.length > 0) &&
      freeRoads.length > 0
    ) {
      const bestFree = freeRoads[0];
      parts.push(
        `Best free road nearby: ${bestFree.corridor.name}, ${formatDistance(
          bestFree.distanceKm
        )}. ${bestFree.hint}.`
      );
    }

    return parts.join(' ');
  }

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

function getSortedEnglishVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }
  const all = window.speechSynthesis.getVoices();
  const english = all.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const list = english.length > 0 ? english : all;
  return [...list].sort((a, b) => {
    if (a.localService !== b.localService) return a.localService ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export function useDriverAudio(
  corridors: Corridor[],
  locationSummary?: LocationTrafficSummary | null
) {
  const [enabled, setEnabled] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>('');
  const [speed, setSpeed] = useState<VoiceSpeed>('normal');

  const supported = useSyncExternalStore(
    emptySubscribe,
    () => typeof window !== 'undefined' && 'speechSynthesis' in window,
    () => false
  );

  useEffect(() => {
    if (!supported) return;

    const loadVoices = () => {
      const available = getSortedEnglishVoices();
      setVoices(available);
      setSelectedVoiceURI((prev) => {
        if (prev && available.some((v) => v.voiceURI === prev)) return prev;
        return available[0]?.voiceURI ?? '';
      });
    };

    const raf = window.requestAnimationFrame(loadVoices);
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.cancelAnimationFrame(raf);
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
    };
  }, [supported]);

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
    (text: string, overrideVoiceURI?: string, overrideSpeed?: VoiceSpeed) => {
      if (!supported) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const targetURI = overrideVoiceURI ?? selectedVoiceURI;
      const chosen =
        voices.find((v) => v.voiceURI === targetURI) ?? voices[0] ?? null;
      if (chosen) utterance.voice = chosen;
      utterance.rate = SPEED_RATE[overrideSpeed ?? speed];
      utterance.pitch = 1;
      utterance.onstart = () => setSpeaking(true);
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utterance);
    },
    [selectedVoiceURI, speed, supported, voices]
  );

  const speakBriefing = useCallback(() => {
    speakText(briefingText);
  }, [briefingText, speakText]);

  const selectVoice = useCallback(
    (voiceURI: string) => {
      setSelectedVoiceURI(voiceURI);
      speakText('JamFree Driver Mode voice updated.', voiceURI);
    },
    [speakText]
  );

  const changeSpeed = useCallback(
    (nextSpeed: VoiceSpeed) => {
      setSpeed(nextSpeed);
      speakText(`Voice speed set to ${nextSpeed}.`, undefined, nextSpeed);
    },
    [speakText]
  );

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
    voices,
    selectedVoiceURI,
    speed,
    briefingText,
    toggle,
    selectVoice,
    changeSpeed,
    speakBriefing,
    speakText,
    stop,
  };
}
