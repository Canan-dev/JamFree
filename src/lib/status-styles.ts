import { CauseTag, Direction, TrafficStatus } from '@/types/traffic';

export const STATUS_META: Record<
  TrafficStatus,
  {
    label: string;
    hex: string;
    badgeClass: string;
    borderClass: string;
    dotClass: string;
    iconBgClass: string;
    textClass: string;
  }
> = {
  clear: {
    label: 'Clear',
    hex: '#22c55e',
    badgeClass: 'bg-[#16a34a]/15 text-[#4ade80] border-[#22c55e]/30',
    borderClass: 'border-l-[#22c55e]',
    dotClass: 'bg-[#22c55e]',
    iconBgClass: 'bg-[#16a34a]/20 text-[#4ade80]',
    textClass: 'text-[#4ade80]',
  },
  slow: {
    label: 'Slow',
    hex: '#f59e0b',
    badgeClass: 'bg-[#f59e0b]/15 text-[#fbbf24] border-[#f59e0b]/30',
    borderClass: 'border-l-[#f59e0b]',
    dotClass: 'bg-[#f59e0b]',
    iconBgClass: 'bg-[#f59e0b]/20 text-[#fbbf24]',
    textClass: 'text-[#fbbf24]',
  },
  jammed: {
    label: 'Jammed',
    hex: '#ef4444',
    badgeClass: 'bg-[#ef4444]/15 text-[#f87171] border-[#ef4444]/30',
    borderClass: 'border-l-[#ef4444]',
    dotClass: 'bg-[#ef4444]',
    iconBgClass: 'bg-[#ef4444]/20 text-[#f87171]',
    textClass: 'text-[#f87171]',
  },
};

export const CAUSE_META: Record<
  CauseTag,
  {
    pillClass: string;
    dotClass: string;
    containerClass: string;
  }
> = {
  'Rush Hour': {
    pillClass: 'bg-sky-500/15 text-sky-300 border-sky-400/25',
    dotClass: 'bg-sky-400',
    containerClass: 'border-sky-400/15 bg-sky-500/[0.06]',
  },
  Accident: {
    pillClass: 'bg-rose-500/15 text-rose-300 border-rose-400/25',
    dotClass: 'bg-rose-400',
    containerClass: 'border-rose-400/15 bg-rose-500/[0.06]',
  },
  Roadworks: {
    pillClass: 'bg-orange-500/15 text-orange-300 border-orange-400/25',
    dotClass: 'bg-orange-400',
    containerClass: 'border-orange-400/15 bg-orange-500/[0.06]',
  },
  Flooding: {
    pillClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-400/25',
    dotClass: 'bg-cyan-400',
    containerClass: 'border-cyan-400/15 bg-cyan-500/[0.06]',
  },
  'VIP Convoy': {
    pillClass: 'bg-purple-500/15 text-purple-300 border-purple-400/25',
    dotClass: 'bg-purple-400',
    containerClass: 'border-purple-400/15 bg-purple-500/[0.06]',
  },
  Checkpoint: {
    pillClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/25',
    dotClass: 'bg-indigo-400',
    containerClass: 'border-indigo-400/15 bg-indigo-500/[0.06]',
  },
};

export const CLEAR_CAUSE_META = {
  pillClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25',
  dotClass: 'bg-emerald-400',
  containerClass: 'border-emerald-400/15 bg-emerald-500/[0.06]',
};

export function formatDirection(direction: Direction): string {
  return direction === 'inbound' ? 'Inbound to CBD' : 'Outbound';
}

export function formatRelativeTime(
  isoDate: string,
  nowMs?: number | null
): string {
  if (nowMs == null) return 'Live';
  const diffMs = nowMs - Date.parse(isoDate);
  if (Number.isNaN(diffMs) || diffMs < 60_000) return 'Updated just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `Updated ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `Updated ${hrs}h ago`;
}

export function formatDelayBadge(
  delayMinutes?: number | null,
  status?: TrafficStatus
): string | null {
  if (typeof delayMinutes === 'number' && delayMinutes > 0) {
    return `+${Math.round(delayMinutes)}m delay`;
  }
  if (status === 'jammed') return '+15m delay';
  if (status === 'slow') return '+6m delay';
  return null;
}
