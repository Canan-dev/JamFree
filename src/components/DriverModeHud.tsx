'use client';

import {
  CheckCircle2,
  Clock,
  Gauge,
  Volume2,
  X,
} from 'lucide-react';
import { LocationTrafficSummary, UserCoordinates } from '@/lib/location-traffic';
import {
  DestinationRouteAnalysis,
  formatEtaDuration,
  formatRemainingDistance,
} from '@/lib/route-planner';
import { STATUS_META } from '@/lib/status-styles';

interface DriverModeHudProps {
  isPro: boolean;
  driverModeEnabled: boolean;
  coords: UserCoordinates | null;
  locationSummary: LocationTrafficSummary | null;
  routeAnalysis: DestinationRouteAnalysis | null;
  arrivedBanner: { name: string } | null;
  className?: string;
  onDismissArrival: () => void;
  onSpeakBriefing: () => void;
  onEndRoute?: () => void;
  onOpenProModal?: () => void;
  onFocusCorridor: (id: string) => void;
}

export function DriverModeHud({
  isPro,
  driverModeEnabled,
  coords,
  locationSummary,
  routeAnalysis,
  arrivedBanner,
  className = '',
  onDismissArrival,
  onSpeakBriefing,
  onEndRoute,
  onFocusCorridor,
}: DriverModeHudProps) {
  const speedKmh =
    coords?.speed != null && Number.isFinite(coords.speed) && coords.speed >= 0
      ? Math.round(coords.speed * 3.6)
      : 0;

  const nearestCorridor = locationSummary?.nearest.corridor ?? null;
  const nearestMeta = nearestCorridor ? STATUS_META[nearestCorridor.status] : null;

  const nearbyJammed =
    locationSummary?.nearbyCorridors
      .filter((item) => item.corridor.status === 'jammed')
      .slice(0, 2) ?? [];
  const nearbyClear =
    locationSummary?.nearbyCorridors
      .filter((item) => item.corridor.status === 'clear')
      .slice(0, 2) ?? [];

  return (
    <div
      className={`pointer-events-none absolute top-3 left-3 right-14 md:right-[235px] z-30 space-y-1.5 ${className}`}
    >
      {/* Sleek Liquid Glass Arrival Toast (<= 60m) */}
      {arrivedBanner && (
        <div
          className="ios-liquid-glass pointer-events-auto flex items-center justify-between gap-3 rounded-2xl border border-emerald-400/60 bg-emerald-950/90 px-3.5 py-2 text-white shadow-[0_10px_28px_rgba(16,185,129,0.3)]"
          role="status"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-400/25 text-emerald-300">
              <CheckCircle2 className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-emerald-100">
                You have arrived at {arrivedBanner.name}!
              </p>
              <p className="text-[10px] text-emerald-200/80">
                Route cleared automatically
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismissArrival}
            aria-label="Dismiss arrival alert"
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-400 px-2.5 py-1.5 text-[11px] font-bold text-[#090b0e] transition hover:bg-emerald-300"
          >
            <span>Done</span>
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Compact 1-Tap End Route Pill */}
      {routeAnalysis && !routeAnalysis.arrived && onEndRoute && (
        <div className="ios-liquid-glass pointer-events-auto inline-flex max-w-full items-center justify-between gap-2.5 rounded-2xl border border-white/15 bg-[#0B101B]/85 px-3 py-1.5 text-white shadow-lg backdrop-blur-xl">
          <div className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-white">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#38bdf8]" />
            <span className="truncate">
              To {routeAnalysis.destination.name} •{' '}
              {formatEtaDuration(routeAnalysis.etaMinutes)} (
              {formatRemainingDistance(routeAnalysis.roadDistanceKm)})
            </span>
          </div>
          <button
            type="button"
            onClick={onEndRoute}
            className="shrink-0 rounded-xl border border-rose-500/40 bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/30"
          >
            End Route ✕
          </button>
        </div>
      )}

      {/* Single Sleek Liquid Glass Driver Mode Row */}
      {driverModeEnabled && (
        <div className="ios-liquid-glass pointer-events-auto flex min-h-[44px] items-center justify-between gap-1.5 rounded-2xl border border-white/15 bg-[#0B101B]/85 px-2.5 py-1.5 text-white shadow-lg backdrop-blur-xl sm:gap-2 sm:px-3">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
            {/* Live Speedometer */}
            <div className="flex shrink-0 items-baseline gap-0.5 rounded-xl border border-white/20 bg-[#090b0e]/85 px-1.5 py-1 sm:gap-1 sm:px-2">
              <Gauge className="mr-0.5 h-3.5 w-3.5 self-center text-[#38bdf8]" />
              <span className="font-mono text-sm font-extrabold tabular-nums leading-none text-white">
                {speedKmh}
              </span>
              <span className="text-[10px] font-semibold text-[#cbd5e1]">
                km/h
              </span>
            </div>

            {/* Current Road Name + Status Badge + Inline ETA */}
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <span className="min-w-0 truncate text-xs font-bold text-white">
                {nearestCorridor
                  ? nearestCorridor.name
                  : coords
                    ? 'Kampala Network'
                    : 'Waiting for GPS…'}
              </span>
              {nearestMeta && (
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-bold ${nearestMeta.badgeClass}`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${nearestMeta.dotClass}`}
                  />
                  {nearestMeta.label}
                </span>
              )}
              {isPro && routeAnalysis && !routeAnalysis.arrived && (
                <span className="hidden shrink-0 items-center gap-1 text-[11px] font-semibold text-[#4ade80] sm:inline-flex">
                  <Clock className="h-3 w-3" />
                  {formatEtaDuration(routeAnalysis.etaMinutes)} •{' '}
                  {formatRemainingDistance(routeAnalysis.roadDistanceKm)}
                </span>
              )}
            </div>
          </div>

          {/* Clear-Corridor Chips (Desktop >= lg) */}
          {(nearbyClear.length > 0 || nearbyJammed.length > 0) && (
            <div className="hidden shrink-0 items-center gap-1.5 text-[10px] lg:flex">
              {nearbyClear.map((item) => (
                <button
                  key={`clr-${item.corridor.id}`}
                  type="button"
                  onClick={() => onFocusCorridor(item.corridor.id)}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  <span>Clear: {item.corridor.name}</span>
                </button>
              ))}
              {nearbyJammed.slice(0, 1).map((item) => (
                <button
                  key={`jam-${item.corridor.id}`}
                  type="button"
                  onClick={() => onFocusCorridor(item.corridor.id)}
                  className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 font-semibold text-rose-200 transition hover:bg-rose-500/25"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                  <span>Jammed: {item.corridor.name}</span>
                </button>
              ))}
            </div>
          )}

          {/* Compact Speak Button */}
          <button
            type="button"
            onClick={onSpeakBriefing}
            className="ios-liquid-glass-btn inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-white/25 bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25"
          >
            <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#4ade80]" />
            <span>Speak</span>
          </button>
        </div>
      )}
    </div>
  );
}
