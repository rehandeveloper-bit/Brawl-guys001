import React, { useState } from 'react';
import { LogIn, UserCheck, Shield, LogOut, X } from 'lucide-react';
import type { AuthSession } from '../game-state/types';
import { formatFirebaseAuthError } from '../multiplayer/authClient';
import type { ServerAvailability } from '../multiplayer/config';
import { soundEngine } from '../audio/soundEngine';

interface AuthModalProps {
  session: AuthSession | null;
  serverAvailability: ServerAvailability;
  defaultNickname: string;
  onGoogleLogin: (nickname?: string) => Promise<void>;
  onFacebookLogin: (nickname?: string) => Promise<void>;
  onGuestLogin: (nickname: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  session,
  serverAvailability,
  defaultNickname,
  onGoogleLogin,
  onFacebookLogin,
  onGuestLogin,
  onLogout,
  onClose,
}) => {
  const [nickname, setNickname] = useState(defaultNickname || 'Challenger');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogle = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    soundEngine.playClick();
    try {
      await onGoogleLogin(nickname.trim() || undefined);
      onClose();
    } catch (err: any) {
      setError(formatFirebaseAuthError(err, 'Google Sign-In'));
    } finally {
      setBusy(false);
    }
  };

  const handleFacebook = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    soundEngine.playClick();
    try {
      await onFacebookLogin(nickname.trim() || undefined);
      onClose();
    } catch (err: any) {
      setError(formatFirebaseAuthError(err, 'Facebook Sign-In'));
    } finally {
      setBusy(false);
    }
  };

  const handleGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    soundEngine.playClick();
    try {
      await onGuestLogin(nickname.trim() || 'GuestRunner');
      onClose();
    } catch (err: any) {
      setError(formatFirebaseAuthError(err, 'Guest Sign-In'));
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    soundEngine.playClick();
    try {
      await onLogout();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const providerBadgeText =
    session?.authType === 'google'
      ? 'Google Account (Cloud Sync)'
      : session?.authType === 'facebook'
      ? 'Facebook Account (Cloud Sync)'
      : 'Guest Profile (Cloud Sync)';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4">
      <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl p-6 text-white">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="font-display text-2xl font-bold">Challenger Account</h2>
            <p className="text-xs text-slate-400">
              {serverAvailability === 'online'
                ? 'Google, Facebook, or Guest accounts sync with Firebase.'
                : 'Your account saves progress to Firebase even offline.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onClose();
            }}
            className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center transition"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        {session ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-slate-950 border border-slate-800 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-emerald-400 flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4" />
                  {providerBadgeText}
                </span>
              </div>
              <div className="text-lg font-bold">{session.nickname}</div>
              {session.email && <div className="text-xs text-slate-400">{session.email}</div>}
              <div className="text-[11px] font-mono-nums text-slate-500 truncate">
                UID: {session.playerId}
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleLogout}
              className="w-full min-h-[44px] py-3 rounded-xl bg-slate-800 hover:bg-rose-600/80 text-white font-semibold text-sm flex items-center justify-center gap-2 transition whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                Display Name
              </label>
              <input
                type="text"
                maxLength={20}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Enter Challenger Name"
                className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleGoogle}
              className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-950 font-bold text-sm flex items-center justify-center gap-2.5 shadow transition whitespace-nowrap"
            >
              <Shield className="w-4 h-4 text-sky-600" />
              <span>{busy ? 'Signing In...' : 'Continue with Google'}</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleFacebook}
              className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-[#1877F2] hover:bg-[#166FE5] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2.5 shadow transition whitespace-nowrap"
            >
              <Shield className="w-4 h-4 text-white" />
              <span>{busy ? 'Signing In...' : 'Continue with Facebook'}</span>
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-800" />
              <span className="px-3 text-[11px] text-slate-500 font-semibold">OR</span>
              <div className="flex-grow border-t border-slate-800" />
            </div>

            <form onSubmit={handleGuest}>
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition whitespace-nowrap"
              >
                <LogIn className="w-4 h-4" />
                <span>Play as Guest</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
