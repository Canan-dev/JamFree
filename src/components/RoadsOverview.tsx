'use client';

import { TrendingUp } from 'lucide-react';
import { useMemo } from 'react';
import { Corridor } from '@/types/traffic';

interface RoadsOverviewProps {
  corridors: Corridor[];
  compact?: boolean;
}

export function RoadsOverview({ corridors, compact = false }: RoadsOverviewProps) {
  const { flowPercent, label, points } = useMemo(() => {
    if (corridors.length === 0) {
      return { flowPercent: 72, label: 'Normal Flow', points: [52, 58, 55, 64, 61, 70, 68, 72] };
    }

    const score = corridors.reduce((sum, c) => {
      if (c.status === 'clear') return sum + 100;
      if (c.status === 'slow') return sum + 55;
      return sum + 15;
    }, 0);

    const pct = Math.round(score / corridors.length);
    const statusLabel =
      pct >= 75 ? 'Smooth Flow' : pct >= 50 ? 'Normal Flow' : 'Heavy Congestion';

    // Build a smooth deterministic trend curve ending at current pct
    const curve = [
      Math.max(25, pct - 18),
      Math.max(30, pct - 12),
      Math.max(28, pct - 15),
      Math.max(35, pct - 6),
      Math.max(32, pct - 9),
      Math.max(40, pct - 2),
      Math.max(38, pct - 4),
      pct,
    ];

    return { flowPercent: pct, label: statusLabel, points: curve };
  }, [corridors]);

  const width = 320;
  const height = compact ? 54 : 78;
  const padY = 8;

  const coords = points.map((val, idx) => {
    const x = (idx / (points.length - 1)) * width;
    const y = height - padY - ((val / 100) * (height - padY * 2));
    return { x, y };
  });

  const linePath = coords
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`;

  return (
    <div className="rounded-2xl border border-white/10 bg-[#11151c] p-3.5">
      <div className="mb-1.5 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-white">Roads Overview</h2>
        {compact && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#4ade80]">
            {flowPercent}% {label}
          </span>
        )}
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="jamfree-flow-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22c55e" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#22c55e" stopOpacity="0.0" />
            </linearGradient>
          </defs>
          <path d={areaPath} fill="url(#jamfree-flow-grad)" />
          <path
            d={linePath}
            fill="none"
            stroke="#22c55e"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {!compact && (
        <div className="mt-2 flex items-baseline gap-2.5">
          <span className="text-2xl font-bold tracking-tight text-white">
            {flowPercent}%
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#4ade80]">
            {label}
            <TrendingUp className="h-3.5 w-3.5" />
          </span>
        </div>
      )}
    </div>
  );
}
