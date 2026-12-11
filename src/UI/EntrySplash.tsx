import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Crown, Flame, Gamepad2, Palette, Sparkles, Zap } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';

interface EntrySplashProps {
  onComplete: () => void;
}

const LOGO_SRC = '/src/assets/images/brawl_guys_logo_1796810692971.jpg';

const BURST_PARTICLES = [
  { id: 0, x: -240, y: -130, color: 'bg-amber-300', delay: 0.25, size: 'w-3 h-3' },
  { id: 1, x: 245, y: -120, color: 'bg-sky-400', delay: 0.3, size: 'w-2.5 h-2.5' },
  { id: 2, x: -260, y: 65, color: 'bg-pink-400', delay: 0.35, size: 'w-3 h-3' },
  { id: 3, x: 265, y: 75, color: 'bg-emerald-400', delay: 0.4, size: 'w-2.5 h-2.5' },
  { id: 4, x: -155, y: -175, color: 'bg-orange-400', delay: 0.45, size: 'w-2 h-2' },
  { id: 5, x: 165, y: -170, color: 'bg-yellow-300', delay: 0.5, size: 'w-2.5 h-2.5' },
];

export const EntrySplash: React.FC<EntrySplashProps> = ({ onComplete }) => {
  const prefersReducedMotion = useReducedMotion();
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    const durationMs = prefersReducedMotion ? 1700 : 4500;
    const timer = window.setTimeout(() => {
      onComplete();
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [onComplete, prefersReducedMotion]);

  const handleEnter = () => {
    soundEngine.unlock();
    soundEngine.playClick();
    onComplete();
  };

  return (
    <motion.div
      key="entry-splash"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: prefersReducedMotion ? 1 : 1.04 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-slate-950/95 backdrop-blur-md px-4 py-5 text-white"
    >
      {/* Radial Brawl Guys stage spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 38%, rgba(250, 204, 21, 0.24) 0%, rgba(14, 165, 233, 0.28) 34%, rgba(2, 6, 23, 0.97) 78%)',
        }}
      />

      {/* Triple shockwave burst rings */}
      {!prefersReducedMotion && (
        <>
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0.85, scale: 0.3 }}
            animate={{ opacity: 0, scale: 2.5 }}
            transition={{ duration: 1.35, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none absolute w-72 h-72 rounded-full border-4 border-amber-300/70"
          />
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0.65, scale: 0.28 }}
            animate={{ opacity: 0, scale: 2.15 }}
            transition={{ duration: 1.55, ease: [0.16, 1, 0.3, 1], delay: 0.14 }}
            className="pointer-events-none absolute w-64 h-64 rounded-full border-4 border-sky-400/60"
          />
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0.5, scale: 0.25 }}
            animate={{ opacity: 0, scale: 1.85 }}
            transition={{ duration: 1.7, ease: [0.16, 1, 0.3, 1], delay: 0.26 }}
            className="pointer-events-none absolute w-56 h-56 rounded-full border-4 border-pink-400/50"
          />

          {BURST_PARTICLES.map((p) => (
            <motion.div
              key={p.id}
              aria-hidden="true"
              initial={{ opacity: 0, x: 0, y: 0, scale: 0.4, rotate: 0 }}
              animate={{
                opacity: [0, 1, 0.9, 0],
                x: p.x,
                y: p.y,
                scale: [0.5, 1.25, 0.9],
                rotate: 220,
              }}
              transition={{ duration: 2.1, ease: [0.16, 1, 0.3, 1], delay: p.delay }}
              className={`pointer-events-none absolute rounded-sm border border-slate-950 ${p.color} ${p.size}`}
            />
          ))}
        </>
      )}

      {/* Main Centered Brawl Guys Reveal */}
      <div className="relative z-10 flex w-full max-w-2xl flex-col items-center text-center">
        {/* Dynamic BRAWL GUYS Title Slam Banner */}
        <div className="mb-3 flex items-center justify-center gap-2.5 sm:gap-3">
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: -48, scale: 1.35, rotate: -6 }}
            animate={{ opacity: 1, x: 0, scale: 1, rotate: -2 }}
            transition={{ type: 'spring', stiffness: 320, damping: 16, delay: 0.05 }}
            className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white arcade-stroke select-none"
          >
            BRAWL
          </motion.div>

          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -32, scale: 0.4, rotate: -25 }}
            animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 280, damping: 14, delay: 0.16 }}
            className="flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-orange-500 border-2 border-slate-950 shadow-[0_4px_0_#78350f]"
          >
            <Crown className="h-6 w-6 sm:h-7 sm:w-7 text-slate-950 fill-amber-200" />
          </motion.div>

          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: 48, scale: 1.35, rotate: 6 }}
            animate={{ opacity: 1, x: 0, scale: 1, rotate: 2 }}
            transition={{ type: 'spring', stiffness: 320, damping: 16, delay: 0.12 }}
            className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-amber-300 arcade-stroke select-none"
          >
            GUYS
          </motion.div>
        </div>

        {/* Animated Logo Centerpiece */}
        <motion.div
          initial={
            prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, y: 30, scale: 0.72, rotate: -2 }
          }
          animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 250, damping: 18, delay: 0.14 }}
          className="relative w-full max-w-xl"
        >
          {/* Animated outer Brawl aura */}
          {!prefersReducedMotion && (
            <motion.div
              aria-hidden="true"
              animate={{
                scale: [1, 1.05, 1],
                opacity: [0.6, 0.9, 0.6],
              }}
              transition={{ duration: 2.3, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute -inset-2 rounded-[28px] bg-gradient-to-r from-amber-400/55 via-sky-400/45 to-pink-500/55 blur-xl"
            />
          )}

          {/* Twinkling corner arcade badges */}
          {!prefersReducedMotion && (
            <>
              <motion.div
                aria-hidden="true"
                initial={{ opacity: 0, scale: 0 }}
                animate={{
                  opacity: [0, 1, 0.5, 1],
                  scale: [0.5, 1.15, 0.9, 1.1],
                  rotate: [0, 20, -10, 15],
                }}
                transition={{ duration: 2.1, repeat: Infinity, delay: 0.35 }}
                className="pointer-events-none absolute -top-3 -left-3 z-20 flex h-9 w-9 items-center justify-center rounded-xl bg-amber-300 border-2 border-slate-950 shadow-[0_3px_0_#78350f]"
              >
                <Zap className="h-5 w-5 text-slate-950 fill-orange-500" />
              </motion.div>
              <motion.div
                aria-hidden="true"
                initial={{ opacity: 0, scale: 0 }}
                animate={{
                  opacity: [0, 1, 0.5, 1],
                  scale: [0.5, 1.15, 0.9, 1.1],
                  rotate: [0, -18, 12, -14],
                }}
                transition={{ duration: 2.3, repeat: Infinity, delay: 0.55 }}
                className="pointer-events-none absolute -top-3 -right-3 z-20 flex h-9 w-9 items-center justify-center rounded-xl bg-sky-300 border-2 border-slate-950 shadow-[0_3px_0_#0c4a6e]"
              >
                <Flame className="h-5 w-5 text-slate-950 fill-pink-500" />
              </motion.div>
            </>
          )}

          <div className="relative aspect-video w-full overflow-hidden rounded-3xl border-[4px] border-slate-950 bg-slate-900 shadow-[0_16px_44px_rgba(250,204,21,0.28),0_8px_0_#0f172a]">
            {!imgError ? (
              <motion.img
                src={LOGO_SRC}
                alt="Brawl Guys Logo"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                animate={
                  prefersReducedMotion
                    ? undefined
                    : {
                        scale: [1.02, 1.075, 1.02],
                        y: [0, -5, 0],
                        rotate: [-0.4, 0.4, -0.4],
                      }
                }
                transition={{
                  duration: 3.2,
                  repeat: Infinity,
                  ease: 'easeInOut',
                }}
                className="h-full w-full object-cover select-none"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-sky-500 via-blue-600 to-indigo-800 px-6">
                <Crown className="mb-2 h-12 w-12 text-amber-300 drop-shadow-[0_3px_0_#0f172a]" />
                <div className="font-display text-4xl sm:text-6xl font-bold tracking-tight text-white arcade-stroke">
                  BRAWL <span className="text-amber-300">GUYS</span>
                </div>
              </div>
            )}

            {/* Glossy diagonal sheen sweep across the logo */}
            {!prefersReducedMotion && (
              <motion.div
                aria-hidden="true"
                initial={{ x: '-140%' }}
                animate={{ x: '260%' }}
                transition={{
                  duration: 1.15,
                  ease: [0.22, 1, 0.36, 1],
                  delay: 0.4,
                  repeat: 1,
                  repeatDelay: 1.1,
                }}
                style={{ willChange: 'transform' }}
                className="pointer-events-none absolute inset-y-0 left-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/45 to-transparent"
              />
            )}

            {/* Crisp inner highlight border */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-[20px] ring-1 ring-inset ring-white/30"
            />
          </div>
        </motion.div>

        {/* Brawl Guys Credits Card */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 22, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1], delay: 0.5 }}
          className="mt-4 w-full max-w-md rounded-2xl arcade-panel-blue px-5 sm:px-6 py-3.5 text-left"
        >
          <div className="border-b border-white/20 pb-2 mb-2.5 flex items-center justify-between">
            <span className="font-display text-sm sm:text-base font-bold tracking-wide text-amber-300 arcade-stroke-sm flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-amber-300" />
              Game Credits
            </span>
            <span className="text-xs font-semibold text-sky-100/90">
              Brawl Guys
            </span>
          </div>

          <div className="space-y-2.5">
            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1], delay: 0.72 }}
              className="flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Gamepad2 className="h-5 w-5 text-amber-300 shrink-0" />
                <span className="text-xs sm:text-sm font-bold tracking-wide text-sky-100">
                  Developer &amp; Coder
                </span>
              </div>
              <span className="font-display text-lg sm:text-xl font-bold text-white arcade-stroke-sm whitespace-nowrap shrink-0">
                Sahil
              </span>
            </motion.div>

            <div className="h-px bg-white/15" />

            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1], delay: 0.9 }}
              className="flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Palette className="h-5 w-5 text-pink-300 shrink-0" />
                <span className="text-xs sm:text-sm font-bold tracking-wide text-sky-100">
                  Characters Designer
                </span>
              </div>
              <span className="font-display text-lg sm:text-xl font-bold text-amber-300 arcade-stroke-sm whitespace-nowrap shrink-0">
                Shreyanshi
              </span>
            </motion.div>
          </div>
        </motion.div>

        {/* Smooth Progress Bar + Enter Button */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3, delay: 0.65 }}
          className="mt-4 flex w-full max-w-md flex-col items-center gap-3"
        >
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900/90 border border-white/15">
            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{
                duration: prefersReducedMotion ? 1.5 : 4.25,
                ease: 'linear',
              }}
              style={{ transformOrigin: 'left center' }}
              className="h-full w-full bg-gradient-to-r from-amber-300 via-orange-400 to-sky-400"
            />
          </div>

          <button
            type="button"
            onClick={handleEnter}
            className="min-h-[44px] px-6 py-2.5 rounded-2xl arcade-btn-yellow font-display text-base font-bold text-white arcade-stroke-sm flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <span>Enter Brawl Guys</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </button>
        </motion.div>
      </div>
    </motion.div>
  );
};
