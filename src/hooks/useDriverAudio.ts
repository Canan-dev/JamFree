'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { formatDistance, LocationTrafficSummary } from '@/lib/location-traffic';
import { DestinationRouteAnalysis, formatEtaDuration } from '@/lib/route-planner';
import { Corridor } from '@/types/traffic';

export type VoiceSpeed = 'slow' | 'normal' | 'fast';

const SPEED_RATE: Record<VoiceSpeed, number> = {
  slow: 0.85,
  normal: 0.95,
  fast: 1.12,
};

export function buildDriverBriefing(
  corridors: Corridor[],
  locationSummary?: LocationTrafficSummary | null,
  routeAnalysis?: DestinationRouteAnalysis | null,
  hasMoved60m = true,
  isPro = true
): string {
  if (!isPro) {
    if (routeAnalysis) {
      if (routeAnalysis.arrived) {
        return `You have reached ${routeAnalysis.destination.name}.`;
      }
      const corridorName = routeAnalysis.destinationCorridor.corridor.name;
      const statusWord =
        routeAnalysis.overallStatus === 'jammed'
          ? 'Jammed'
          : routeAnalysis.overallStatus === 'slow'
            ? 'Slow'
            : 'Clear';
      return `Heads up: ${routeAnalysis.destination.name} via ${corridorName} is currently ${statusWord}.`;
    }

    if (locationSummary) {
      if (locationSummary.outsideKampala) {
        return `${locationSummary.headline}.`;
      }
      const { nearest, nearbyIssues, freeRoads } = locationSummary;
      const jammedOrSlow =
        nearest.corridor.status !== 'clear'
          ? nearest.corridor
          : nearbyIssues[0]?.corridor ?? null;
      const clearRoad =
        nearest.corridor.status === 'clear'
          ? nearest.corridor
          : freeRoads[0]?.corridor ?? null;

      const parts: string[] = [];
      if (jammedOrSlow) {
        const label = jammedOrSlow.status === 'jammed' ? 'Jammed' : 'Slow';
        parts.push(`Heads up: ${jammedOrSlow.name} ahead is ${label}.`);
      }
      if (clearRoad && clearRoad.id !== jammedOrSlow?.id) {
        parts.push(`${clearRoad.name} nearby is Clear.`);
      } else if (!jammedOrSlow) {
        parts.push(
          `Heads up: ${nearest.corridor.name} ahead is Clear. Nearby roads are moving smoothly.`
        );
      }
      return parts.join(' ');
    }

    const jammed = corridors.filter((c) => c.status === 'jammed').slice(0, 2);
    const clear = corridors.filter((c) => c.status === 'clear').slice(0, 2);
    if (jammed.length === 0) {
      const sample = corridors
        .slice(0, 2)
        .map((c) => `${c.name} is ${c.status}.`)
        .join(' ');
      return sample || 'Monitored Kampala roads are currently Clear.';
    }
    const clearPart =
      clear.length > 0 ? ` ${clear.map((c) => c.name).join(', ')} are Clear.` : '';
    return `Jammed now: ${jammed
      .map((c) => c.name)
      .join(', ')}.${clearPart}`;
  }

  if (routeAnalysis) {
    if (routeAnalysis.arrived) {
      return `You have reached your destination, ${routeAnalysis.destination.name}. You have arrived!`;
    }

    if (!hasMoved60m) {
      return `Route to ${routeAnalysis.destination.name} is ready. Estimated drive time is ${routeAnalysis.etaMinutes} minutes. Drive safely whenever you're ready to move.`;
    }

    const parts: string[] = [
      `Driving to ${routeAnalysis.destination.name}.`,
      `You have reached ${routeAnalysis.currentReachedName}.`,
      `${formatEtaDuration(routeAnalysis.etaMinutes)} left, ${routeAnalysis.roadDistanceKm.toFixed(
        1
      )} kilometers remaining.`,
    ];

    if (routeAnalysis.hasJam) {
      const jamRoads =
        routeAnalysis.jammedRouteNames.length > 0
          ? routeAnalysis.jammedRouteNames.slice(0, 2).join(' and ')
          : routeAnalysis.destinationCorridor.corridor.name;
      const slowRoads = routeAnalysis.slowRouteNames.slice(0, 2).join(' and ');

      if (routeAnalysis.overallStatus === 'jammed') {
        parts.push(`Heavy jam on the road you will pass through: ${jamRoads}.`);
      } else {
        parts.push(
          `Slow traffic on the road ahead: ${slowRoads || jamRoads}.`
        );
      }

      if (routeAnalysis.alternativeRoads.length > 0) {
        const best = routeAnalysis.alternativeRoads[0];
        parts.push(
          `You can pass via ${best.corridor.name}, which has ${
            best.jamLevel === 'clear' ? 'no jam' : 'lower jam'
          }, about ${formatEtaDuration(best.etaMinutes)}.`
        );
      }
    } else {
      parts.push('All roads on your route ahead are clear with no jam.');
    }

    return parts.join(' ');
  }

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
    const sample = corridors
      .slice(0, 2)
      .map((c) => `${c.name} is ${c.status}.`)
      .join(' ');
    return sample || 'All Kampala corridors are currently clear.';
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

const PREFERRED_IOS_VOICES = [
  'samantha',
  'daniel',
  'karen',
  'moira',
  'tessa',
  'serena',
  'martha',
  'arthur',
  'aaron',
  'nicky',
  'alex',
  'allison',
  'ava',
  'susan',
  'victoria',
  'kate',
  'oliver',
];

const ROBOTIC_VOICE_PATTERN =
  /\b(albert|fred|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|junior|kathy|organ|ralph|superstar|trinoids|whisper|wobble|zarvox)\b/i;

function voiceQualityRank(voice: SpeechSynthesisVoice): number {
  const lowerName = voice.name.toLowerCase();
  if (ROBOTIC_VOICE_PATTERN.test(lowerName)) return 1000;

  const preferredIdx = PREFERRED_IOS_VOICES.findIndex((p) =>
    lowerName.includes(p)
  );
  if (preferredIdx !== -1) return preferredIdx;

  const lang = voice.lang.toLowerCase();
  if (lang === 'en-gb' || lang === 'en-us') return 100;
  if (lang.startsWith('en-')) return 200;
  return 300;
}

function getSortedEnglishVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }
  const all = window.speechSynthesis.getVoices();
  const english = all.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const cleanEnglish = english.filter(
    (v) => !ROBOTIC_VOICE_PATTERN.test(v.name)
  );
  const list =
    cleanEnglish.length > 0 ? cleanEnglish : english.length > 0 ? english : all;
  return [...list].sort((a, b) => {
    const rankDiff = voiceQualityRank(a) - voiceQualityRank(b);
    if (rankDiff !== 0) return rankDiff;
    if (a.localService !== b.localService) return a.localService ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

function playArrivalChime() {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5 pleasant chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.12;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.16, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.48);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // Ignore Web Audio errors if blocked by browser autoplay policy
  }
}

export function useDriverAudio(
  corridors: Corridor[],
  locationSummary?: LocationTrafficSummary | null,
  routeAnalysis?: DestinationRouteAnalysis | null,
  hasMoved60m = true,
  isPro = true
) {
  const [enabled, setEnabled] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>('');
  const [speed, setSpeed] = useState<VoiceSpeed>('normal');

  const lastSpokenAtRef = useRef<number>(0);
  const lastReachedIdRef = useRef<string | null>(null);
  const lastEtaMinutesRef = useRef<number | null>(null);
  const lastDestIdRef = useRef<string | null>(null);
  const arrivedAnnouncedDestIdRef = useRef<string | null>(null);
  const last500mJamIdRef = useRef<string | null>(null);
  const last500mSpokenAtRef = useRef<number>(0);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const speakTimerRef = useRef<number | null>(null);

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
    const fallbackTimer = window.setTimeout(loadVoices, 250);
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(fallbackTimer);
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
    };
  }, [supported]);

  const briefingText = useMemo(
    () =>
      buildDriverBriefing(
        corridors,
        locationSummary,
        routeAnalysis,
        hasMoved60m,
        isPro
      ),
    [corridors, locationSummary, routeAnalysis, hasMoved60m, isPro]
  );

  const stop = useCallback(() => {
    if (!supported) return;
    if (speakTimerRef.current !== null) {
      window.clearTimeout(speakTimerRef.current);
      speakTimerRef.current = null;
    }
    utteranceRef.current = null;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }, [supported]);

  const speakText = useCallback(
    (text: string, overrideVoiceURI?: string, overrideSpeed?: VoiceSpeed) => {
      if (!supported || !text.trim()) return;
      if (speakTimerRef.current !== null) {
        window.clearTimeout(speakTimerRef.current);
        speakTimerRef.current = null;
      }

      const synth = window.speechSynthesis;
      const wasBusy = synth.speaking || synth.pending;
      synth.cancel();
      synth.resume();

      const runSpeak = () => {
        const utterance = new SpeechSynthesisUtterance(text);
        const liveVoices = synth.getVoices();
        const targetURI = overrideVoiceURI ?? selectedVoiceURI;
        const chosen =
          voices.find((v) => v.voiceURI === targetURI) ??
          liveVoices.find((v) => v.voiceURI === targetURI) ??
          voices[0] ??
          liveVoices.find((v) => v.lang.toLowerCase().startsWith('en')) ??
          null;
        if (chosen) {
          utterance.voice = chosen;
          utterance.lang = chosen.lang;
        } else {
          utterance.lang = 'en-US';
        }
        utterance.rate = SPEED_RATE[overrideSpeed ?? speed];
        utterance.pitch = 1.0;
        utterance.volume = 1.0;
        utterance.onstart = () => setSpeaking(true);
        utterance.onend = () => {
          utteranceRef.current = null;
          setSpeaking(false);
        };
        utterance.onerror = () => {
          utteranceRef.current = null;
          setSpeaking(false);
        };
        utteranceRef.current = utterance;
        lastSpokenAtRef.current = Date.now();
        synth.speak(utterance);
      };

      if (wasBusy) {
        speakTimerRef.current = window.setTimeout(() => {
          speakTimerRef.current = null;
          runSpeak();
        }, 60);
      } else {
        runSpeak();
      }
    },
    [selectedVoiceURI, speed, supported, voices]
  );

  const speakBriefing = useCallback(() => {
    speakText(briefingText);
  }, [briefingText, speakText]);

  const announceArrival = useCallback(
    (destId?: string) => {
      if (destId && arrivedAnnouncedDestIdRef.current === destId) return;
      if (destId) {
        arrivedAnnouncedDestIdRef.current = destId;
      }
      playArrivalChime();
      speakText('You have arrived at your destination.');
    },
    [speakText]
  );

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

  const enable = useCallback(() => {
    if (!supported) return;
    setEnabled(true);
  }, [supported]);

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
    // Only auto-speak initial briefing when Driver Mode is toggled on
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  // Live Driver Mode progress & arrival announcements during an active trip (Pro)
  // For Free users, announce nearby Jam/Clear changes without Pro turn-by-turn ETA
  useEffect(() => {
    if (!enabled) return;

    if (!isPro) {
      if (!locationSummary || locationSummary.outsideKampala) return;
      const nearestId = locationSummary.nearest.corridor.id;
      const now = Date.now();

      // Speak basic audio warning when approaching a jammed road within 500m
      const jammedWithin500m =
        locationSummary.nearest.corridor.status === 'jammed' &&
        locationSummary.nearest.distanceKm <= 0.5
          ? locationSummary.nearest
          : locationSummary.nearbyIssues.find(
              (item) =>
                item.corridor.status === 'jammed' && item.distanceKm <= 0.5
            ) ?? null;

      if (
        jammedWithin500m &&
        (last500mJamIdRef.current !== jammedWithin500m.corridor.id ||
          now - last500mSpokenAtRef.current >= 60_000)
      ) {
        last500mJamIdRef.current = jammedWithin500m.corridor.id;
        last500mSpokenAtRef.current = now;
        lastReachedIdRef.current = nearestId;
        speakText(
          `Heads up: Traffic jam ahead on ${jammedWithin500m.corridor.name}`
        );
        return;
      }

      const changed =
        lastReachedIdRef.current !== null &&
        lastReachedIdRef.current !== nearestId;
      const enoughTimePassed = now - lastSpokenAtRef.current >= 45_000;
      if (changed && enoughTimePassed) {
        speakBriefing();
      }
      lastReachedIdRef.current = nearestId;
      return;
    }

    if (!routeAnalysis) {
      lastDestIdRef.current = null;
      return;
    }

    const destId = routeAnalysis.destination.id;
    const currentId = routeAnalysis.currentCorridor.corridor.id;

    // 0. If user picks a new destination while Driver Mode is already active, brief them immediately
    if (lastDestIdRef.current !== destId) {
      lastDestIdRef.current = destId;
      lastReachedIdRef.current = currentId;
      lastEtaMinutesRef.current = routeAnalysis.etaMinutes;
      if (!routeAnalysis.arrived) {
        speakBriefing();
        return;
      }
    }

    // 1. Announce arrival once when user reaches destination
    if (routeAnalysis.arrived) {
      if (arrivedAnnouncedDestIdRef.current !== destId) {
        arrivedAnnouncedDestIdRef.current = destId;
        speakText(
          `You have reached your destination, ${routeAnalysis.destination.name}. You have arrived!`
        );
      }
      return;
    }

    // Reset arrival flag if user starts a new trip or moves away
    if (arrivedAnnouncedDestIdRef.current === destId) {
      arrivedAnnouncedDestIdRef.current = null;
    }

    const now = Date.now();
    const corridorChanged =
      lastReachedIdRef.current !== null && lastReachedIdRef.current !== currentId;
    const etaChangedSignificantly =
      lastEtaMinutesRef.current !== null &&
      Math.abs(lastEtaMinutesRef.current - routeAnalysis.etaMinutes) >= 2;
    const enoughTimePassed = now - lastSpokenAtRef.current >= 35_000;

    if ((corridorChanged || etaChangedSignificantly) && enoughTimePassed) {
      const jamHint =
        routeAnalysis.hasJam && routeAnalysis.alternativeRoads.length > 0
          ? ` Jam ahead on ${
              routeAnalysis.jammedRouteNames[0] ??
              routeAnalysis.destinationCorridor.corridor.name
            }; you can pass via ${routeAnalysis.alternativeRoads[0].corridor.name}.`
          : routeAnalysis.hasJam
            ? ` Watch out for jam ahead.`
            : ' Road ahead is clear.';
      speakText(
        `You have reached ${routeAnalysis.currentReachedName}. ${formatEtaDuration(
          routeAnalysis.etaMinutes
        )} remaining to ${routeAnalysis.destination.name}.${jamHint}`
      );
    }

    lastReachedIdRef.current = currentId;
    lastEtaMinutesRef.current = routeAnalysis.etaMinutes;
  }, [enabled, isPro, locationSummary, routeAnalysis, speakBriefing, speakText]);

  useEffect(() => {
    return () => {
      if (speakTimerRef.current !== null) {
        window.clearTimeout(speakTimerRef.current);
        speakTimerRef.current = null;
      }
      utteranceRef.current = null;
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
    enable,
    toggle,
    selectVoice,
    changeSpeed,
    speakBriefing,
    announceArrival,
    speakText,
    stop,
  };
}
