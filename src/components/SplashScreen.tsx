'use client';

import { AnimatePresence, motion } from 'framer-motion';
import Image from 'next/image';
import { useEffect, useState } from 'react';

const SPLASH_KEY = 'jamfree_splash_seen';

interface SplashScreenProps {
  dataReady: boolean;
}

export function SplashScreen({ dataReady }: SplashScreenProps) {
  const [visible, setVisible] = useState(false);
  const [minElapsed, setMinElapsed] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      try {
        if (!sessionStorage.getItem(SPLASH_KEY)) {
          setVisible(true);
        }
      } catch {
        // sessionStorage unavailable; skip splash
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (!visible) return;
    const minTimer = window.setTimeout(() => setMinElapsed(true), 1800);
    const maxTimer = window.setTimeout(() => {
      try {
        sessionStorage.setItem(SPLASH_KEY, '1');
      } catch {
        // ignore
      }
      setVisible(false);
    }, 3500);

    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
    };
  }, [visible]);

  useEffect(() => {
    if (visible && minElapsed && dataReady) {
      const timer = window.setTimeout(() => {
        try {
          sessionStorage.setItem(SPLASH_KEY, '1');
        } catch {
          // ignore
        }
        setVisible(false);
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [visible, minElapsed, dataReady]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="jamfree-splash"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.35, ease: 'easeOut' } }}
          className="fixed inset-0 z-[9999] flex h-[100dvh] w-full flex-col items-center justify-center bg-[#090b0e] px-6 text-center"
          aria-label="Loading JamFree"
        >
          <motion.div
            initial={{ scale: 0.82, opacity: 0 }}
            animate={{ scale: [0.82, 1.04, 1], opacity: 1 }}
            transition={{ duration: 0.75, ease: 'easeOut' }}
            className="relative flex flex-col items-center"
          >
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
              Live Kampala Traffic &amp; Smart Bypasses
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
        </motion.div>
      )}
    </AnimatePresence>
  );
}
