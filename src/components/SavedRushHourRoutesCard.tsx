'use client';

import {
  Bookmark,
  Crown,
  LocateFixed,
  Lock,
  MapPin,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { UserCoordinates } from '@/lib/location-traffic';
import { analyzeDestinationRoute } from '@/lib/route-planner';
import { STATUS_META } from '@/lib/status-styles';
import type {
  Corridor,
  RoutePoint,
  SavedRushHourRoute,
  TrafficStatus,
} from '@/types/traffic';

interface PlaceSuggestion {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
}

const ROUTE_STATUS_LABELS: Record<TrafficStatus, string> = {
  clear: 'Clear',
  slow: 'Moderate',
  jammed: 'Heavy Jam',
};

interface PlaceFieldValue {
  text: string;
  lat: number | null;
  lng: number | null;
}

interface PlaceAutocompleteInputProps {
  id: string;
  label: string;
  placeholder: string;
  value: PlaceFieldValue;
  onChange: (next: PlaceFieldValue) => void;
  actionSlot?: React.ReactNode;
}

function PlaceAutocompleteInput({
  id,
  label,
  placeholder,
  value,
  onChange,
  actionSlot,
}: PlaceAutocompleteInputProps) {
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (!open) return;
    const trimmed = value.text.trim();
    const controller = new AbortController();
    const timer = window.setTimeout(
      async () => {
        setSearching(true);
        const timeoutId = window.setTimeout(() => controller.abort(), 5000);
        try {
          const res = await fetch(
            `/api/places-search?q=${encodeURIComponent(trimmed)}`,
            { signal: controller.signal }
          );
          if (!res.ok) return;
          const data = (await res.json()) as { places?: PlaceSuggestion[] };
          if (Array.isArray(data.places)) {
            setSuggestions(data.places);
          }
        } catch {
          // Ignore aborts / network errors
        } finally {
          window.clearTimeout(timeoutId);
          if (!controller.signal.aborted) {
            setSearching(false);
          }
        }
      },
      trimmed ? 220 : 0
    );

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value.text, open]);

  return (
    <div ref={containerRef} className="relative">
      <div className="mb-1 flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="text-[11px] font-medium text-[#9ca3af]"
        >
          {label}
        </label>
        {actionSlot}
      </div>

      <div className="relative">
        <input
          id={id}
          type="text"
          value={value.text}
          onFocus={() => setOpen(true)}
          onChange={(e) =>
            onChange({
              text: e.target.value,
              lat: null,
              lng: null,
            })
          }
          placeholder={placeholder}
          autoComplete="off"
          className="min-h-[42px] w-full touch-manipulation rounded-xl border border-white/15 bg-[#090b0e] px-3 pr-8 text-base text-white placeholder:text-[#6b7280] focus:border-[#22c55e] focus:outline-none"
        />
        {value.text && (
          <button
            type="button"
            onClick={() => {
              onChange({ text: '', lat: null, lng: null });
              setOpen(true);
            }}
            aria-label={`Clear ${label}`}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#9ca3af] hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && (searching || suggestions.length > 0) && (
        <div className="absolute left-0 right-0 z-30 mt-1 max-h-52 overflow-y-auto rounded-xl border border-white/15 bg-[#151a23] p-1 shadow-xl">
          {searching && suggestions.length === 0 ? (
            <p className="px-3 py-2 text-xs text-[#9ca3af]">
              Searching Kampala places…
            </p>
          ) : (
            suggestions.map((place) => (
              <button
                key={place.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange({
                    text: place.name,
                    lat: place.lat,
                    lng: place.lng,
                  });
                  setOpen(false);
                }}
                className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-white/10"
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4ade80]" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-white">
                    {place.name}
                  </span>
                  <span className="block truncate text-[11px] text-[#9ca3af]">
                    {place.subtitle}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

interface RouteLiveTraffic {
  status: TrafficStatus;
  causeText: string | null;
  focusCorridorId: string | null;
}

function evaluateSavedRouteTraffic(
  route: SavedRushHourRoute,
  corridors: Corridor[],
  corridorMap: Map<string, Corridor>
): RouteLiveTraffic {
  // 1. Coordinate-based live route analysis
  if (
    route.origin?.lat != null &&
    route.origin?.lng != null &&
    route.destination?.lat != null &&
    route.destination?.lng != null &&
    corridors.length > 0
  ) {
    const analysis = analyzeDestinationRoute(
      {
        lat: route.origin.lat,
        lng: route.origin.lng,
        label: route.origin.name,
      },
      {
        id: route.id,
        name: route.destination.name,
        lat: route.destination.lat,
        lng: route.destination.lng,
      },
      corridors
    );

    if (analysis) {
      const affected =
        analysis.routeCorridors.find(
          (item) =>
            item.corridor.status === 'jammed' ||
            item.corridor.status === 'slow'
        )?.corridor ??
        (analysis.destinationCorridor.corridor.status !== 'clear'
          ? analysis.destinationCorridor.corridor
          : analysis.currentCorridor.corridor);

      let causeText: string | null = null;
      if (analysis.overallStatus !== 'clear' && affected) {
        const detail = affected.causeReason || affected.cause || affected.segment;
        causeText = `${affected.name}: ${detail}`;
      }

      return {
        status: analysis.overallStatus,
        causeText,
        focusCorridorId: affected?.id ?? null,
      };
    }
  }

  // 2. Legacy corridor-ID based saved route
  if (route.corridorId) {
    const live = corridorMap.get(route.corridorId);
    if (live) {
      const causeText =
        live.status !== 'clear'
          ? live.causeReason || live.cause || live.segment
          : null;
      return {
        status: live.status,
        causeText,
        focusCorridorId: live.id,
      };
    }
  }

  // 3. Name-based fallback for typed routes without coordinates
  const originTerm = route.origin?.name?.trim().toLowerCase() ?? '';
  const destTerm = route.destination?.name?.trim().toLowerCase() ?? '';
  const matched = corridors.filter((c) => {
    const haystack = `${c.name} ${c.segment}`.toLowerCase();
    return (
      (originTerm.length >= 3 && haystack.includes(originTerm)) ||
      (destTerm.length >= 3 && haystack.includes(destTerm))
    );
  });

  if (matched.length > 0) {
    const rank: Record<TrafficStatus, number> = {
      jammed: 0,
      slow: 1,
      clear: 2,
    };
    const worst = [...matched].sort(
      (a, b) => rank[a.status] - rank[b.status]
    )[0];
    const causeText =
      worst.status !== 'clear'
        ? `${worst.name}: ${worst.causeReason || worst.cause || worst.segment}`
        : null;
    return {
      status: worst.status,
      causeText,
      focusCorridorId: worst.id,
    };
  }

  return {
    status: 'clear',
    causeText: null,
    focusCorridorId: null,
  };
}

async function resolvePointCoordinates(
  field: PlaceFieldValue
): Promise<RoutePoint> {
  const name = field.text.trim();
  if (field.lat !== null && field.lng !== null) {
    return { name, lat: field.lat, lng: field.lng };
  }

  try {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 2500);
    const res = await fetch(
      `/api/places-search?q=${encodeURIComponent(name)}`,
      { signal: controller.signal }
    );
    window.clearTimeout(timeoutId);
    if (res.ok) {
      const data = (await res.json()) as { places?: PlaceSuggestion[] };
      const top = data.places?.[0];
      if (top && Number.isFinite(top.lat) && Number.isFinite(top.lng)) {
        return { name, lat: top.lat, lng: top.lng };
      }
    }
  } catch {
    // Allow saving typed route name directly even if geocoding times out
  }

  return { name, lat: null, lng: null };
}

interface SavedRushHourRoutesCardProps {
  isPro: boolean;
  onOpenProModal: () => void;
  corridors: Corridor[];
  userLocation: UserCoordinates | null;
  nearestLocationName?: string | null;
  onRequestLocation: () => void;
  savedRoutes: SavedRushHourRoute[];
  savingRoute: boolean;
  onSaveRoute: (payload: {
    origin: RoutePoint;
    destination: RoutePoint;
  }) => Promise<boolean>;
  onDeleteRoute: (id: string) => Promise<void>;
  onFocusCorridor: (corridorId: string) => void;
}

export function SavedRushHourRoutesCard({
  isPro,
  onOpenProModal,
  corridors,
  userLocation,
  nearestLocationName,
  onRequestLocation,
  savedRoutes,
  savingRoute,
  onSaveRoute,
  onDeleteRoute,
  onFocusCorridor,
}: SavedRushHourRoutesCardProps) {
  const [originField, setOriginField] = useState<PlaceFieldValue>({
    text: '',
    lat: null,
    lng: null,
  });
  const [destinationField, setDestinationField] = useState<PlaceFieldValue>({
    text: '',
    lat: null,
    lng: null,
  });
  const [resolving, setResolving] = useState(false);

  const corridorMap = useMemo(
    () => new Map(corridors.map((c) => [c.id, c])),
    [corridors]
  );

  const handleUseCurrentLocation = () => {
    if (!userLocation) {
      onRequestLocation();
      return;
    }
    const label =
      userLocation.label ||
      (nearestLocationName ? `Near ${nearestLocationName}` : 'Current Location');
    setOriginField({
      text: label,
      lat: userLocation.lat,
      lng: userLocation.lng,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!originField.text.trim() || !destinationField.text.trim()) return;

    setResolving(true);
    try {
      const [origin, destination] = await Promise.all([
        resolvePointCoordinates(originField),
        resolvePointCoordinates(destinationField),
      ]);
      const ok = await onSaveRoute({ origin, destination });
      if (ok) {
        setOriginField({ text: '', lat: null, lng: null });
        setDestinationField({ text: '', lat: null, lng: null });
      }
    } finally {
      setResolving(false);
    }
  };

  const isBusy = savingRoute || resolving;
  const canSave =
    originField.text.trim().length > 0 &&
    destinationField.text.trim().length > 0 &&
    !isBusy;

  return (
    <div className="rounded-2xl border border-amber-400/25 bg-[#11151c] p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bookmark className="h-4 w-4 text-amber-300" />
          <h2 className="text-sm font-semibold text-white">
            My Saved Rush-Hour Routes
          </h2>
          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
            <Crown className="h-2.5 w-2.5" />
            Pro
          </span>
        </div>
      </div>

      {!isPro ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#090b0e]/70 p-3">
          <p className="text-xs text-[#9ca3af]">
            Save your daily Kampala commute routes to watch live jams and get
            rush-hour alerts.
          </p>
          <button
            type="button"
            onClick={onOpenProModal}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-[#090b0e] hover:bg-amber-300"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>Go Pro</span>
          </button>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2.5">
            <PlaceAutocompleteInput
              id="saved-route-origin"
              label="From (Start place)"
              placeholder="e.g. Rubaga or Nakulabye"
              value={originField}
              onChange={setOriginField}
              actionSlot={
                <button
                  type="button"
                  onClick={handleUseCurrentLocation}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-[#4ade80] transition hover:bg-white/10"
                >
                  <LocateFixed className="h-3 w-3" />
                  <span>Use Current Location</span>
                </button>
              }
            />

            <PlaceAutocompleteInput
              id="saved-route-destination"
              label="To (Destination)"
              placeholder="e.g. Nakasero or Ntinda"
              value={destinationField}
              onChange={setDestinationField}
            />

            <button
              type="submit"
              disabled={!canSave}
              className="min-h-[40px] w-full rounded-xl bg-[#22c55e] px-3.5 text-xs font-bold text-[#090b0e] transition hover:bg-[#16a34a] disabled:opacity-50"
            >
              {isBusy ? 'Saving…' : 'Save Route'}
            </button>
          </form>

          {savedRoutes.length === 0 ? (
            <p className="text-xs text-[#9ca3af]">
              No saved daily routes yet. Enter a start place and destination
              above to monitor live traffic.
            </p>
          ) : (
            <div className="space-y-2">
              {savedRoutes.map((rt) => {
                const traffic = evaluateSavedRouteTraffic(
                  rt,
                  corridors,
                  corridorMap
                );
                const st = STATUS_META[traffic.status];
                const routeLabel = rt.label || rt.name || 'Saved Route';

                return (
                  <div
                    key={rt.id}
                    className="flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-[#090b0e]/80 px-3 py-2.5"
                  >
                    <button
                      type="button"
                      disabled={!traffic.focusCorridorId}
                      onClick={() => {
                        if (traffic.focusCorridorId) {
                          onFocusCorridor(traffic.focusCorridorId);
                        }
                      }}
                      className="min-w-0 flex-1 text-left disabled:cursor-default"
                    >
                      <p className="truncate text-xs font-semibold text-white">
                        {routeLabel}
                      </p>
                      {traffic.causeText && (
                        <p className="mt-0.5 truncate text-[11px] text-[#f87171]">
                          Cause: {traffic.causeText}
                        </p>
                      )}
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${st.badgeClass}`}
                      >
                        {ROUTE_STATUS_LABELS[traffic.status]}
                      </span>
                      <button
                        type="button"
                        onClick={() => void onDeleteRoute(rt.id)}
                        aria-label={`Delete ${routeLabel}`}
                        title="Delete route"
                        className="rounded-lg p-1 text-[#9ca3af] transition hover:bg-white/10 hover:text-rose-300"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
