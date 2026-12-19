'use client';

import {
  Compass,
  Crown,
  Globe,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Navigation,
  Plus,
  X,
} from 'lucide-react';
import * as maplibregl from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapFallbackCard } from '@/components/MapErrorBoundary';
import { UserCoordinates } from '@/lib/location-traffic';
import { CAUSE_META, CLEAR_CAUSE_META, formatDirection, STATUS_META } from '@/lib/status-styles';
import { Corridor } from '@/types/traffic';

function isWebGLSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (!window.WebGLRenderingContext) return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      canvas.getContext('webgl2') ||
        canvas.getContext('webgl') ||
        canvas.getContext('experimental-webgl')
    );
  } catch {
    return false;
  }
}

const KAMPALA_CENTER: [number, number] = [32.5825, 0.3476]; // [lng, lat]
const VECTOR_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

interface NearbyPlace {
  id: string;
  name: string;
  typeLabel: string;
  category: 'hospital' | 'school' | 'fuel' | 'shop' | 'worship' | 'landmark';
  lat: number;
  lng: number;
}

const POI_COLORS: Record<NearbyPlace['category'], string> = {
  hospital: '#ef4444',
  school: '#3b82f6',
  fuel: '#f59e0b',
  shop: '#10b981',
  worship: '#8b5cf6',
  landmark: '#475569',
};

function buildPlacesGeoJson(
  places: NearbyPlace[]
): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: 'FeatureCollection',
    features: places.map((place) => ({
      type: 'Feature',
      properties: {
        id: place.id,
        name: place.name,
        typeLabel: place.typeLabel,
        labelText: `${place.name}\n${place.typeLabel}`,
        category: place.category,
        color: POI_COLORS[place.category],
      },
      geometry: {
        type: 'Point',
        coordinates: [place.lng, place.lat],
      },
    })),
  };
}

interface MapDestination {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

interface KampalaMapProps {
  corridors: Corridor[];
  selectedCorridorId: string | null;
  userLocation: UserCoordinates | null;
  locating: boolean;
  locationError?: string | null;
  destination?: MapDestination | null;
  routeOrigin?: { lat: number; lng: number } | null;
  routeCoordinates?: [number, number][] | null;
  alternativeRoutes?: [number, number][][] | null;
  followUser?: boolean;
  onSelectCorridor: (corridor: Corridor) => void;
  onRequestLocation: () => void;
  onPickLocation?: (lat: number, lng: number) => void;
  pickingLocation?: boolean;
  onCancelPickLocation?: () => void;
  layoutKey?: string | boolean;
  compactControls?: boolean;
  isPro?: boolean;
  onOpenProModal?: () => void;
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

function normalizeRouteCoords(
  coords?: [number, number][] | null
): [number, number][] {
  if (!coords || coords.length < 2) return [];
  return coords
    .filter(
      (pt): pt is [number, number] =>
        Array.isArray(pt) &&
        pt.length >= 2 &&
        Number.isFinite(pt[0]) &&
        Number.isFinite(pt[1])
    )
    .map(([a, b]) => {
      // Defensive check: Kampala lat (~0.3) vs lng (~32.5)
      if (Math.abs(a) < 10 && Math.abs(b) > 20) {
        return [b, a] as [number, number];
      }
      return [a, b] as [number, number];
    });
}

function buildRouteGeoJson(
  routeCoordinates?: [number, number][] | null
): GeoJSON.FeatureCollection<GeoJSON.LineString> {
  const normalized = normalizeRouteCoords(routeCoordinates);
  if (normalized.length >= 2) {
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: normalized,
          },
        },
      ],
    };
  }
  return { type: 'FeatureCollection', features: [] };
}

function buildAltRoutesGeoJson(
  alternativeRoutes?: [number, number][][] | null
): GeoJSON.FeatureCollection<GeoJSON.LineString> {
  if (!alternativeRoutes || alternativeRoutes.length === 0) {
    return { type: 'FeatureCollection', features: [] };
  }
  return {
    type: 'FeatureCollection',
    features: alternativeRoutes
      .map((coords) => normalizeRouteCoords(coords))
      .filter((coords) => coords.length >= 2)
      .map((coordinates) => ({
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates,
        },
      })),
  };
}

function buildDestinationGeoJson(
  destination: MapDestination | null | undefined
): GeoJSON.FeatureCollection<GeoJSON.Point> {
  if (!destination) {
    return { type: 'FeatureCollection', features: [] };
  }
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name: destination.name },
        geometry: {
          type: 'Point',
          coordinates: [destination.lng, destination.lat],
        },
      },
    ],
  };
}

function buildRouteStartGeoJson(
  destination: MapDestination | null | undefined,
  routeOrigin: { lat: number; lng: number } | null | undefined,
  routeCoordinates?: [number, number][] | null
): GeoJSON.FeatureCollection<GeoJSON.Point> {
  if (!destination) {
    return { type: 'FeatureCollection', features: [] };
  }
  const normalized = normalizeRouteCoords(routeCoordinates);
  const startCoord: [number, number] | null = routeOrigin
    ? [routeOrigin.lng, routeOrigin.lat]
    : normalized.length >= 2
      ? normalized[0]
      : null;
  if (!startCoord) {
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
          coordinates: startCoord,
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
  locationError = null,
  destination = null,
  routeOrigin = null,
  routeCoordinates = null,
  alternativeRoutes = null,
  followUser = false,
  onSelectCorridor,
  onRequestLocation,
  onPickLocation,
  pickingLocation = false,
  onCancelPickLocation,
  layoutKey,
  compactControls = false,
  isPro = false,
  onOpenProModal,
}: KampalaMapProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapLoadedRef = useRef(false);
  const [mapLoaded, setMapLoaded] = useState(false);
  const shouldCenterOnUserRef = useRef(true);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isFollowingUser, setIsFollowingUser] = useState(false);
  const [bearing, setBearing] = useState(0);
  const [satelliteMode, setSatelliteMode] = useState<'auto' | 'on' | 'off'>('on');
  const [activeCardCorridorId, setActiveCardCorridorId] = useState<string | null>(
    null
  );
  const [activePlace, setActivePlace] = useState<{
    name: string;
    typeLabel: string;
    color: string;
  } | null>(null);
  const [nearbyPlaces, setNearbyPlaces] = useState<NearbyPlace[]>([]);
  const [showLocError, setShowLocError] = useState(false);
  const [webglUnsupported, setWebglUnsupported] = useState(false);
  const lastPoiKeyRef = useRef<string | null>(null);

  const lastFlownCorridorIdRef = useRef<string | null>(null);
  const locateRequestedAtRef = useRef<number>(0);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const userConeRef = useRef<HTMLDivElement | null>(null);
  const buildingLayerIdsRef = useRef<string[]>([]);
  const roadLineLayerIdsRef = useRef<string[]>([]);

  const corridorsRef = useRef(corridors);
  const selectedCorridorIdRef = useRef(selectedCorridorId);
  const userLocationRef = useRef(userLocation);
  const nearbyPlacesRef = useRef(nearbyPlaces);
  const destinationRef = useRef(destination);
  const routeOriginRef = useRef(routeOrigin);
  const routeCoordinatesRef = useRef(routeCoordinates);
  const alternativeRoutesRef = useRef(alternativeRoutes);
  const followUserRef = useRef(followUser);
  const isFollowingUserRef = useRef(false);
  const lastFlownDestIdRef = useRef<string | null>(null);
  const lastFittedRouteKeyRef = useRef<string | null>(null);

  const updateFollowingUser = useCallback((next: boolean) => {
    isFollowingUserRef.current = next;
    setIsFollowingUser(next);
  }, []);

  const ensureRouteSourcesAndLayers = useCallback((map: maplibregl.Map) => {
    if (!map.getSource('jamfree-alt-routes')) {
      map.addSource('jamfree-alt-routes', {
        type: 'geojson',
        data: buildAltRoutesGeoJson(alternativeRoutesRef.current),
      });
    }

    if (!map.getLayer('jamfree-alt-routes-line')) {
      map.addLayer({
        id: 'jamfree-alt-routes-line',
        type: 'line',
        source: 'jamfree-alt-routes',
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': '#94a3b8',
          'line-width': 3.5,
          'line-opacity': 0.55,
          'line-dasharray': [2, 1.5],
        },
      });
    }

    if (!map.getSource('jamfree-route')) {
      map.addSource('jamfree-route', {
        type: 'geojson',
        data: buildRouteGeoJson(routeCoordinatesRef.current),
      });
    }

    if (!map.getLayer('jamfree-route-casing')) {
      map.addLayer({
        id: 'jamfree-route-casing',
        type: 'line',
        source: 'jamfree-route',
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': '#0F172A',
          'line-width': 9,
          'line-opacity': 0.95,
        },
      });
    }

    if (!map.getLayer('jamfree-route-line')) {
      map.addLayer({
        id: 'jamfree-route-line',
        type: 'line',
        source: 'jamfree-route',
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
        },
        paint: {
          'line-color': '#3B82F6',
          'line-width': 6,
          'line-opacity': 0.95,
        },
      });
    }

    if (!map.getSource('jamfree-route-start')) {
      map.addSource('jamfree-route-start', {
        type: 'geojson',
        data: buildRouteStartGeoJson(
          destinationRef.current,
          routeOriginRef.current,
          routeCoordinatesRef.current
        ),
      });
    }

    if (!map.getLayer('jamfree-route-start-pin')) {
      map.addLayer({
        id: 'jamfree-route-start-pin',
        type: 'circle',
        source: 'jamfree-route-start',
        paint: {
          'circle-radius': 6.5,
          'circle-color': '#22c55e',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff',
        },
      });
    }

    if (!map.getSource('jamfree-destination')) {
      map.addSource('jamfree-destination', {
        type: 'geojson',
        data: buildDestinationGeoJson(destinationRef.current),
      });
    }

    if (!map.getLayer('jamfree-destination-halo')) {
      map.addLayer({
        id: 'jamfree-destination-halo',
        type: 'circle',
        source: 'jamfree-destination',
        paint: {
          'circle-radius': 15,
          'circle-color': '#f43f5e',
          'circle-opacity': 0.25,
        },
      });
    }

    if (!map.getLayer('jamfree-destination-pin')) {
      map.addLayer({
        id: 'jamfree-destination-pin',
        type: 'circle',
        source: 'jamfree-destination',
        paint: {
          'circle-radius': 7.5,
          'circle-color': '#f43f5e',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff',
        },
      });
    }

    if (!map.getLayer('jamfree-destination-label')) {
      map.addLayer({
        id: 'jamfree-destination-label',
        type: 'symbol',
        source: 'jamfree-destination',
        layout: {
          'text-field': ['get', 'name'],
          'text-size': 12,
          'text-font': ['Noto Sans Bold'],
          'text-offset': [0, 1.3],
          'text-anchor': 'top',
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': 'rgba(9, 11, 14, 0.95)',
          'text-halo-width': 1.5,
        },
      });
    }
  }, []);
  const onSelectRef = useRef(onSelectCorridor);
  const pickingLocationRef = useRef(pickingLocation);
  const onPickLocationRef = useRef(onPickLocation);

  useEffect(() => {
    corridorsRef.current = corridors;
    selectedCorridorIdRef.current = selectedCorridorId;
    userLocationRef.current = userLocation;
    nearbyPlacesRef.current = nearbyPlaces;
    destinationRef.current = destination;
    routeOriginRef.current = routeOrigin;
    routeCoordinatesRef.current = routeCoordinates;
    alternativeRoutesRef.current = alternativeRoutes;
    followUserRef.current = followUser;
    onSelectRef.current = onSelectCorridor;
    pickingLocationRef.current = pickingLocation;
    onPickLocationRef.current = onPickLocation;
  }, [
    corridors,
    selectedCorridorId,
    userLocation,
    nearbyPlaces,
    destination,
    routeOrigin,
    routeCoordinates,
    alternativeRoutes,
    followUser,
    onSelectCorridor,
    pickingLocation,
    onPickLocation,
  ]);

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

    if (!isWebGLSupported()) {
      setWebglUnsupported(true);
      return;
    }

    let map: maplibregl.Map;
    try {
      maplibregl.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');

      map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: VECTOR_STYLE_URL,
        center: KAMPALA_CENTER,
        zoom: 12.6,
        minZoom: 10,
        maxZoom: 21,
        pitch: 0,
        bearing: 0,
        dragRotate: true,
        touchPitch: true,
        attributionControl: false,
      });
    } catch {
      setWebglUnsupported(true);
      return;
    }

    map.touchZoomRotate.enable();
    map.touchZoomRotate.enableRotation();

    map.on('rotate', () => {
      setBearing(Math.round(map.getBearing()));
    });

    const stopFollowingOnUserGesture = () => {
      shouldCenterOnUserRef.current = false;
      locateRequestedAtRef.current = 0;
      if (isFollowingUserRef.current) {
        updateFollowingUser(false);
      }
    };

    const handleUserMapGesture = (e: { originalEvent?: Event }) => {
      if (!e.originalEvent) return;
      stopFollowingOnUserGesture();
    };

    map.on('dragstart', handleUserMapGesture);
    map.on('zoomstart', handleUserMapGesture);
    map.on('movestart', handleUserMapGesture);
    map.on('touchstart', stopFollowingOnUserGesture);
    map.on('wheel', stopFollowingOnUserGesture);

    // Suppress transient/aborted tile fetch errors so Next.js dev overlay is not triggered
    map.on('error', (e) => {
      const msg = e?.error?.message ?? '';
      if (
        msg.includes('Failed to fetch') ||
        msg.includes('AbortError') ||
        msg.includes('AJAXError') ||
        msg.includes('signal is aborted')
      ) {
        return;
      }
      if (e?.error) {
        console.warn('[KampalaMap]', msg || e.error);
      }
    });

    map.on('style.load', () => {
      if (mapLoadedRef.current) return;
      mapLoadedRef.current = true;
      setMapLoaded(true);

      // Find first road/transportation layer so satellite imagery sits UNDER roads & labels
      const style = map.getStyle();
      let firstRoadLayerId: string | undefined;
      const detectedBuildingIds: string[] = [];
      const detectedRoadLineIds: string[] = [];

      if (style?.layers) {
        for (const layer of style.layers) {
          const isTransportLayer =
            'source-layer' in layer && layer['source-layer'] === 'transportation';

          if (!firstRoadLayerId && isTransportLayer) {
            firstRoadLayerId = layer.id;
          }

          // Hide all vector building footprints and 3D extrusions in Satellite view
          if (
            layer.type === 'fill-extrusion' ||
            layer.id.includes('building')
          ) {
            detectedBuildingIds.push(layer.id);
            try {
              map.setLayoutProperty(layer.id, 'visibility', 'none');
            } catch {
              // ignore if style layer is read-only
            }
          }

          // Make non-traffic road overlay lines thinner and softer so they blend into satellite
          if (isTransportLayer && layer.type === 'line') {
            detectedRoadLineIds.push(layer.id);
            try {
              map.setPaintProperty(layer.id, 'line-opacity', 0.5);
            } catch {
              // ignore if style layer is read-only
            }
          }

          // Crisp, readable road-name & landmark labels over satellite imagery
          if (layer.type === 'symbol') {
            try {
              map.setPaintProperty(layer.id, 'text-color', '#f8fafc');
              map.setPaintProperty(layer.id, 'text-halo-color', 'rgba(10, 15, 28, 0.88)');
              map.setPaintProperty(layer.id, 'text-halo-blur', 0.4);
              map.setPaintProperty(layer.id, 'text-halo-width', 1.5);
            } catch {
              // ignore non-text symbol layers
            }
          }
        }
      }
      buildingLayerIdsRef.current = detectedBuildingIds;
      roadLineLayerIdsRef.current = detectedRoadLineIds;

      // High-resolution Esri World Imagery Satellite layer with warm, eye-friendly grading
      map.addSource('jamfree-satellite', {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 19,
      });

      map.addLayer(
        {
          id: 'jamfree-satellite-layer',
          type: 'raster',
          source: 'jamfree-satellite',
          paint: {
            'raster-saturation': 0.18,
            'raster-contrast': 0.06,
            'raster-brightness-max': 0.96,
            'raster-brightness-min': 0.02,
            'raster-resampling': 'linear',
            'raster-opacity': 1,
          },
        },
        firstRoadLayerId
      );

      map.addSource('jamfree-corridors', {
        type: 'geojson',
        data: buildCorridorsGeoJson(
          corridorsRef.current,
          selectedCorridorIdRef.current
        ),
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

      map.addSource('jamfree-places', {
        type: 'geojson',
        data: buildPlacesGeoJson(nearbyPlacesRef.current),
      });

      map.addLayer({
        id: 'jamfree-places-dots',
        type: 'circle',
        source: 'jamfree-places',
        minzoom: 13,
        paint: {
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            13,
            5.5,
            17,
            9.5,
          ],
          'circle-color': ['get', 'color'],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff',
        },
      });

      map.addLayer({
        id: 'jamfree-places-labels',
        type: 'symbol',
        source: 'jamfree-places',
        minzoom: 13.3,
        layout: {
          'text-field': [
            'step',
            ['zoom'],
            ['get', 'name'],
            15.2,
            ['get', 'labelText'],
          ],
          'text-size': 11.5,
          'text-font': ['Noto Sans Bold'],
          'text-offset': [0, 1.15],
          'text-anchor': 'top',
          'text-max-width': 11,
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': 'rgba(9, 11, 14, 0.92)',
          'text-halo-width': 1.25,
          'text-halo-blur': 0,
        },
      });

      map.on('mouseenter', 'jamfree-places-dots', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'jamfree-places-dots', () => {
        map.getCanvas().style.cursor = '';
      });

      map.addSource('jamfree-user', {
        type: 'geojson',
        data: buildUserGeoJson(userLocationRef.current),
      });

      ensureRouteSourcesAndLayers(map);

      // Live iOS Maps-style Blue User Location Marker (pulsing halo + heading cone + crisp white ring)
      if (!userMarkerRef.current) {
        const el = document.createElement('div');
        el.className = 'relative flex h-12 w-12 items-center justify-center pointer-events-none';

        const halo = document.createElement('div');
        halo.className = 'jamfree-user-pulse absolute h-7 w-7 rounded-full bg-[#007AFF]/45';
        el.appendChild(halo);

        const cone = document.createElement('div');
        cone.className = 'absolute inset-0 flex items-start justify-center transition-transform duration-200';
        cone.style.display = 'none';
        cone.innerHTML = `<svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true"><defs><linearGradient id="jfConeGrad" x1="24" y1="24" x2="24" y2="2" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#007AFF" stop-opacity="0.55"/><stop offset="100%" stop-color="#007AFF" stop-opacity="0"/></linearGradient></defs><path d="M24 24 L13 5 A22 22 0 0 1 35 5 Z" fill="url(#jfConeGrad)"/></svg>`;
        userConeRef.current = cone;
        el.appendChild(cone);

        const dot = document.createElement('div');
        dot.className =
          'relative z-10 h-4 w-4 rounded-full border-[2.5px] border-white bg-[#007AFF] shadow-[0_2px_8px_rgba(0,122,255,0.65)]';
        el.appendChild(dot);

        const marker = new maplibregl.Marker({
          element: el,
          anchor: 'center',
        });
        if (userLocationRef.current) {
          marker
            .setLngLat([userLocationRef.current.lng, userLocationRef.current.lat])
            .addTo(map);
          if (
            typeof userLocationRef.current.heading === 'number' &&
            Number.isFinite(userLocationRef.current.heading)
          ) {
            cone.style.display = 'flex';
            cone.style.transform = `rotate(${userLocationRef.current.heading}deg)`;
          }
        }
        userMarkerRef.current = marker;
      }

      map.on('mouseenter', 'jamfree-corridors-line', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'jamfree-corridors-line', () => {
        map.getCanvas().style.cursor = '';
      });
      map.on('mouseenter', 'jamfree-corridors-casing', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'jamfree-corridors-casing', () => {
        map.getCanvas().style.cursor = '';
      });

      map.on('click', (e) => {
        if (pickingLocationRef.current && onPickLocationRef.current) {
          onPickLocationRef.current(e.lngLat.lat, e.lngLat.lng);
          return;
        }
        const hitBox: [maplibregl.PointLike, maplibregl.PointLike] = [
          [e.point.x - 14, e.point.y - 14],
          [e.point.x + 14, e.point.y + 14],
        ];
        const corridorHits = map.queryRenderedFeatures(hitBox, {
          layers: ['jamfree-corridors-line', 'jamfree-corridors-casing'],
        });
        const featureId = corridorHits[0]?.properties?.id as string | undefined;
        if (featureId) {
          const found = corridorsRef.current.find((c) => c.id === featureId);
          if (found) {
            setActivePlace(null);
            setActiveCardCorridorId(found.id);
            onSelectRef.current(found);
            return;
          }
        }

        const placeHits = map.queryRenderedFeatures(hitBox, {
          layers: ['jamfree-places-dots'],
        });
        const placeProps = placeHits[0]?.properties as
          | { name?: string; typeLabel?: string; color?: string }
          | undefined;
        if (placeProps?.name) {
          setActiveCardCorridorId(null);
          setActivePlace({
            name: placeProps.name,
            typeLabel: placeProps.typeLabel ?? 'Building',
            color: placeProps.color ?? '#475569',
          });
        }
      });

      // If userLocation already arrived before style.load, center on it right away
      const initialLoc = userLocationRef.current;
      if (initialLoc && shouldCenterOnUserRef.current) {
        shouldCenterOnUserRef.current = false;
        locateRequestedAtRef.current = 0;
        map.flyTo({
          center: [initialLoc.lng, initialLoc.lat],
          zoom: 15.2,
          duration: 500,
        });
      }
    });

    map.on('styledata', () => {
      if (!mapLoadedRef.current || !map.isStyleLoaded()) return;
      ensureRouteSourcesAndLayers(map);
    });

    mapRef.current = map;

    return () => {
      mapLoadedRef.current = false;
      setMapLoaded(false);
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [ensureRouteSourcesAndLayers, updateFollowingUser]);

  // Update corridor GeoJSON whenever status or selection changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    const src = map.getSource('jamfree-corridors') as
      | maplibregl.GeoJSONSource
      | undefined;
    src?.setData(buildCorridorsGeoJson(corridors, selectedCorridorId));
  }, [corridors, selectedCorridorId]);

  // Fetch nearby landmarks (hospitals, schools, fuel, shops) when userLocation updates or map zooms in
  useEffect(() => {
    const fetchPlaces = async (lat: number, lng: number) => {
      const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
      if (lastPoiKeyRef.current === key) return;
      lastPoiKeyRef.current = key;
      try {
        const res = await fetch(`/api/nearby-places?lat=${lat}&lng=${lng}`, {
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { places?: NearbyPlace[] };
        if (Array.isArray(data.places)) {
          setNearbyPlaces(data.places);
        }
      } catch {
        // ignore network hiccup
      }
    };

    if (userLocation) {
      void fetchPlaces(userLocation.lat, userLocation.lng);
    }

    const map = mapRef.current;
    if (!map) return;

    const onMoveEnd = () => {
      if (map.getZoom() >= 13.5) {
        const center = map.getCenter();
        void fetchPlaces(center.lat, center.lng);
      }
    };

    map.on('moveend', onMoveEnd);
    return () => {
      map.off('moveend', onMoveEnd);
    };
  }, [userLocation]);

  // Update nearby places GeoJSON on map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    const src = map.getSource('jamfree-places') as
      | maplibregl.GeoJSONSource
      | undefined;
    src?.setData(buildPlacesGeoJson(nearbyPlaces));
  }, [nearbyPlaces]);

  // Update satellite hybrid opacity & vector building/road visibility based on satelliteMode
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current || !map.getLayer('jamfree-satellite-layer')) {
      return;
    }
    const isVectorOnly = satelliteMode === 'off';
    if (satelliteMode === 'on') {
      map.setPaintProperty('jamfree-satellite-layer', 'raster-opacity', 1);
    } else if (satelliteMode === 'off') {
      map.setPaintProperty('jamfree-satellite-layer', 'raster-opacity', 0);
    } else {
      map.setPaintProperty('jamfree-satellite-layer', 'raster-opacity', [
        'interpolate',
        ['linear'],
        ['zoom'],
        13.8,
        0,
        14.6,
        1,
      ]);
    }

    for (const id of buildingLayerIdsRef.current) {
      if (map.getLayer(id)) {
        try {
          map.setLayoutProperty(
            id,
            'visibility',
            isVectorOnly ? 'visible' : 'none'
          );
        } catch {
          // ignore read-only layers
        }
      }
    }

    for (const id of roadLineLayerIdsRef.current) {
      if (map.getLayer(id)) {
        try {
          map.setPaintProperty(id, 'line-opacity', isVectorOnly ? 0.9 : 0.5);
        } catch {
          // ignore read-only layers
        }
      }
    }
  }, [satelliteMode]);

  // Update user location dot + iOS heading cone
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    const src = map.getSource('jamfree-user') as
      | maplibregl.GeoJSONSource
      | undefined;
    src?.setData(buildUserGeoJson(userLocation));

    const marker = userMarkerRef.current;
    if (marker) {
      if (userLocation) {
        marker.setLngLat([userLocation.lng, userLocation.lat]).addTo(map);
        if (userConeRef.current) {
          if (
            typeof userLocation.heading === 'number' &&
            Number.isFinite(userLocation.heading)
          ) {
            userConeRef.current.style.display = 'flex';
            userConeRef.current.style.transform = `rotate(${userLocation.heading}deg)`;
          } else {
            userConeRef.current.style.display = 'none';
          }
        }
      } else {
        marker.remove();
      }
    }
  }, [userLocation]);

  // Update destination pin, start pin, and route line
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    ensureRouteSourcesAndLayers(map);

    const altRouteSrc = map.getSource('jamfree-alt-routes') as
      | maplibregl.GeoJSONSource
      | undefined;
    const routeSrc = map.getSource('jamfree-route') as
      | maplibregl.GeoJSONSource
      | undefined;
    const routeStartSrc = map.getSource('jamfree-route-start') as
      | maplibregl.GeoJSONSource
      | undefined;
    const destSrc = map.getSource('jamfree-destination') as
      | maplibregl.GeoJSONSource
      | undefined;
    altRouteSrc?.setData(buildAltRoutesGeoJson(alternativeRoutes));
    routeSrc?.setData(buildRouteGeoJson(routeCoordinates));
    routeStartSrc?.setData(
      buildRouteStartGeoJson(destination, routeOrigin, routeCoordinates)
    );
    destSrc?.setData(buildDestinationGeoJson(destination));

    // Keep route and destination pins strictly at the highest z-index above satellite, labels & traffic
    for (const layerId of [
      'jamfree-alt-routes-line',
      'jamfree-route-casing',
      'jamfree-route-line',
      'jamfree-route-start-pin',
      'jamfree-destination-halo',
      'jamfree-destination-pin',
      'jamfree-destination-label',
    ]) {
      if (map.getLayer(layerId)) {
        map.moveLayer(layerId);
      }
    }

    if (!destination) {
      lastFlownDestIdRef.current = null;
      lastFittedRouteKeyRef.current = null;
      return;
    }

    const normalizedRoute = normalizeRouteCoords(routeCoordinates);
    const isNewDestination = lastFlownDestIdRef.current !== destination.id;

    // While Driver Mode follow-camera is active on the same destination,
    // keep centering on the moving user dot rather than fitting bounds on every polyline trim.
    if (followUserRef.current && !isNewDestination) {
      return;
    }

    if (normalizedRoute.length >= 2 && lastFittedRouteKeyRef.current !== destination.id) {
      lastFittedRouteKeyRef.current = destination.id;
      lastFlownDestIdRef.current = destination.id;
      if (!followUserRef.current) {
        shouldCenterOnUserRef.current = false;
        updateFollowingUser(false);
        const bounds = new maplibregl.LngLatBounds(
          normalizedRoute[0],
          normalizedRoute[0]
        );
        for (const coord of normalizedRoute) {
          bounds.extend(coord);
        }
        if (routeOrigin) {
          bounds.extend([routeOrigin.lng, routeOrigin.lat]);
        }
        bounds.extend([destination.lng, destination.lat]);
        map.fitBounds(bounds, {
          padding: 60,
          maxZoom: 15.2,
          duration: 650,
        });
      }
      return;
    }

    if (lastFlownDestIdRef.current !== destination.id) {
      lastFlownDestIdRef.current = destination.id;
      shouldCenterOnUserRef.current = false;
      updateFollowingUser(false);
      if (routeOrigin) {
        const bounds = new maplibregl.LngLatBounds(
          [routeOrigin.lng, routeOrigin.lat],
          [destination.lng, destination.lat]
        );
        bounds.extend([destination.lng, destination.lat]);
        map.fitBounds(bounds, {
          padding: 60,
          maxZoom: 14.8,
          duration: 600,
        });
      } else {
        map.flyTo({
          center: [destination.lng, destination.lat],
          zoom: 14.5,
          duration: 550,
        });
      }
    }
  }, [
    destination,
    routeOrigin,
    routeCoordinates,
    alternativeRoutes,
    followUser,
    mapLoaded,
    ensureRouteSourcesAndLayers,
    updateFollowingUser,
  ]);

  // Enable auto-follow when Driver Mode turns on
  useEffect(() => {
    if (!followUser) return;
    const raf = window.requestAnimationFrame(() => updateFollowingUser(true));
    return () => window.cancelAnimationFrame(raf);
  }, [followUser, updateFollowingUser]);

  // Follow user ONLY while isFollowingUser is active
  useEffect(() => {
    if (!followUser || !isFollowingUserRef.current) return;
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current || !userLocation) return;
    map.easeTo({
      center: [userLocation.lng, userLocation.lat],
      zoom: Math.max(map.getZoom(), 15.6),
      duration: 450,
    });
  }, [followUser, userLocation]);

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

  // Fly to selected corridor ONLY when the selected corridor ID actually changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedCorridor) {
      if (!selectedCorridorId) {
        lastFlownCorridorIdRef.current = null;
      }
      return;
    }
    if (lastFlownCorridorIdRef.current === selectedCorridor.id) return;
    lastFlownCorridorIdRef.current = selectedCorridor.id;
    const [lat, lng] = selectedCorridor.center;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    shouldCenterOnUserRef.current = false;
    map.flyTo({ center: [lng, lat], zoom: 14.2, duration: 550 });
  }, [selectedCorridor, selectedCorridorId]);

  // Fly to user location ONLY on initial open (before any user pan) or while explicitly following
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !userLocation) return;
    if (!shouldCenterOnUserRef.current && !isFollowingUserRef.current) return;

    const isAccurateFix =
      userLocation.isSimulated ||
      typeof userLocation.accuracy !== 'number' ||
      !Number.isFinite(userLocation.accuracy) ||
      userLocation.accuracy <= 250;

    if (isAccurateFix && shouldCenterOnUserRef.current) {
      shouldCenterOnUserRef.current = false;
    }

    map.flyTo({
      center: [userLocation.lng, userLocation.lat],
      zoom: Math.max(map.getZoom(), 15.2),
      duration: 500,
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

  const handleLocateMe = () => {
    locateRequestedAtRef.current = Date.now();
    shouldCenterOnUserRef.current = true;
    updateFollowingUser(true);
    setShowLocError(true);
    if (mapRef.current && userLocation) {
      mapRef.current.flyTo({
        center: [userLocation.lng, userLocation.lat],
        zoom: Math.max(mapRef.current.getZoom(), 15.2),
        duration: 500,
      });
    }
    onRequestLocation();
  };

  const resetNorth = () => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ bearing: 0, pitch: 0, duration: 350 });
  };

  if (webglUnsupported) {
    return <MapFallbackCard />;
  }

  return (
    <div
      ref={wrapperRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-[950] h-[100dvh] w-[100vw] overflow-hidden bg-[#141921]'
          : 'relative h-full w-full overflow-hidden bg-[#141921]'
      }
    >
      <div
        ref={mapContainerRef}
        className={`h-full w-full ${pickingLocation ? 'cursor-crosshair' : ''}`}
      />

      {pickingLocation && (
        <div
          className="liquid-glass-pill !absolute left-1/2 top-3 z-[420] flex -translate-x-1/2 items-center gap-2 px-3.5 py-1.5 text-xs font-semibold text-[#FFD60A]"
          style={isFullscreen ? { top: 'calc(env(safe-area-inset-top) + 12px)' } : undefined}
        >
          <span>Tap your exact spot on the map</span>
          {onCancelPickLocation && (
            <button
              type="button"
              onClick={onCancelPickLocation}
              className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] text-white hover:bg-white/25"
            >
              Cancel
            </button>
          )}
        </div>
      )}

      {/* Top-right floating Legend + Fullscreen pills */}
      <div
        className={`absolute right-2.5 z-[400] flex max-w-[calc(100%-20px)] flex-wrap items-center justify-end gap-2 ${
          followUser && !isFullscreen ? 'top-16 md:top-2.5' : 'top-2.5'
        }`}
        style={isFullscreen ? { top: 'calc(env(safe-area-inset-top) + 12px)' } : undefined}
      >
        <div className="ios-liquid-glass pointer-events-none hidden items-center gap-2.5 rounded-full px-3 py-1.5 text-[11px] font-medium text-white sm:flex">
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
          className="ios-liquid-glass ios-liquid-glass-btn flex h-9 w-9 items-center justify-center rounded-full text-white"
        >
          {isFullscreen ? (
            <Minimize2 className="h-4 w-4 text-[#4ade80]" />
          ) : (
            <Maximize2 className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Bottom-left Circular Compass / Heading Badge (+ Desktop Zoom) */}
      <div
        className="absolute bottom-3 left-2.5 z-[400] flex items-end gap-2"
        style={isFullscreen ? { bottom: 'max(14px, env(safe-area-inset-bottom))' } : undefined}
      >
        <button
          type="button"
          onClick={resetNorth}
          aria-label="Reset map north"
          title={bearing !== 0 ? `Heading ${bearing}° — tap to reset north` : 'Compass (North up)'}
          className="ios-liquid-glass ios-liquid-glass-btn flex h-10 w-10 items-center justify-center rounded-full text-white"
        >
          <Compass
            className={`h-[18px] w-[18px] transition-transform duration-200 ${
              bearing !== 0 ? 'text-[#fbbf24]' : 'text-white'
            }`}
            style={{ transform: `rotate(${-bearing}deg)` }}
          />
        </button>

        {(!compactControls || isFullscreen) && (
          <div className="ios-liquid-glass flex flex-col overflow-hidden rounded-full">
            <button
              type="button"
              onClick={() => mapRef.current?.zoomIn({ duration: 220 })}
              aria-label="Zoom in"
              className="ios-liquid-glass-btn flex h-9 w-9 items-center justify-center border-b border-white/15 text-white hover:bg-white/10"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => mapRef.current?.zoomOut({ duration: 220 })}
              aria-label="Zoom out"
              className="ios-liquid-glass-btn flex h-9 w-9 items-center justify-center text-white hover:bg-white/10"
            >
              <Minus className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Bottom-right Stacked Vertical Frosted Capsule: Map Style / Satellite Toggle + Locate Me */}
      <div
        className="ios-liquid-glass absolute bottom-3 right-2.5 z-[400] flex flex-col overflow-hidden rounded-full"
        style={isFullscreen ? { bottom: 'max(14px, env(safe-area-inset-bottom))' } : undefined}
      >
        <button
          type="button"
          onClick={() =>
            setSatelliteMode((m) =>
              m === 'on' ? 'auto' : m === 'auto' ? 'off' : 'on'
            )
          }
          aria-label="Toggle satellite map style"
          title={`Map style: ${
            satelliteMode === 'on'
              ? 'Satellite'
              : satelliteMode === 'auto'
                ? 'Hybrid Auto'
                : 'Standard Vector'
          } (tap to switch)`}
          className="ios-liquid-glass-btn flex h-10 w-10 items-center justify-center text-white hover:bg-white/10"
        >
          <Globe
            className={`h-[18px] w-[18px] ${
              satelliteMode === 'on'
                ? 'text-white'
                : satelliteMode === 'auto'
                  ? 'text-[#38bdf8]'
                  : 'text-white/75'
            }`}
          />
        </button>

        <div className="h-px w-full bg-white/20" />

        <button
          type="button"
          onClick={handleLocateMe}
          aria-label="Use my location or recenter map"
          title={
            isFollowingUser
              ? 'Following your live location'
              : 'Tap to recenter on my location'
          }
          className={`ios-liquid-glass-btn flex h-10 w-10 items-center justify-center hover:bg-white/10 ${
            isFollowingUser
              ? 'text-[#007AFF]'
              : userLocation && !userLocation.isSimulated
                ? 'text-[#38bdf8]'
                : locationError
                  ? 'text-amber-300'
                  : 'text-white'
          }`}
        >
          <Navigation
            className={`h-[18px] w-[18px] ${
              locating
                ? 'animate-pulse text-[#38bdf8]'
                : isFollowingUser
                  ? 'fill-[#007AFF] text-[#007AFF]'
                  : ''
            }`}
          />
        </button>
      </div>

      {showLocError && locationError && !locating && (
        <div className="liquid-glass-modal !absolute bottom-14 right-2.5 z-[410] flex max-w-[260px] items-start gap-2 px-3 py-2 text-[11px] text-amber-200">
          <span className="leading-snug">{locationError}</span>
          <button
            type="button"
            onClick={() => setShowLocError(false)}
            aria-label="Dismiss location message"
            className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Floating Building / Place Info Card when a building/POI is clicked */}
      {activePlace && !activeCardCorridor && (
        <div className="liquid-glass-modal !absolute bottom-14 left-1/2 z-[410] flex w-[calc(100%-1.5rem)] max-w-xs -translate-x-1/2 items-center justify-between gap-2 px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="h-3 w-3 shrink-0 rounded-full border border-white/60"
              style={{ backgroundColor: activePlace.color }}
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {activePlace.name}
              </p>
              <p className="truncate text-[11px] text-[#9ca3af]">
                {activePlace.typeLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActivePlace(null)}
            aria-label="Close place info"
            className="rounded-lg p-1 text-[#9ca3af] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Floating Road Info Card when a road line is clicked */}
      {activeCardCorridor && (
        <div className="liquid-glass-modal !absolute bottom-14 left-1/2 z-[410] w-[calc(100%-1.5rem)] max-w-xs -translate-x-1/2 p-3">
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
          {activeCardCorridor.status !== 'clear' && !isPro ? (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-2.5 py-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span className="truncate text-[11px] font-medium text-amber-100">
                  Live jam cause &amp; report locked
                </span>
              </div>
              {onOpenProModal && (
                <button
                  type="button"
                  onClick={onOpenProModal}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[10px] font-bold text-[#090b0e] transition hover:bg-amber-300"
                >
                  <Lock className="h-3 w-3" />
                  <span>Go Pro</span>
                </button>
              )}
            </div>
          ) : (
            (() => {
              const causeMeta =
                activeCardCorridor.status === 'clear'
                  ? CLEAR_CAUSE_META
                  : activeCardCorridor.cause
                    ? CAUSE_META[activeCardCorridor.cause]
                    : CAUSE_META['Rush Hour'];
              return (
                <div
                  className={`mt-2.5 rounded-xl border px-2.5 py-2 text-[11px] ${causeMeta.containerClass}`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${causeMeta.pillClass}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${causeMeta.dotClass}`} />
                      {activeCardCorridor.status === 'clear'
                        ? 'No jam reported'
                        : activeCardCorridor.cause ?? 'Congestion'}
                    </span>
                  </div>
                  {activeCardCorridor.causeReason && (
                    <p className="mt-1.5 leading-snug text-slate-300">
                      {activeCardCorridor.causeReason}
                    </p>
                  )}
                </div>
              );
            })()
          )}
        </div>
      )}
    </div>
  );
}
