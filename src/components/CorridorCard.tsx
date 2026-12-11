'use client';

import { motion } from 'framer-motion';
import {
  ArrowUpRight,
  ChevronRight,
  Crown,
  GitBranch,
  Lock,
  MapPin,
  Share2,
} from 'lucide-react';
import {
  CAUSE_META,
  CLEAR_CAUSE_META,
  formatDelayBadge,
  formatRelativeTime,
  STATUS_META,
} from '@/lib/status-styles';
import {
  buildCorridorWhatsAppMessage,
  openWhatsAppShare,
} from '@/lib/whatsapp-share';
import { Corridor } from '@/types/traffic';

interface CorridorCardProps {
  corridor: Corridor;
  corridorMap: Map<string, Corridor>;
  index: number;
  isSelected: boolean;
  distanceLabel?: string | null;
  isPro?: boolean;
  nowMs?: number | null;
  onOpenProModal?: () => void;
  onSelect: (corridor: Corridor) => void;
  onFocusBypass: (corridorId: string) => void;
}

export function CorridorCard({
  corridor,
  corridorMap,
  index,
  isSelected,
  distanceLabel,
  isPro = false,
  nowMs = null,
  onOpenProModal,
  onSelect,
  onFocusBypass,
}: CorridorCardProps) {
  const meta = STATUS_META[corridor.status];
  const needsBypass = corridor.status === 'slow' || corridor.status === 'jammed';
  const delayBadge = isPro
    ? formatDelayBadge(corridor.delayMinutes, corridor.status)
    : null;

  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: Math.min(index * 0.025, 0.16) }}
      onClick={() => onSelect(corridor)}
      className={`group cursor-pointer rounded-2xl border bg-[#11151c] p-3 transition-colors hover:bg-[#171c25] ${
        isSelected
          ? 'border-[#22c55e]/60 ring-1 ring-[#22c55e]/30'
          : 'border-white/10 hover:border-white/15'
      }`}
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#171c25] text-[#9ca3af]">
            <MapPin className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="truncate text-sm font-semibold text-white">
                {corridor.name}
              </h3>
              {distanceLabel && (
                <span className="shrink-0 rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-[#9ca3af]">
                  {distanceLabel}
                </span>
              )}
            </div>
            <p className="truncate text-xs text-[#9ca3af]">{corridor.segment}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
            {meta.label}
          </span>

          {delayBadge && (
            <span className="inline-flex shrink-0 items-center rounded-full border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
              {delayBadge}
            </span>
          )}

          {isPro && (
            <span className="text-[11px] text-[#9ca3af]">
              {formatRelativeTime(corridor.updatedAt, nowMs)}
            </span>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openWhatsAppShare(
                buildCorridorWhatsAppMessage(corridor, corridorMap),
              );
            }}
            title="Share alert on WhatsApp"
            aria-label={`Share ${corridor.name} alert on WhatsApp`}
            className="inline-flex items-center gap-1 rounded-lg border border-[#25D366]/35 bg-[#25D366]/10 px-2 py-1 text-[10px] font-semibold text-[#4ade80] transition hover:bg-[#25D366]/20"
          >
            <Share2 className="h-3 w-3" />
            <span className="hidden sm:inline">WhatsApp</span>
          </button>

          <ChevronRight className="h-4 w-4 text-[#6b7280] transition group-hover:translate-x-0.5 group-hover:text-[#d1d5db]" />
        </div>
      </div>

      {needsBypass && !isPro && (
        <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-2.5 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
              <Crown className="h-3 w-3" />
              Pro
            </span>
            <span className="truncate text-[11px] text-amber-100/90">
              Upgrade to JamFree Pro for Real-Time Traffic &amp; Exact Delay Times
            </span>
          </div>
          {onOpenProModal && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenProModal();
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[10px] font-bold text-[#090b0e] transition hover:bg-amber-300"
            >
              <Lock className="h-3 w-3" />
              <span>Unlock</span>
            </button>
          )}
        </div>
      )}

      {isPro && (corridor.cause || corridor.causeReason) &&
        (() => {
          const causeMeta =
            corridor.status === 'clear'
              ? CLEAR_CAUSE_META
              : corridor.cause
                ? CAUSE_META[corridor.cause]
                : CAUSE_META['Rush Hour'];
          return (
            <div
              className={`mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] ${causeMeta.containerClass}`}
            >
              {corridor.cause && (
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${causeMeta.pillClass}`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${causeMeta.dotClass}`}
                  />
                  {corridor.cause}
                </span>
              )}
              {corridor.causeReason && (
                <span className="leading-snug text-slate-300">
                  {corridor.causeReason}
                </span>
              )}
            </div>
          );
        })()}

      {isPro && needsBypass && corridor.bypasses.length > 0 && (
        <div className="mt-2.5 rounded-xl border border-[#22c55e]/20 bg-[#16a34a]/10 p-2.5">
          <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#4ade80]">
            <GitBranch className="h-3.5 w-3.5" />
            Smart Bypass Suggestions
          </div>
          <div className="space-y-1.5">
            {corridor.bypasses.map((bypass) => {
              const target = corridorMap.get(bypass.corridorId);
              const bypassStatus = target ? STATUS_META[target.status] : null;
              return (
                <button
                  key={bypass.corridorId}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onFocusBypass(bypass.corridorId);
                  }}
                  className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg bg-[#090b0e]/70 px-2.5 py-1.5 text-left transition hover:bg-[#171c25]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-white">
                      <span className="truncate">{bypass.name}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#4ade80]" />
                    </div>
                    <p className="truncate text-[11px] text-[#9ca3af]">
                      {bypass.hint}
                    </p>
                  </div>
                  {bypassStatus && (
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${bypassStatus.badgeClass}`}
                    >
                      {bypassStatus.label}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </motion.article>
  );
}
