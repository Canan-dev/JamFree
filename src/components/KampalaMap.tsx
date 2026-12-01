'use client';

import { LocateFixed, Minus, Plus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import {
  Circle,
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from 'react-leaflet';
import type { Map as LeafletMap } from 'leaflet';
import { UserCoordinates } from '@/lib/location-traffic';
import { formatDirection, STATUS_META } from '@/lib/status-styles';
import { Corridor } from '@/types/traffic';

const KAMPALA_CENTER: [number, number] = [0.3136, 32.5811];

interface KampalaMapProps {
  corridors: Corridor[];
  selectedCorridorId: string | null;
  userLocation: UserCoordinates | null;
  locating: boolean;
  lastUpdatedLabel: string;
  onSelectCorridor: (corridor: Corridor) => void;
  onReportCorridor: (corridor: Corridor) => void;
  onRequestLocation: () => void;
  layoutKey?: string | boolean;
  compactControls?: boolean;
}

function MapController({
  selectedCorridor,
  userLocation,
  layoutKey,
  onMapReady,
}: {
  selectedCorridor: Corridor | null;
  userLocation: UserCoordinates | null;
  layoutKey?: string | boolean;
  onMapReady: (map: LeafletMap) => void;
}) {
  const map = useMap();
  const lastCenteredUserRef = useRef<string | null>(null);

  useEffect(() => {
    onMapReady(map);
  }, [map, onMapReady]);

  useEffect(() => {
    const container = map.getContainer();
    const invalidate = () => map.invalidateSize({ animate: false });

    const raf = window.requestAnimationFrame(invalidate);
    const timer = window.setTimeout(invalidate, 200);

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => invalidate())
        : null;
    observer?.observe(container);

    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      observer?.disconnect();
    };
  }, [map, layoutKey]);

  useEffect(() => {
    if (!selectedCorridor) return;
    const container = map.getContainer();
    if (container.clientWidth === 0 || container.clientHeight === 0) return;
    const [lat, lng] = selectedCorridor.center;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    map.invalidateSize({ animate: false });
    map.flyTo([lat, lng], 14, { duration: 0.65 });
  }, [map, selectedCorridor, layoutKey]);

  useEffect(() => {
    if (!userLocation) return;
    const key = `${userLocation.lat.toFixed(4)},${userLocation.lng.toFixed(4)}`;
    if (lastCenteredUserRef.current === key) return;
    lastCenteredUserRef.current = key;

    const container = map.getContainer();
    if (container.clientWidth === 0 || container.clientHeight === 0) return;
    map.flyTo([userLocation.lat, userLocation.lng], 14, { duration: 0.7 });
  }, [map, userLocation]);

  return null;
}

export default function KampalaMap({
  corridors,
  selectedCorridorId,
  userLocation,
  locating,
  lastUpdatedLabel,
  onSelectCorridor,
  onReportCorridor,
  onRequestLocation,
  layoutKey,
  compactControls = false,
}: KampalaMapProps) {
  const mapRef = useRef<LeafletMap | null>(null);
  const selectedCorridor =
    corridors.find((c) => c.id === selectedCorridorId) ?? null;

  const handleLocateClick = () => {
    if (userLocation && mapRef.current) {
      mapRef.current.flyTo([userLocation.lat, userLocation.lng], 14, {
        duration: 0.6,
      });
    }
    onRequestLocation();
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#141921]">
      <MapContainer
        center={KAMPALA_CENTER}
        zoom={13}
        zoomControl={false}
        scrollWheelZoom
        className="h-full w-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapController
          selectedCorridor={selectedCorridor}
          userLocation={userLocation}
          layoutKey={layoutKey}
          onMapReady={(m) => {
            mapRef.current = m;
          }}
        />

        {corridors.map((corridor) => {
          const meta = STATUS_META[corridor.status];
          const isSelected = corridor.id === selectedCorridorId;

          return (
            <Polyline
              key={corridor.id}
              positions={corridor.coordinates}
              pathOptions={{
                color: meta.hex,
                weight: isSelected ? 9 : 6,
                opacity: isSelected ? 1 : 0.88,
              }}
              eventHandlers={{
                click: () => onSelectCorridor(corridor),
              }}
            >
              <Popup>
                <div className="min-w-[190px] space-y-1.5 text-[#f3f4f6]">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-sm font-semibold">
                      {corridor.name}
                    </strong>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                  </div>
                  <p className="text-xs text-[#d1d5db]">{corridor.segment}</p>
                  <p className="text-[11px] text-[#9ca3af]">
                    {formatDirection(corridor.direction)}
                    {corridor.cause ? ` • ${corridor.cause}` : ''}
                  </p>
                  <button
                    type="button"
                    onClick={() => onReportCorridor(corridor)}
                    className="mt-1 min-h-[38px] w-full rounded-lg bg-[#22c55e] px-3 py-1.5 text-xs font-semibold text-[#090b0e] hover:bg-[#16a34a]"
                  >
                    Update Status
                  </button>
                </div>
              </Popup>
            </Polyline>
          );
        })}

        {userLocation && (
          <>
            <Circle
              center={[userLocation.lat, userLocation.lng]}
              radius={Math.min(userLocation.accuracy ?? 140, 350)}
              pathOptions={{
                color: '#38bdf8',
                fillColor: '#38bdf8',
                fillOpacity: 0.14,
                weight: 1,
              }}
            />
            <CircleMarker
              center={[userLocation.lat, userLocation.lng]}
              radius={8}
              pathOptions={{
                color: '#ffffff',
                weight: 2.5,
                fillColor: '#0284c7',
                fillOpacity: 1,
              }}
            >
              <Popup>
                <div className="text-xs text-[#f3f4f6]">
                  <p className="font-semibold">
                    {userLocation.isSimulated
                      ? `Demo Location: ${userLocation.label}`
                      : 'Your Current Location'}
                  </p>
                </div>
              </Popup>
            </CircleMarker>
          </>
        )}
      </MapContainer>

      {/* Top-left floating Live Traffic pill (matches mockup) */}
      <div className="pointer-events-none absolute left-2.5 top-2.5 z-[400] flex items-center gap-2 rounded-xl border border-white/15 bg-[#0e1218]/88 px-2.5 py-1.5 shadow-lg backdrop-blur-md">
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#22c55e]" />
        <div className="leading-tight">
          <p className="text-[11px] font-semibold text-white">Live Traffic</p>
          <p className="text-[10px] text-[#9ca3af]">{lastUpdatedLabel}</p>
        </div>
      </div>

      {/* Top-right floating Legend pill (matches mockup) */}
      <div className="pointer-events-none absolute right-2.5 top-2.5 z-[400] flex items-center gap-2.5 rounded-full border border-white/15 bg-[#0e1218]/88 px-3 py-1.5 text-[11px] font-medium text-[#e5e7eb] shadow-lg backdrop-blur-md">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#22c55e]" />
          Clear
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#f59e0b]" />
          Slow
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#ef4444]" />
          Jammed
        </span>
      </div>

      {/* Zoom & Locate controls */}
      <div
        className={`absolute z-[400] flex flex-col gap-1.5 ${
          compactControls ? 'bottom-2.5 right-2.5' : 'bottom-3 left-3'
        }`}
      >
        {!compactControls && (
          <div className="flex flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0e1218]/90 shadow-lg backdrop-blur-md">
            <button
              type="button"
              onClick={() => mapRef.current?.zoomIn()}
              aria-label="Zoom in"
              className="flex h-9 w-9 items-center justify-center border-b border-white/10 text-[#e5e7eb] transition hover:bg-white/10"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => mapRef.current?.zoomOut()}
              aria-label="Zoom out"
              className="flex h-9 w-9 items-center justify-center text-[#e5e7eb] transition hover:bg-white/10"
            >
              <Minus className="h-4 w-4" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={handleLocateClick}
          aria-label="Use my location for traffic"
          title="Tell me traffic near my location"
          className={`flex h-10 w-10 items-center justify-center rounded-full border shadow-lg backdrop-blur-md transition ${
            userLocation
              ? 'border-[#22c55e]/60 bg-[#0e1218]/95 text-[#4ade80]'
              : 'border-white/15 bg-[#0e1218]/90 text-[#e5e7eb] hover:bg-[#171c25]'
          }`}
        >
          <LocateFixed
            className={`h-4 w-4 ${locating ? 'animate-spin text-[#4ade80]' : ''}`}
          />
        </button>
      </div>
    </div>
  );
}
