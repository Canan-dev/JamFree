'use client';

import {
  CheckCircle2,
  Clock,
  Crown,
  Flag,
  Lock,
  MapPin,
  Navigation,
  Route,
  Search,
  Share2,
  Volume2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  DestinationPlace,
  DestinationRouteAnalysis,
  formatEtaDuration,
  formatRemainingDistance,
} from '@/lib/route-planner';
import { STATUS_META } from '@/lib/status-styles';
import {
  buildRouteWhatsAppMessage,
  openWhatsAppShare,
} from '@/lib/whatsapp-share';

interface PlaceSuggestion {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
}

interface DestinationPlannerProps {
  destination: DestinationPlace | null;
  analysis: DestinationRouteAnalysis | null;
  driverModeEnabled: boolean;
  driverAudioSupported: boolean;
  onSelectDestination: (place: DestinationPlace) => void;
  onClearDestination: () => void;
  onFocusCorridor: (corridorId: string) => void;
  onStartDriverMode: () => void;
  onSpeakRouteUpdate: () => void;
  onSearchFocus?: () => void;
  locationDenied?: boolean;
  manualStartSpots?: { label: string; lat: number; lng: number }[];
  onManualRoadSelect?: (spot: { label: string; lat: number; lng: number }) => void;
  routeOfflineError?: string | null;
  compact?: boolean;
  isPro?: boolean;
  onOpenProModal?: () => void;
}

const QUICK_SPOTS: PlaceSuggestion[] = [
  { id: 'clock-tower', name: 'Clock Tower', subtitle: 'Entebbe Rd', lat: 0.3088, lng: 32.5784 },
  { id: 'nakawa', name: 'Nakawa', subtitle: 'Jinja Rd', lat: 0.3264, lng: 32.6175 },
  { id: 'wandegeya', name: 'Wandegeya', subtitle: 'Bombo Rd', lat: 0.3316, lng: 32.5702 },
  { id: 'ntinda', name: 'Ntinda', subtitle: 'Ntinda Junction', lat: 0.3547, lng: 32.6134 },
  { id: 'busega', name: 'Busega', subtitle: 'Northern Bypass', lat: 0.3025, lng: 32.5236 },
];

export function DestinationPlanner({
  destination,
  analysis,
  driverModeEnabled,
  driverAudioSupported,
  onSelectDestination,
  onClearDestination,
  onFocusCorridor,
  onStartDriverMode,
  onSpeakRouteUpdate,
  onSearchFocus,
  locationDenied = false,
  manualStartSpots = [],
  onManualRoadSelect,
  routeOfflineError = null,
  compact = false,
  isPro = false,
  onOpenProModal,
}: DestinationPlannerProps) {
  const [searchText, setSearchText] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [openDropdown, setOpenDropdown] = useState(false);
  const [searching, setSearching] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpenDropdown(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  useEffect(() => {
    if (!openDropdown) return;
    const trimmed = searchText.trim();
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      const timeoutId = window.setTimeout(() => controller.abort(), 6000);
      try {
        const res = await fetch(
          `/api/places-search?q=${encodeURIComponent(trimmed)}&pro=${isPro ? '1' : '0'}`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { places?: PlaceSuggestion[] };
        if (Array.isArray(data.places)) {
          setSuggestions(data.places);
        }
      } catch {
        // ignore search errors / aborts on slow network
      } finally {
        window.clearTimeout(timeoutId);
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    }, trimmed ? 220 : 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchText, openDropdown, isPro]);

  const handleChoose = (place: PlaceSuggestion) => {
    onSelectDestination({
      id: place.id,
      name: place.name,
      subtitle: place.subtitle,
      lat: place.lat,
      lng: place.lng,
    });
    setSearchText('');
    setOpenDropdown(false);
  };

  return (
    <div
      ref={containerRef}
      className="relative rounded-2xl border border-white/10 bg-[#11151c] p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#22c55e]/15 text-[#4ade80]">
            <Navigation className="h-3.5 w-3.5" />
          </div>
          <div>
            <h2 className="text-xs font-semibold text-white">
              Where are you going?
            </h2>
            <p className="text-[10px] text-[#9ca3af]">
              Check jam, travel time &amp; clear roads
            </p>
          </div>
        </div>
        {destination && (
          <button
            type="button"
            onClick={onClearDestination}
            aria-label="Clear destination"
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-medium text-[#d1d5db] hover:border-white/25 hover:text-white"
          >
            <X className="h-3 w-3" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {/* Destination Search Input */}
      <div className="relative mt-2.5">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6b7280]" />
        <input
          type="text"
          value={searchText}
          onFocus={() => {
            setOpenDropdown(true);
            onSearchFocus?.();
          }}
          onChange={(e) => {
            setSearchText(e.target.value);
            setOpenDropdown(true);
          }}
          placeholder={
            destination
              ? `Going to ${destination.name} — search another…`
              : 'Enter destination (e.g. Nakawa, Clock Tower, Acacia Mall)…'
          }
          className="min-h-[40px] w-full touch-manipulation rounded-xl border border-white/10 bg-[#090b0e] pl-8 pr-3 text-base text-white placeholder:text-sm placeholder:text-[#6b7280] focus:border-[#22c55e]/60 focus:outline-none"
        />

        {openDropdown && (
          <div className="jamfree-scroll absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-56 overflow-y-auto rounded-xl border border-white/15 bg-[#11151c] p-1.5 shadow-2xl">
            {searching && suggestions.length === 0 ? (
              <p className="px-3 py-2 text-[11px] text-[#9ca3af]">
                {isPro ? 'Searching Uganda places…' : 'Searching places…'}
              </p>
            ) : suggestions.length === 0 ? (
              !isPro && onOpenProModal && searchText.trim().length >= 2 ? (
                <button
                  type="button"
                  onClick={() => {
                    setOpenDropdown(false);
                    onOpenProModal();
                  }}
                  className="flex w-full flex-col gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 p-3 text-left transition hover:bg-amber-500/20"
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
                    <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    <span>Search All Places Across Uganda</span>
                  </div>
                  <p className="text-[11px] leading-snug text-[#d1d5db]">
                    Upgrade to JamFree Pro to find any district, town, health centre, or road in Uganda.
                  </p>
                  <span className="mt-0.5 inline-flex w-fit items-center rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-[#090b0e]">
                    Upgrade to Pro -&gt;
                  </span>
                </button>
              ) : (
                <p className="px-3 py-2 text-[11px] text-[#9ca3af]">
                  No matching places found. Try another {isPro ? 'Uganda' : 'Kampala'} area.
                </p>
              )
            ) : (
              suggestions.map((place) => (
                <button
                  key={place.id}
                  type="button"
                  onClick={() => handleChoose(place)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition hover:bg-white/10"
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#4ade80]" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-white">
                      {place.name}
                    </p>
                    <p className="truncate text-[10px] text-[#9ca3af]">
                      {place.subtitle}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Friendly fallback when GPS permission is denied */}
      {locationDenied && manualStartSpots.length > 0 && onManualRoadSelect && (
        <div className="mt-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 p-2.5">
          <p className="text-[11px] font-medium text-amber-200">
            GPS permission was denied. Pick your starting road manually below or enable location in browser settings:
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {manualStartSpots.map((spot) => (
              <button
                key={spot.label}
                type="button"
                onClick={() => onManualRoadSelect(spot)}
                className="rounded-full border border-amber-400/30 bg-[#090b0e]/70 px-2 py-0.5 text-[10px] font-medium text-amber-100 transition hover:border-amber-300"
              >
                {spot.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {routeOfflineError && (
        <p className="mt-2 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-[#9ca3af]">
          {routeOfflineError}
        </p>
      )}

      {/* Quick Chips when no destination is selected */}
      {!destination && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {QUICK_SPOTS.map((spot) => (
            <button
              key={spot.id}
              type="button"
              onClick={() => handleChoose(spot)}
              className="rounded-full border border-white/10 bg-[#171c25] px-2.5 py-1 text-[10px] font-medium text-[#d1d5db] transition hover:border-[#22c55e]/40 hover:text-white"
            >
              {spot.name}
            </button>
          ))}
        </div>
      )}

      {/* Route Analysis Result */}
      {analysis && (
        <div className="mt-3 space-y-2.5">
          {analysis.arrived ? (
            <div className="rounded-xl border border-[#22c55e]/40 bg-[#16a34a]/20 p-3">
              <div className="flex items-center gap-2 text-[#4ade80]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span className="text-xs font-bold">
                  You have reached {analysis.destination.name}!
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#bbf7d0]">
                {analysis.statusDetail}
              </p>
            </div>
          ) : (
            <>
              {/* Status + ETA Card */}
              {(() => {
                const meta = STATUS_META[analysis.overallStatus];
                return (
                  <div className="rounded-xl border border-white/10 bg-[#090b0e]/80 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`}
                            />
                            {analysis.overallStatus === 'jammed'
                              ? 'Jammed'
                              : analysis.overallStatus === 'slow'
                                ? 'Slow'
                                : 'Clear'}
                          </span>
                          <span className="text-[10px] text-[#9ca3af]">
                            Near {analysis.destinationCorridor.corridor.name}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-semibold text-white">
                          {isPro
                            ? analysis.statusHeadline
                            : `${analysis.destination.name} corridor is ${
                                analysis.overallStatus === 'jammed'
                                  ? 'Jammed'
                                  : analysis.overallStatus === 'slow'
                                    ? 'Slow'
                                    : 'Clear'
                              }`}
                        </p>
                        {!compact && isPro && (
                          <p className="mt-0.5 text-[11px] leading-relaxed text-[#9ca3af]">
                            {analysis.statusDetail}
                          </p>
                        )}
                      </div>

                      {/* Live Moving ETA Pill (Pro only) */}
                      {isPro ? (
                        <div className="shrink-0 rounded-xl border border-white/10 bg-[#171c25] px-2.5 py-1.5 text-right">
                          <div className="flex items-center justify-end gap-1 text-xs font-bold text-white">
                            <Clock className="h-3 w-3 text-[#4ade80]" />
                            <span>{formatEtaDuration(analysis.etaMinutes)}</span>
                          </div>
                          <p className="text-[10px] text-[#9ca3af]">
                            {formatRemainingDistance(analysis.roadDistanceKm)} •{' '}
                            {analysis.arrivalTimeLabel}
                          </p>
                        </div>
                      ) : (
                        onOpenProModal && (
                          <button
                            type="button"
                            onClick={onOpenProModal}
                            className="shrink-0 rounded-xl border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-right transition hover:bg-amber-500/20"
                          >
                            <div className="flex items-center justify-end gap-1 text-[10px] font-bold text-amber-300">
                              <Lock className="h-3 w-3" />
                              <span>Live ETA</span>
                            </div>
                            <p className="text-[9px] text-amber-200/80">
                              Pro feature
                            </p>
                          </button>
                        )
                      )}
                    </div>

                    {/* Live Progress Bar for Driver Mode */}
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2 text-[11px]">
                      {isPro ? (
                        <div className="flex min-w-0 items-center gap-1.5 text-[#d1d5db]">
                          <Flag className="h-3 w-3 shrink-0 text-[#38bdf8]" />
                          <span className="truncate">
                            Reached: <strong>{analysis.currentReachedName}</strong>
                          </span>
                        </div>
                      ) : (
                        <div className="flex min-w-0 items-center gap-1.5 text-[#9ca3af]">
                          <MapPin className="h-3 w-3 shrink-0 text-[#4ade80]" />
                          <span className="truncate">
                            Corridor: <strong>{analysis.destinationCorridor.corridor.name}</strong>
                          </span>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            openWhatsAppShare(
                              buildRouteWhatsAppMessage(
                                destination?.name ?? 'Destination',
                                analysis,
                              ),
                            )
                          }
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#25D366]/40 bg-[#25D366]/15 px-2.5 py-1 text-[10px] font-semibold text-[#4ade80] transition hover:bg-[#25D366]/25"
                        >
                          <Share2 className="h-3 w-3" />
                          <span>Share Route on WhatsApp</span>
                        </button>
                        {driverAudioSupported && (
                          <button
                            type="button"
                            onClick={
                              driverModeEnabled
                                ? onSpeakRouteUpdate
                                : onStartDriverMode
                            }
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#22c55e] px-2.5 py-1 text-[10px] font-semibold text-[#090b0e] transition hover:bg-[#16a34a]"
                          >
                            <Volume2 className="h-3 w-3" />
                            <span>
                              {driverModeEnabled
                                ? 'Speak Status'
                                : 'Start Driver Mode'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Alternative Roads with Lower Jam or No Jam (Pro Feature) */}
              {analysis.hasJam && !isPro && (
                <div className="flex items-center justify-between gap-2.5 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                        <Crown className="h-3 w-3" />
                        Pro
                      </span>
                      <span className="text-xs font-semibold text-white">
                        Smart Detours &amp; Fastest Bypasses
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#d1d5db]">
                      Unlock clear bypass roads to skip the jam and save minutes on this trip.
                    </p>
                  </div>
                  {onOpenProModal && (
                    <button
                      type="button"
                      onClick={onOpenProModal}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-amber-400 px-3 py-2 text-xs font-bold text-[#090b0e] transition hover:bg-amber-300"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span>Go Pro</span>
                    </button>
                  )}
                </div>
              )}

              {isPro && analysis.hasJam && analysis.alternativeRoads.length > 0 && (
                <div className="rounded-xl border border-[#22c55e]/25 bg-[#16a34a]/10 p-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#4ade80]">
                      <Route className="h-3 w-3" />
                      <span>Suggested Roads (Lower / No Jam)</span>
                    </span>
                    {analysis.timeSavedMinutes > 0 && (
                      <span className="rounded-full bg-[#22c55e]/20 px-2 py-0.5 text-[10px] font-semibold text-[#86efac]">
                        Save ~{analysis.timeSavedMinutes} min
                      </span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {analysis.alternativeRoads.map((alt) => (
                      <button
                        key={alt.corridor.id}
                        type="button"
                        onClick={() => onFocusCorridor(alt.corridor.id)}
                        className="flex w-full items-center justify-between gap-2 rounded-lg bg-[#090b0e]/80 px-2.5 py-2 text-left transition hover:bg-[#171c25]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                alt.jamLevel === 'clear'
                                  ? 'bg-[#22c55e]'
                                  : 'bg-[#f59e0b]'
                              }`}
                            />
                            <span className="truncate">{alt.corridor.name}</span>
                            <span className="shrink-0 text-[10px] font-normal text-[#9ca3af]">
                              • ~{formatEtaDuration(alt.etaMinutes)}
                            </span>
                          </div>
                          <p className="truncate text-[10px] text-[#9ca3af]">
                            {alt.reason}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            alt.jamLevel === 'clear'
                              ? 'border-[#22c55e]/30 bg-[#16a34a]/20 text-[#4ade80]'
                              : 'border-[#f59e0b]/30 bg-[#f59e0b]/15 text-[#fbbf24]'
                          }`}
                        >
                          {alt.jamLevel === 'clear' ? 'No Jam' : 'Lower Jam'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
