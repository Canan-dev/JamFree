'use client';

import { MapPin, Mic, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export interface SearchPlaceResult {
  id: string;
  name: string;
  subtitle?: string;
  lat: number;
  lng: number;
}

interface FloatingSearchPillProps {
  destination: { id: string; name: string; lat: number; lng: number } | null;
  onSelectDestination: (place: { id: string; name: string; lat: number; lng: number }) => void;
  onClearDestination: () => void;
  onSearchFocus?: () => void;
  onVoiceAction?: () => void;
}

export function FloatingSearchPill({
  destination,
  onSelectDestination,
  onClearDestination,
  onSearchFocus,
  onVoiceAction,
}: FloatingSearchPillProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchPlaceResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `/api/places-search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { places?: SearchPlaceResult[] };
        if (Array.isArray(data.places)) {
          setResults(data.places.slice(0, 6));
        }
      } catch {
        // ignore aborted or transient search errors
      } finally {
        setSearching(false);
      }
    }, 220);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, open]);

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

  const handlePick = (place: SearchPlaceResult) => {
    onSelectDestination({
      id: place.id,
      name: place.name,
      lat: place.lat,
      lng: place.lng,
    });
    setQuery('');
    setResults([]);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative w-full">
      {open && (query.trim().length >= 2 || searching) && (
        <div className="ios-liquid-glass absolute bottom-full left-0 right-0 z-50 mb-2 max-h-56 overflow-y-auto rounded-2xl p-1.5">
          {searching && results.length === 0 ? (
            <p className="px-3 py-2.5 text-xs text-slate-300">
              Searching Kampala places…
            </p>
          ) : results.length === 0 ? (
            <p className="px-3 py-2.5 text-xs text-slate-300">
              No matching places found.
            </p>
          ) : (
            results.map((place) => (
              <button
                key={place.id}
                type="button"
                onClick={() => handlePick(place)}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-white transition hover:bg-white/10 active:scale-[0.99]"
              >
                <MapPin className="h-4 w-4 shrink-0 text-[#38bdf8]" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{place.name}</p>
                  {place.subtitle && (
                    <p className="truncate text-[11px] text-slate-300">
                      {place.subtitle}
                    </p>
                  )}
                </div>
              </button>
            ))
          )}
        </div>
      )}

      <div className="ios-liquid-glass flex min-h-[44px] w-full items-center gap-2.5 rounded-full px-3.5 py-1.5">
        <Search className="h-4 w-4 shrink-0 text-white/80" />
        <input
          type="text"
          value={query}
          onFocus={() => {
            setOpen(true);
            onSearchFocus?.();
          }}
          onChange={(e) => {
            const next = e.target.value;
            setQuery(next);
            if (next.trim().length < 2) {
              setResults([]);
              setSearching(false);
            }
            setOpen(true);
          }}
          placeholder={destination ? `To: ${destination.name}` : 'Where to?'}
          aria-label="Where to? Search Kampala destination"
          style={{ fontSize: '16px' }}
          className="min-w-0 flex-1 bg-transparent text-[16px] font-medium text-white placeholder:text-white/70 focus:outline-none"
        />
        {query || destination ? (
          <button
            type="button"
            onClick={() => {
              if (query) {
                setQuery('');
                setResults([]);
              } else {
                onClearDestination();
              }
            }}
            aria-label="Clear destination"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 active:scale-90"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onVoiceAction}
            aria-label="Voice traffic briefing"
            title="Voice traffic briefing"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 active:scale-90"
          >
            <Mic className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
