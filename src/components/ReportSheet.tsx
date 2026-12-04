'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { LiquidGlassPillButton } from '@/components/LiquidGlass';
import { STATUS_META } from '@/lib/status-styles';
import { CAUSE_TAGS, CauseTag, Corridor, TrafficStatus } from '@/types/traffic';

interface ReportSheetProps {
  corridor: Corridor | null;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (corridorId: string, status: TrafficStatus, cause: CauseTag | null) => void;
}

const STATUS_OPTIONS: TrafficStatus[] = ['clear', 'slow', 'jammed'];

export function ReportSheet({
  corridor,
  submitting,
  onClose,
  onSubmit,
}: ReportSheetProps) {
  const [status, setStatus] = useState<TrafficStatus>(
    corridor?.status ?? 'slow'
  );
  const [cause, setCause] = useState<CauseTag | null>(corridor?.cause ?? null);

  return (
    <AnimatePresence>
      {corridor && (
        <motion.div
          key="report-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-[1000] flex items-end justify-center bg-black/75 backdrop-blur-sm md:items-center md:p-4"
        >
          <motion.div
            key="report-panel"
            initial={{ y: 40, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 40, opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.24, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-modal pb-safe w-full max-w-lg !rounded-b-none rounded-t-3xl p-5 md:!rounded-3xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-sheet-title"
          >
            {/* Mobile drag handle */}
            <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-slate-700 md:hidden" />

            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-emerald-400">
                  1-Tap Traffic Report
                </p>
                <h2
                  id="report-sheet-title"
                  className="mt-0.5 text-lg font-bold text-white"
                >
                  {corridor.name}
                </h2>
                <p className="text-xs text-slate-400">{corridor.segment}</p>
              </div>
              <LiquidGlassPillButton
                type="button"
                onClick={onClose}
                aria-label="Close report dialog"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center"
              >
                <X className="relative z-10 h-5 w-5" />
              </LiquidGlassPillButton>
            </div>

            <div className="mt-4">
              <p className="mb-2 text-xs font-medium text-slate-300">
                Current flow
              </p>
              <div className="grid grid-cols-3 gap-2.5">
                {STATUS_OPTIONS.map((opt) => {
                  const meta = STATUS_META[opt];
                  const active = status === opt;
                  return (
                    <motion.button
                      key={opt}
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={() => {
                        setStatus(opt);
                        if (opt === 'clear') setCause(null);
                      }}
                      className={`flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border text-sm font-semibold transition ${
                        active
                          ? `${meta.badgeClass} ring-2 ring-white/25`
                          : 'border-white/10 bg-[#171c25] text-[#d1d5db] hover:bg-[#1f2530]'
                      }`}
                    >
                      <span className={`h-2.5 w-2.5 rounded-full ${meta.dotClass}`} />
                      {meta.label}
                    </motion.button>
                  );
                })}
              </div>
            </div>

            {status !== 'clear' && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-4 overflow-hidden"
              >
                <p className="mb-2 text-xs font-medium text-slate-300">
                  Quick cause tag (optional)
                </p>
                <div className="flex flex-wrap gap-2">
                  {CAUSE_TAGS.map((tag) => {
                    const active = cause === tag;
                    return (
                      <motion.button
                        key={tag}
                        type="button"
                        whileTap={{ scale: 0.95 }}
                        onClick={() => setCause(active ? null : tag)}
                        className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-medium transition ${
                          active
                            ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                            : 'border-slate-800 bg-slate-800/60 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {tag}
                      </motion.button>
                    );
                  })}
                </div>
              </motion.div>
            )}

            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[48px] flex-1 rounded-2xl border border-slate-700 bg-slate-800/70 px-4 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                Cancel
              </button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                disabled={submitting}
                onClick={() => onSubmit(corridor.id, status, cause)}
                className="flex min-h-[48px] flex-[2] items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
              >
                <Check className="h-4 w-4" />
                {submitting ? 'Updating…' : 'Submit Report'}
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
