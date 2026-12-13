'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Crown,
  Gauge,
  Navigation,
  Route,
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
  onDismissArrival: () => void;
  onSpeakBriefing: () => void;
  onOpenProModal: () => void;
  onFocusCorridor: (id: string) => void;
}

export function DriverModeHud({
  isPro,
  driverModeEnabled,
  coords,
  locationSummary,
  routeAnalysis,
  arrivedBanner,
  onDismissArrival,
  onSpeakBriefing,
  onOpenProModal,
  onFocusCorridor,
}: DriverModeHudProps) {
  const speedKmh =
    coords?.speed != null && Number.isFinite(coords.speed) && coords.speed >= 0
      ? Math.round(coords.speed * 3.6)
      : 0;

  const nearestCorridor = locationSummary?.nearest.corridor ?? null;
  const nearestMeta = nearestCorridor ? STATUS_META[nearestCorridor.status] : null;
  const isSlowOrJammed =
    nearestCorridor?.status === 'slow' ||
    nearestCorridor?.status === 'jammed' ||
    Boolean(routeAnalysis?.hasJam);

  const nearbyJammed =
    locationSummary?.nearbyCorridors
      .filter((item) => item.corridor.status === 'jammed')
      .slice(0, 2) ?? [];
  const nearbyClear =
    locationSummary?.nearbyCorridors
      .filter((item) => item.corridor.status === 'clear')
      .slice(0, 2) ?? [];

  const activeCause =
    nearestCorridor?.cause ||
    locationSummary?.nearbyIssues.find((i) => i.corridor.cause)?.corridor.cause ||
    null;

  const proBypass =
    routeAnalysis?.alternativeRoads[0]?.corridor ??
    locationSummary?.freeRoads[0]?.corridor ??
    null;

  return (
    <div className="z-20 shrink-0 space-y-2 border-b border-white/10 bg-[#0b0e14]/90 px-3 py-2.5 backdrop-blur-xl md:px-5">
      {/* Sleek Liquid Glass Arrival Card (Pro automatic arrival <= 45m) */}
      {arrivedBanner && (
        <div
          className="ios-liquid-glass flex items-center justify-between gap-3 rounded-2xl border border-emerald-400/45 bg-emerald-500/20 px-3.5 py-2.5 text-white shadow-[0_10px_28px_rgba(16,185,129,0.25)]"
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
                Route tracking ended cleanly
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

      {/* Main iOS Liquid Glass Driver HUD: Live Speedometer + Current Road + Flow Badge */}
      {driverModeEnabled && (
        <>
          <div className="ios-liquid-glass flex items-center justify-between gap-2.5 rounded-2xl border border-white/15 px-3 py-2 text-white shadow-lg">
        <div className="flex min-w-0 items-center gap-2.5">
          {/* Live Speedometer */}
          <div className="flex shrink-0 items-baseline gap-1 rounded-xl border border-white/15 bg-[#090b0e]/85 px-2.5 py-1.5">
            <Gauge className="mr-0.5 h-3.5 w-3.5 self-center text-[#38bdf8]" />
            <span className="font-mono text-base font-extrabold tabular-nums leading-none text-white">
              {speedKmh}
            </span>
            <span className="text-[10px] font-semibold text-[#9ca3af]">
              km/h
            </span>
          </div>

          {/* Current Road Name & Status Badge */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-xs font-bold text-white">
                {nearestCorridor
                  ? nearestCorridor.name
                  : coords
                    ? 'Kampala Road Network'
                    : 'Waiting for GPS…'}
              </span>
              {nearestMeta && (
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${nearestMeta.badgeClass}`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${nearestMeta.dotClass}`}
                  />
                  {nearestMeta.label}
                </span>
              )}
            </div>

            {/* Pro: Active Destination Live ETA Countdown + Specific Incident Cause */}
            {isPro && routeAnalysis && !routeAnalysis.arrived ? (
              <div className="mt-0.5 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#d1d5db]">
                  <span className="inline-flex items-center gap-1 font-bold text-[#4ade80]">
                    <Clock className="h-3 w-3" />
                    {formatEtaDuration(routeAnalysis.etaMinutes)}
                  </span>
                  <span className="text-[#6b7280]">•</span>
                  <span className="font-medium text-white">
                    {formatRemainingDistance(routeAnalysis.roadDistanceKm)}
                  </span>
                  <span className="text-[#6b7280]">•</span>
                  <span className="text-[#9ca3af]">
                    {routeAnalysis.arrivalTimeLabel}
                  </span>
                  <span className="hidden truncate text-[#9ca3af] sm:inline">
                    → {routeAnalysis.destination.name}
                  </span>
                </div>
                {activeCause && (
                  <div className="flex items-center gap-1.5 text-[10px] text-amber-200">
                    <AlertTriangle className="h-3 w-3 shrink-0 text-amber-400" />
                    <span className="truncate">
                      Cause: <strong className="text-white">{activeCause}</strong>
                    </span>
                  </div>
                )}
              </div>
            ) : isPro && activeCause ? (
              <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-amber-200">
                <AlertTriangle className="h-3 w-3 shrink-0 text-amber-400" />
                <span className="truncate">
                  Cause: <strong className="text-white">{activeCause}</strong>
                </span>
              </div>
            ) : (
              <p className="mt-0.5 truncate text-[10px] text-[#9ca3af]">
                {nearestCorridor
                  ? nearestCorridor.segment
                  : 'Hands-free GPS speed & road flow'}
              </p>
            )}
          </div>
        </div>

        {/* Hands-Free Speak Button */}
        <button
          type="button"
          onClick={onSpeakBriefing}
          className="ios-liquid-glass-btn inline-flex shrink-0 items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/20"
        >
          <Volume2 className="h-3.5 w-3.5 text-[#4ade80]" />
          <span>Speak</span>
        </button>
      </div>

      {/* Nearby Clear vs. Jammed Roads Strip */}
      {(nearbyJammed.length > 0 || nearbyClear.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
          {nearbyJammed.map((item) => (
            <button
              key={`jam-${item.corridor.id}`}
              type="button"
              onClick={() => onFocusCorridor(item.corridor.id)}
              className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 font-semibold text-rose-200 transition hover:bg-rose-500/25"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
              <span>Jammed: {item.corridor.name}</span>
              {isPro && item.corridor.cause && (
                <span className="text-rose-100/80">({item.corridor.cause})</span>
              )}
            </button>
          ))}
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
        </div>
      )}

      {/* Free User Teaser Pill when hitting Slow or Jammed road */}
      {!isPro && isSlowOrJammed && (
        <button
          type="button"
          onClick={onOpenProModal}
          className="liquid-glass-pill flex w-full items-center justify-between gap-2 rounded-full border border-amber-400/45 bg-amber-500/15 px-3 py-1.5 text-left text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/25"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span className="truncate">
              Faster bypass detour available • Unlock with Pro (Starts at UGX
              1,000)
            </span>
          </span>
          <Navigation className="h-3 w-3 shrink-0 text-amber-300" />
        </button>
      )}

      {/* Pro User: Live Smart Bypass Detour Pill when hitting traffic */}
      {isPro && isSlowOrJammed && proBypass && (
        <button
          type="button"
          onClick={() => onFocusCorridor(proBypass.id)}
          className="liquid-glass-pill flex w-full items-center justify-between gap-2 rounded-full border border-[#0A84FF]/45 bg-[#0A84FF]/15 px-3 py-1.5 text-left text-[11px] font-semibold text-[#bfdbfe] transition hover:bg-[#0A84FF]/25"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <Route className="h-3.5 w-3.5 shrink-0 text-[#38bdf8]" />
            <span className="truncate">
              Smart Bypass: Pass via <strong className="text-white">{proBypass.name}</strong> ({proBypass.status === 'clear' ? 'Clear' : 'Faster flow'})
            </span>
          </span>
          <span className="shrink-0 text-[10px] font-bold text-[#38bdf8]">
            View
          </span>
        </button>
      )}
        </>
      )}
    </div>
  );
}
