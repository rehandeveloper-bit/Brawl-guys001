import React from 'react';
import { motion } from 'motion/react';
import { Download, RefreshCw, Sparkles, X } from 'lucide-react';
import { APP_VERSION, type AppReleaseConfig } from '../game-state/appVersion';
import { soundEngine } from '../audio/soundEngine';

interface AppUpdateModalProps {
  release: AppReleaseConfig;
  onDismiss: () => void;
}

export const AppUpdateModal: React.FC<AppUpdateModalProps> = ({ release, onDismiss }) => {
  const handleUpdateReload = () => {
    soundEngine.playClick();
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('v', release.version);
      url.searchParams.set('_r', String(Date.now()));
      window.location.replace(url.toString());
    } catch {
      window.location.reload();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md rounded-3xl bg-slate-900 border-2 border-amber-400/70 shadow-[0_24px_64px_rgba(2,6,23,0.9)] p-6 text-white"
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-300 to-orange-500 border-2 border-slate-950 flex items-center justify-center text-slate-950 shrink-0 shadow">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <div className="text-xs font-mono-nums text-amber-300 font-bold">
                v{APP_VERSION} → v{release.version}
              </div>
              <h2 className="font-display text-2xl font-bold leading-tight text-balance">
                {release.title || 'New Update Available'}
              </h2>
            </div>
          </div>

          {!release.forceUpdate && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onDismiss();
              }}
              className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center transition shrink-0"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {release.notes && (
          <div className="rounded-2xl bg-slate-950 border border-slate-800 p-4 text-sm text-slate-200 leading-relaxed whitespace-pre-line mb-5">
            {release.notes}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleUpdateReload}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl arcade-btn-yellow text-slate-950 font-display font-bold text-base flex items-center justify-center gap-2 transition whitespace-nowrap"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Update &amp; Reload Now</span>
          </button>

          {release.apkDownloadUrl && (
            <a
              href={release.apkDownloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl arcade-btn-blue text-white font-bold text-sm flex items-center justify-center gap-2 transition whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-amber-300" />
              <span>Download Latest APK</span>
            </a>
          )}

          {!release.forceUpdate && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onDismiss();
              }}
              className="w-full min-h-[40px] py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white transition"
            >
              Remind Me Later
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
};
