'use client';

import {
  Compass,
  LocateFixed,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  X,
} from 'lucide-react';
import * as maplibregl from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { UserCoordinates } from '@/lib/location-traffic';
import { formatDirection, STATUS_META } from '@/lib/status-styles';
import { Corridor } from '@/types/traffic';

const KAMPALA_CENTER: [number, number] = [32.5811, 0.3136]; // [lng, lat]
const VECTOR_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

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

function buildCorridorsGeoJson(
  corridors: Corridor[],
  selectedCorridorId: string | null
): GeoJSON.FeatureCollection<GeoJSON.LineString> {
  return {
    type: 'FeatureCollection',
    features: corridors.map((corridor) => ({
      type: 'Feature',
      id: corridor.id,
      properties: {
        id: corridor.id,
        color: STATUS_META[corridor.status].hex,
        selected: corridor.id === selectedCorridorId ? 1 : 0,
      },
      geometry: {
        type: 'LineString',
        // Convert [lat, lng] -> [lng, lat] for GeoJSON / MapLibre
        coordinates: corridor.coordinates.map(([lat, lng]) => [lng, lat]),
      },
    })),
  };
}

function buildUserGeoJson(
  userLocation: UserCoordinates | null
): GeoJSON.FeatureCollection<GeoJSON.Point> {
  if (!userLocation) {
    return { type: 'FeatureCollection', features: [] };
  }
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Point',
          coordinates: [userLocation.lng, userLocation.lat],
        },
      },
    ],
  };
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
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapLoadedRef = useRef(false);
  const lastCenteredUserRef = useRef<string | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [bearing, setBearing] = useState(0);
  const [activeCardCorridorId, setActiveCardCorridorId] = useState<string | null>(
    null
  );

  const corridorsRef = useRef(corridors);
  const onSelectRef = useRef(onSelectCorridor);

  useEffect(() => {
    corridorsRef.current = corridors;
    onSelectRef.current = onSelectCorridor;
  }, [corridors, onSelectCorridor]);

  const selectedCorridor = useMemo(
    () => corridors.find((c) => c.id === selectedCorridorId) ?? null,
    [corridors, selectedCorridorId]
  );

  const activeCardCorridor = useMemo(
    () => corridors.find((c) => c.id === activeCardCorridorId) ?? null,
    [corridors, activeCardCorridorId]
  );

  // Initialize MapLibre GL map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    maplibregl.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: VECTOR_STYLE_URL,
      center: KAMPALA_CENTER,
      zoom: 12.6,
      minZoom: 10,
      maxZoom: 18,
      pitch: 0,
      bearing: 0,
      dragRotate: true,
      touchPitch: true,
      attributionControl: false,
    });

    map.touchZoomRotate.enable();
    map.touchZoomRotate.enableRotation();

    map.on('rotate', () => {
      setBearing(Math.round(map.getBearing()));
    });

    map.on('load', () => {
      mapLoadedRef.current = true;

      // Remove 3D building extrusion blocks and cluttering building-3d layers when zoomed in
      const style = map.getStyle();
      if (style?.layers) {
        for (const layer of style.layers) {
          if (
            layer.type === 'fill-extrusion' ||
            layer.id.includes('building-3d')
          ) {
            map.setLayoutProperty(layer.id, 'visibility', 'none');
          }
        }
      }

      map.addSource('jamfree-corridors', {
        type: 'geojson',
        data: buildCorridorsGeoJson(corridorsRef.current, null),
      });

      // Dark casing beneath traffic lines so they stand out cleanly on any street
      map.addLayer({
        id: 'jamfree-corridors-casing',
        type: 'line',
        source: 'jamfree-corridors',
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': '#090b0e',
          'line-opacity': 0.78,
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            11,
            ['case', ['==', ['get', 'selected'], 1], 8, 5.5],
            16,
            ['case', ['==', ['get', 'selected'], 1], 14, 10],
          ],
        },
      });

      map.addLayer({
        id: 'jamfree-corridors-line',
        type: 'line',
        source: 'jamfree-corridors',
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': ['get', 'color'],
          'line-opacity': 0.95,
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            11,
            ['case', ['==', ['get', 'selected'], 1], 5.5, 3.5],
            16,
            ['case', ['==', ['get', 'selected'], 1], 10, 7],
          ],
        },
      });

      map.addSource('jamfree-user', {
        type: 'geojson',
        data: buildUserGeoJson(null),
      });

      map.addLayer({
        id: 'jamfree-user-halo',
        type: 'circle',
        source: 'jamfree-user',
        paint: {
          'circle-radius': 18,
          'circle-color': '#38bdf8',
          'circle-opacity': 0.22,
        },
      });

      map.addLayer({
        id: 'jamfree-user-dot',
        type: 'circle',
        source: 'jamfree-user',
        paint: {
          'circle-radius': 7,
          'circle-color': '#0284c7',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff',
        },
      });

      map.on('mouseenter', 'jamfree-corridors-line', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'jamfree-corridors-line', () => {
        map.getCanvas().style.cursor = '';
      });

      map.on('click', 'jamfree-corridors-line', (e) => {
        const featureId = e.features?.[0]?.properties?.id as string | undefined;
        if (!featureId) return;
        const found = corridorsRef.current.find((c) => c.id === featureId);
        if (found) {
          setActiveCardCorridorId(found.id);
          onSelectRef.current(found);
        }
      });
    });

    mapRef.current = map;

    return () => {
      mapLoadedRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update corridor GeoJSON whenever status or selection changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    const src = map.getSource('jamfree-corridors') as
      | maplibregl.GeoJSONSource
      | undefined;
    src?.setData(buildCorridorsGeoJson(corridors, selectedCorridorId));
  }, [corridors, selectedCorridorId]);

  // Update user location dot
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    const src = map.getSource('jamfree-user') as
      | maplibregl.GeoJSONSource
      | undefined;
    src?.setData(buildUserGeoJson(userLocation));
  }, [userLocation]);

  // Resize map smoothly on layout or fullscreen changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const raf = window.requestAnimationFrame(() => map.resize());
    const timer = window.setTimeout(() => map.resize(), 180);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [layoutKey, isFullscreen]);

  // Fly to selected corridor
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedCorridor) return;
    const [lat, lng] = selectedCorridor.center;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    map.flyTo({ center: [lng, lat], zoom: 14.2, duration: 650 });
  }, [selectedCorridor]);

  // Fly to user location on first acquisition
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !userLocation) return;
    const key = `${userLocation.lat.toFixed(4)},${userLocation.lng.toFixed(4)}`;
    if (lastCenteredUserRef.current === key) return;
    lastCenteredUserRef.current = key;
    map.flyTo({
      center: [userLocation.lng, userLocation.lat],
      zoom: 14.5,
      duration: 700,
    });
  }, [userLocation]);

  // Sync Escape key / browser fullscreen exit
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && isFullscreen) {
        // Keep CSS fullscreen only if user didn't press Esc from native FS
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen]);

  const toggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => {
      const next = !prev;
      if (next && wrapperRef.current?.requestFullscreen) {
        wrapperRef.current.requestFullscreen().catch(() => {
          // CSS fixed inset-0 fallback already active
        });
      } else if (!next && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      return next;
    });
  }, []);

  const handleLocateClick = () => {
    if (userLocation && mapRef.current) {
      mapRef.current.flyTo({
        center: [userLocation.lng, userLocation.lat],
        zoom: 14.5,
        duration: 600,
      });
    }
    onRequestLocation();
  };

  const rotateBy = (deltaDeg: number) => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ bearing: map.getBearing() + deltaDeg, duration: 300 });
  };

  const resetNorth = () => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ bearing: 0, pitch: 0, duration: 350 });
  };

  return (
    <div
      ref={wrapperRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-[950] h-[100dvh] w-screen overflow-hidden bg-[#141921]'
          : 'relative h-full w-full overflow-hidden bg-[#141921]'
      }
    >
      <div ref={mapContainerRef} className="h-full w-full" />

      {/* Top-left floating Live Traffic pill */}
      <div className="pointer-events-none absolute left-2.5 top-2.5 z-[400] flex items-center gap-2 rounded-xl border border-white/15 bg-[#0e1218]/90 px-2.5 py-1.5 shadow-lg backdrop-blur-md">
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#22c55e]" />
        <div className="leading-tight">
          <p className="text-[11px] font-semibold text-white">Live Traffic</p>
          <p className="text-[10px] text-[#9ca3af]">{lastUpdatedLabel}</p>
        </div>
      </div>

      {/* Top-right floating Legend + Fullscreen button */}
      <div className="absolute right-2.5 top-2.5 z-[400] flex items-center gap-2">
        <div className="pointer-events-none hidden items-center gap-2.5 rounded-full border border-white/15 bg-[#0e1218]/90 px-3 py-1.5 text-[11px] font-medium text-[#e5e7eb] shadow-lg backdrop-blur-md sm:flex">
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

        <button
          type="button"
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? 'Exit full screen map' : 'View map in full screen'}
          title={isFullscreen ? 'Exit full screen' : 'Full screen map'}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-[#0e1218]/90 text-[#e5e7eb] shadow-lg backdrop-blur-md transition hover:bg-[#171c25] hover:text-white"
        >
          {isFullscreen ? (
            <Minimize2 className="h-4 w-4 text-[#4ade80]" />
          ) : (
            <Maximize2 className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Bottom-left Rotate & Zoom controls */}
      <div className="absolute bottom-3 left-2.5 z-[400] flex items-end gap-1.5">
        {(!compactControls || isFullscreen) && (
          <div className="flex flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0e1218]/90 shadow-lg backdrop-blur-md">
            <button
              type="button"
              onClick={() => mapRef.current?.zoomIn({ duration: 220 })}
              aria-label="Zoom in"
              className="flex h-9 w-9 items-center justify-center border-b border-white/10 text-[#e5e7eb] transition hover:bg-white/10"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => mapRef.current?.zoomOut({ duration: 220 })}
              aria-label="Zoom out"
              className="flex h-9 w-9 items-center justify-center text-[#e5e7eb] transition hover:bg-white/10"
            >
              <Minus className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Rotation & Compass controls */}
        <div className="flex items-center overflow-hidden rounded-xl border border-white/15 bg-[#0e1218]/90 shadow-lg backdrop-blur-md">
          <button
            type="button"
            onClick={() => rotateBy(-45)}
            aria-label="Rotate map left"
            title="Rotate left"
            className="flex h-9 w-9 items-center justify-center border-r border-white/10 text-[#e5e7eb] transition hover:bg-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={resetNorth}
            aria-label="Reset map north"
            title="Reset North"
            className="flex h-9 items-center gap-1 px-2 text-[11px] font-semibold text-[#e5e7eb] transition hover:bg-white/10"
          >
            <Compass
              className="h-3.5 w-3.5 text-[#4ade80] transition-transform"
              style={{ transform: `rotate(${-bearing}deg)` }}
            />
            {bearing !== 0 && <span>{bearing}°</span>}
          </button>
          <button
            type="button"
            onClick={() => rotateBy(45)}
            aria-label="Rotate map right"
            title="Rotate right"
            className="flex h-9 w-9 items-center justify-center border-l border-white/10 text-[#e5e7eb] transition hover:bg-white/10"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom-right GPS Locate button */}
      <button
        type="button"
        onClick={handleLocateClick}
        aria-label="Use my location for traffic"
        title="Tell me traffic near my location"
        className={`absolute bottom-3 right-2.5 z-[400] flex h-10 w-10 items-center justify-center rounded-full border shadow-lg backdrop-blur-md transition ${
          userLocation
            ? 'border-[#22c55e]/60 bg-[#0e1218]/95 text-[#4ade80]'
            : 'border-white/15 bg-[#0e1218]/90 text-[#e5e7eb] hover:bg-[#171c25]'
        }`}
      >
        <LocateFixed
          className={`h-4 w-4 ${locating ? 'animate-spin text-[#4ade80]' : ''}`}
        />
      </button>

      {/* Floating Road Info Card when a road line is clicked */}
      {activeCardCorridor && (
        <div className="absolute bottom-14 left-1/2 z-[410] w-[calc(100%-1.5rem)] max-w-xs -translate-x-1/2 rounded-2xl border border-white/15 bg-[#11151c]/95 p-3 shadow-2xl backdrop-blur-md">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="truncate text-sm font-semibold text-white">
                  {activeCardCorridor.name}
                </h3>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    STATUS_META[activeCardCorridor.status].badgeClass
                  }`}
                >
                  {STATUS_META[activeCardCorridor.status].label}
                </span>
              </div>
              <p className="truncate text-xs text-[#9ca3af]">
                {activeCardCorridor.segment}
              </p>
              <p className="mt-0.5 text-[11px] text-[#6b7280]">
                {formatDirection(activeCardCorridor.direction)}
                {activeCardCorridor.cause ? ` • ${activeCardCorridor.cause}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveCardCorridorId(null)}
              aria-label="Close road info"
              className="rounded-lg p-1 text-[#9ca3af] hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => onReportCorridor(activeCardCorridor)}
            className="mt-2.5 min-h-[36px] w-full rounded-xl bg-[#22c55e] px-3 py-1.5 text-xs font-semibold text-[#090b0e] transition hover:bg-[#16a34a]"
          >
            Update Status
          </button>
        </div>
      )}
    </div>
  );
}
