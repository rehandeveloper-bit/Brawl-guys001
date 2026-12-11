import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Crown, LogIn, ShieldCheck, UserRound } from 'lucide-react';
import { APP_VERSION } from '../game-state/appVersion';
import { formatFirebaseAuthError } from '../multiplayer/authClient';
import type { ServerAvailability } from '../multiplayer/config';
import { soundEngine } from '../audio/soundEngine';

interface LoginGateProps {
  defaultNickname: string;
  serverAvailability: ServerAvailability;
  onGoogleLogin: (nickname?: string) => Promise<void>;
  onFacebookLogin: (nickname?: string) => Promise<void>;
  onGuestLogin: (nickname: string) => Promise<void>;
}

const GoogleBadgeIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
    />
  </svg>
);

const FacebookBadgeIcon: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0 fill-current" aria-hidden="true">
    <path d="M22.675 0h-21.35C.597 0 0 .597 0 1.326v21.348C0 23.403.597 24 1.326 24H12.82v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116c.73 0 1.325-.597 1.325-1.326V1.326C24 .597 23.403 0 22.675 0z" />
  </svg>
);

export const LoginGate: React.FC<LoginGateProps> = ({
  defaultNickname,
  serverAvailability,
  onGoogleLogin,
  onFacebookLogin,
  onGuestLogin,
}) => {
  const [nickname, setNickname] = useState(defaultNickname || 'Challenger');
  const [busyProvider, setBusyProvider] = useState<'google' | 'facebook' | 'guest' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isBusy = busyProvider !== null;

  const handleGoogle = async () => {
    if (isBusy) return;
    setBusyProvider('google');
    setError(null);
    soundEngine.unlock();
    soundEngine.playClick();
    try {
      await onGoogleLogin(nickname.trim() || undefined);
    } catch (err: any) {
      setError(formatFirebaseAuthError(err, 'Google Sign-In'));
    } finally {
      setBusyProvider(null);
    }
  };

  const handleFacebook = async () => {
    if (isBusy) return;
    setBusyProvider('facebook');
    setError(null);
    soundEngine.unlock();
    soundEngine.playClick();
    try {
      await onFacebookLogin(nickname.trim() || undefined);
    } catch (err: any) {
      setError(formatFirebaseAuthError(err, 'Facebook Sign-In'));
    } finally {
      setBusyProvider(null);
    }
  };

  const handleGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setBusyProvider('guest');
    setError(null);
    soundEngine.unlock();
    soundEngine.playClick();
    try {
      await onGuestLogin(nickname.trim() || 'GuestRunner');
    } catch (err: any) {
      setError(formatFirebaseAuthError(err, 'Guest Sign-In'));
    } finally {
      setBusyProvider(null);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-4 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md rounded-3xl bg-slate-900/95 border-2 border-slate-800 shadow-[0_24px_64px_rgba(2,6,23,0.85)] p-6 sm:p-7 text-white"
      >
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-300 to-orange-500 border-2 border-slate-950 shadow-[0_4px_0_#78350f] flex items-center justify-center mb-3">
            <Crown className="w-8 h-8 text-slate-950 fill-amber-100" />
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white arcade-stroke-sm text-balance">
            BRAWL <span className="text-amber-300">GUYS</span>
          </h1>
          <p className="mt-1.5 text-sm text-slate-300 max-w-xs">
            Sign in to enter the arena, save progress to the cloud, and claim gifts.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200 leading-relaxed"
          >
            {error}
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label
              htmlFor="login-gate-nickname"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 mb-1.5"
            >
              <UserRound className="w-3.5 h-3.5 text-amber-300" />
              <span>Challenger Name</span>
            </label>
            <input
              id="login-gate-nickname"
              type="text"
              maxLength={20}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="Enter Display Name"
              className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-amber-400"
            />
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={handleGoogle}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-950 font-bold text-sm flex items-center justify-center gap-3 shadow-md transition whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <GoogleBadgeIcon />
            <span>
              {busyProvider === 'google' ? 'Signing in with Google...' : 'Continue with Google'}
            </span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={handleFacebook}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#1877F2] hover:bg-[#166FE5] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-3 shadow-md transition whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
          >
            <FacebookBadgeIcon />
            <span>
              {busyProvider === 'facebook' ? 'Signing in with Facebook...' : 'Continue with Facebook'}
            </span>
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-800" />
            <span className="px-3 text-[11px] font-semibold text-slate-500">OR</span>
            <div className="flex-grow border-t border-slate-800" />
          </div>

          <form onSubmit={handleGuest}>
            <button
              type="submit"
              disabled={isBusy}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl arcade-btn-yellow text-slate-950 font-display font-bold text-base flex items-center justify-center gap-2 transition whitespace-nowrap disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200"
            >
              <LogIn className="w-4 h-4 shrink-0" />
              <span>
                {busyProvider === 'guest' ? 'Creating Guest Account...' : 'Play as Guest'}
              </span>
            </button>
          </form>
        </div>

        <div className="mt-5 pt-4 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Cloud &amp; Gift Sync Ready</span>
          </span>
          <span className="font-mono-nums text-slate-500">
            v{APP_VERSION} · {serverAvailability === 'online' ? 'Online' : 'Offline Mode'}
          </span>
        </div>
      </motion.div>
    </div>
  );
};
