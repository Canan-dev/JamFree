'use client';

import { motion } from 'framer-motion';
import Image from 'next/image';
import { useEffect, useState } from 'react';

interface SplashScreenProps {
  dataReady: boolean;
}

export function SplashScreen({ dataReady }: SplashScreenProps) {
  const [minElapsed, setMinElapsed] = useState(false);
  const [fading, setFading] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const minTimer = window.setTimeout(() => setMinElapsed(true), 1800);
    const maxTimer = window.setTimeout(() => setFading(true), 2400);

    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
    };
  }, []);

  useEffect(() => {
    if (minElapsed && dataReady) {
      setFading(true);
    }
  }, [minElapsed, dataReady]);

  useEffect(() => {
    if (!fading) return;
    const hideTimer = window.setTimeout(() => setGone(true), 520);
    return () => window.clearTimeout(hideTimer);
  }, [fading]);

  if (gone) {
    return null;
  }

  return (
    <div
      aria-label="Loading JamFree"
      className={`fixed inset-0 z-[9999] flex h-[100dvh] w-full flex-col items-center justify-center bg-[#0B101B] px-6 text-center transition-opacity duration-500 ${
        fading ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <motion.div
        initial={{ scale: 0.82, opacity: 0 }}
        animate={{ scale: [0.82, 1.04, 1], opacity: 1 }}
        transition={{ duration: 0.75, ease: 'easeOut' }}
        className="relative flex flex-col items-center"
      >
        <div className="relative">
          <div
            aria-hidden="true"
            className="absolute -inset-3 animate-pulse rounded-[2rem] bg-emerald-500/20 blur-xl"
          />
          <motion.div
            animate={{ scale: [1, 1.05, 1] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            className="relative h-28 w-28 overflow-hidden rounded-3xl border border-rose-500/40 bg-[#fa0001] shadow-2xl shadow-rose-500/25"
          >
            <Image
              src="/logo.png?v=2"
              alt="JamFree Logo"
              fill
              priority
              unoptimized
              sizes="112px"
              className="object-cover"
            />
          </motion.div>
        </div>

        <motion.h1
          initial={{ y: 10, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.25, duration: 0.35 }}
          className="mt-5 text-3xl font-bold tracking-tight text-white"
        >
          Jam<span className="text-emerald-400">Free</span>
        </motion.h1>

        <motion.p
          initial={{ y: 8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.4, duration: 0.35 }}
          className="mt-1.5 text-sm text-slate-400"
        >
          Kampala Live Traffic &amp; Smart Bypasses
        </motion.p>
      </motion.div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.55, duration: 0.3 }}
        className="mt-8 flex items-center gap-2 text-xs text-slate-400"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
        <span>Syncing Kampala corridors…</span>
      </motion.div>
    </div>
  );
}
