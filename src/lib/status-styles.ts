import { Direction, TrafficStatus } from '@/types/traffic';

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

export function formatDirection(direction: Direction): string {
  return direction === 'inbound' ? 'Inbound to CBD' : 'Outbound';
}

export function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - Date.parse(isoDate);
  if (Number.isNaN(diffMs) || diffMs < 45_000) return '0m';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}
