import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Coins,
  Copy,
  Crown,
  Gift,
  RefreshCw,
  Rocket,
  Search,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  ACCESSORIES,
  CELEBRATIONS,
  COSTUMES,
  PLAYABLE_CHARACTERS,
  SKINS,
  VICTORY_POSES,
} from '../game-state/gameData';
import { APP_VERSION, type AppReleaseConfig } from '../game-state/appVersion';
import {
  type CloudPlayerSummary,
  fetchAllCloudPlayers,
  saveAppReleaseConfig,
  sendAdminGiftToPlayer,
} from '../firebase';
import { soundEngine } from '../audio/soundEngine';

interface AdminGiftModalProps {
  currentRelease: AppReleaseConfig | null;
  onClose: () => void;
}

type ItemTab = 'characters' | 'emotes' | 'poses' | 'skins' | 'costumes' | 'accessories';

export const AdminGiftModal: React.FC<AdminGiftModalProps> = ({ currentRelease, onClose }) => {
  const [activeTab, setActiveTab] = useState<'gift' | 'release'>('gift');

  // Player list & gift state
  const [players, setPlayers] = useState<CloudPlayerSummary[]>([]);
  const [loadingPlayers, setLoadingPlayers] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [targetUid, setTargetUid] = useState('');
  const [copiedUid, setCopiedUid] = useState<string | null>(null);

  const [coins, setCoins] = useState<number>(1000);
  const [crowns, setCrowns] = useState<number>(0);
  const [xp, setXp] = useState<number>(0);
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const [itemTab, setItemTab] = useState<ItemTab>('characters');
  const [message, setMessage] = useState('Special reward from the Brawl Guys owner!');
  const [sendingGift, setSendingGift] = useState(false);
  const [giftStatus, setGiftStatus] = useState<{ ok: boolean; text: string } | null>(null);

  // Release notice state
  const suggestedNextVersion = useMemo(() => {
    const base = currentRelease?.version || APP_VERSION;
    const parts = base.split('.').map((n) => Number(n) || 0);
    return `${parts[0] ?? 1}.${(parts[1] ?? 1) + 1}.0`;
  }, [currentRelease?.version]);

  const [relVersion, setRelVersion] = useState(currentRelease?.version || suggestedNextVersion);
  const [relTitle, setRelTitle] = useState(
    currentRelease?.title || 'New Brawl Guys Update Ready!'
  );
  const [relNotes, setRelNotes] = useState(
    currentRelease?.notes ||
      'New login screen, Firebase gifts, bug fixes, and smoother multiplayer rooms.'
  );
  const [relForce, setRelForce] = useState<boolean>(currentRelease?.forceUpdate ?? false);
  const [relApkUrl, setRelApkUrl] = useState<string>(currentRelease?.apkDownloadUrl ?? '');
  const [savingRelease, setSavingRelease] = useState(false);
  const [releaseStatus, setReleaseStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const loadPlayers = async () => {
    setLoadingPlayers(true);
    try {
      const list = await fetchAllCloudPlayers();
      setPlayers(list);
      if (list.length > 0 && !targetUid) {
        setTargetUid(list[0].uid);
      }
    } catch (err: any) {
      setGiftStatus({ ok: false, text: err?.message || 'Unable to load Firebase players.' });
    } finally {
      setLoadingPlayers(false);
    }
  };

  useEffect(() => {
    void loadPlayers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredPlayers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return players;
    return players.filter(
      (p) => p.nickname.toLowerCase().includes(q) || p.uid.toLowerCase().includes(q)
    );
  }, [players, searchTerm]);

  const itemChoices = useMemo(() => {
    if (itemTab === 'characters') {
      return PLAYABLE_CHARACTERS.filter((c) => c.id !== 'char-classic').map((c) => ({
        id: c.id,
        name: c.name,
        tag: c.royaleExclusive ? 'Royale' : c.rarity,
      }));
    }
    if (itemTab === 'emotes') {
      return CELEBRATIONS.filter((c) => c.id !== 'celeb-cheer').map((c) => ({
        id: c.id,
        name: c.name,
        tag: c.royaleExclusive ? 'Royale' : c.rarity,
      }));
    }
    if (itemTab === 'poses') {
      return VICTORY_POSES.filter((p) => p.id !== 'pose-champion').map((p) => ({
        id: p.id,
        name: p.name,
        tag: p.royaleExclusive ? 'Royale' : p.rarity,
      }));
    }
    if (itemTab === 'skins') {
      return SKINS.map((s) => ({ id: s.id, name: s.name, tag: s.rarity }));
    }
    if (itemTab === 'costumes') {
      return COSTUMES.filter((c) => c.id !== 'costume-none').map((c) => ({
        id: c.id,
        name: c.name,
        tag: c.rarity,
      }));
    }
    return ACCESSORIES.filter((a) => a.id !== 'hat-none' && a.id !== 'trail-none').map((a) => ({
      id: a.id,
      name: a.name,
      tag: a.type === 'hat' ? 'Hat' : 'Trail',
    }));
  }, [itemTab]);

  const toggleItem = (id: string) => {
    soundEngine.playClick();
    setSelectedItems((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSendGift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sendingGift) return;
    setSendingGift(true);
    setGiftStatus(null);
    soundEngine.playClick();
    try {
      const giftId = await sendAdminGiftToPlayer({
        targetUid,
        coins,
        crowns,
        xp,
        items: selectedItems,
        message,
      });
      setGiftStatus({
        ok: true,
        text: `Gift delivered (${giftId})! The player receives it automatically when online or on next login.`,
      });
      setSelectedItems([]);
    } catch (err: any) {
      setGiftStatus({ ok: false, text: err?.message || 'Could not send gift.' });
    } finally {
      setSendingGift(false);
    }
  };

  const handleSaveRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRelease) return;
    setSavingRelease(true);
    setReleaseStatus(null);
    soundEngine.playClick();
    try {
      await saveAppReleaseConfig({
        version: relVersion,
        title: relTitle,
        notes: relNotes,
        forceUpdate: relForce,
        apkDownloadUrl: relApkUrl,
      });
      setReleaseStatus({
        ok: true,
        text: `Update notice v${relVersion.trim()} published to Firebase! Friends' APKs will show the Update popup immediately.`,
      });
    } catch (err: any) {
      setReleaseStatus({ ok: false, text: err?.message || 'Failed to save release notice.' });
    } finally {
      setSavingRelease(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/88 p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl p-5 sm:p-6 text-white max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-300 to-orange-500 border-2 border-slate-950 flex items-center justify-center text-slate-950 shadow">
              <Gift className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold">
                Owner Console · Gifts &amp; APK Updates
              </h2>
              <p className="text-xs text-slate-400">
                Send rewards to any Firebase player ID or push an APK update prompt
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-950 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setActiveTab('gift');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${
                  activeTab === 'gift'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Gift className="w-3.5 h-3.5" />
                <span>Gift Player</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setActiveTab('release');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${
                  activeTab === 'release'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Rocket className="w-3.5 h-3.5" />
                <span>APK Update Notice</span>
              </button>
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
        </div>

        {/* Body */}
        <div className="overflow-y-auto pt-4 pr-1 space-y-5 flex-1">
          {activeTab === 'gift' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Players Directory */}
              <div className="lg:col-span-5 rounded-2xl bg-slate-950 border border-slate-800 p-4 flex flex-col gap-3 max-h-[540px]">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">Saved Firebase Accounts ({players.length})</h3>
                  <button
                    type="button"
                    onClick={() => void loadPlayers()}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                    title="Refresh Players"
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingPlayers ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search name or UID..."
                    className="w-full rounded-xl bg-slate-900 border border-slate-700 pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                  {loadingPlayers ? (
                    <div className="text-xs text-slate-400 py-8 text-center">
                      Loading players from Firebase...
                    </div>
                  ) : filteredPlayers.length === 0 ? (
                    <div className="text-xs text-slate-500 py-8 text-center">
                      No matching players found yet.
                    </div>
                  ) : (
                    filteredPlayers.map((p) => {
                      const selected = targetUid === p.uid;
                      return (
                        <div
                          key={p.uid}
                          className={`rounded-xl p-2.5 border transition cursor-pointer ${
                            selected
                              ? 'bg-amber-400/12 border-amber-400'
                              : 'bg-slate-900 border-slate-800 hover:border-slate-700'
                          }`}
                          onClick={() => setTargetUid(p.uid)}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-sm truncate">{p.nickname}</span>
                            <span className="text-[11px] font-semibold text-sky-300 capitalize">
                              {p.authProvider}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400 font-mono-nums">
                            <span>
                              {p.coins}c · {p.crowns}cr · Lv.{p.level}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigator.clipboard?.writeText(p.uid).catch(() => {});
                                setCopiedUid(p.uid);
                                setTimeout(() => setCopiedUid(null), 1400);
                              }}
                              className="inline-flex items-center gap-1 text-slate-400 hover:text-amber-300"
                              title="Copy Player UID"
                            >
                              {copiedUid === p.uid ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span className="truncate max-w-[92px]">{p.uid}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Gift Builder Form */}
              <form onSubmit={handleSendGift} className="lg:col-span-7 space-y-4">
                {giftStatus && (
                  <div
                    className={`rounded-xl px-3.5 py-2.5 text-xs border ${
                      giftStatus.ok
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                        : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                    }`}
                  >
                    {giftStatus.text}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Target Player UID
                  </label>
                  <input
                    type="text"
                    required
                    value={targetUid}
                    onChange={(e) => setTargetUid(e.target.value)}
                    placeholder="Select player on left or paste Firebase UID"
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-xs font-mono-nums text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                {/* Currency Rewards */}
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="flex items-center gap-1 text-xs font-semibold text-slate-300 mb-1">
                      <Coins className="w-3.5 h-3.5 text-amber-300" />
                      <span>Coins</span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1000000}
                      value={coins}
                      onChange={(e) => setCoins(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm font-mono-nums text-white"
                    />
                  </div>
                  <div>
                    <label className="flex items-center gap-1 text-xs font-semibold text-slate-300 mb-1">
                      <Crown className="w-3.5 h-3.5 text-emerald-300" />
                      <span>Crowns</span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={crowns}
                      onChange={(e) => setCrowns(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm font-mono-nums text-white"
                    />
                  </div>
                  <div>
                    <label className="flex items-center gap-1 text-xs font-semibold text-slate-300 mb-1">
                      <Sparkles className="w-3.5 h-3.5 text-sky-300" />
                      <span>XP Bonus</span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1000000}
                      value={xp}
                      onChange={(e) => setXp(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm font-mono-nums text-white"
                    />
                  </div>
                </div>

                {/* Preset quick add buttons */}
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: '+1,000 Coins', fn: () => setCoins((c) => c + 1000) },
                    { label: '+5,000 Coins', fn: () => setCoins((c) => c + 5000) },
                    { label: '+10 Crowns', fn: () => setCrowns((c) => c + 10) },
                    { label: '+1,000 XP', fn: () => setXp((x) => x + 1000) },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={preset.fn}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-amber-200 transition whitespace-nowrap"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                {/* Item Unlocks */}
                <div className="rounded-2xl bg-slate-950 border border-slate-800 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-200">
                      Unlock Items ({selectedItems.length} selected)
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          ['characters', 'Characters'],
                          ['emotes', 'Emotes'],
                          ['poses', 'Poses'],
                          ['skins', 'Skins'],
                          ['costumes', 'Outfits'],
                          ['accessories', 'Hats/Trails'],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setItemTab(key)}
                          className={`px-2 py-1 rounded-md text-[11px] font-semibold transition ${
                            itemTab === key
                              ? 'bg-sky-500 text-slate-950'
                              : 'bg-slate-900 text-slate-400 hover:text-white'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-40 overflow-y-auto pr-1">
                    {itemChoices.map((item) => {
                      const active = selectedItems.includes(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => toggleItem(item.id)}
                          className={`px-2.5 py-1.5 rounded-lg border text-left text-xs transition ${
                            active
                              ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                              : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <div className="font-bold truncate">{item.name}</div>
                          <div className="text-[10px] text-slate-400">
                            {item.tag} · {item.id}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Gift Message
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <button
                  type="submit"
                  disabled={sendingGift || !targetUid.trim()}
                  className="w-full min-h-[46px] rounded-xl arcade-btn-yellow text-slate-950 font-display font-bold text-base flex items-center justify-center gap-2 transition disabled:opacity-60"
                >
                  <Send className="w-4 h-4" />
                  <span>{sendingGift ? 'Sending Gift...' : 'Send Gift to Firebase ID'}</span>
                </button>

                <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-[11px] text-slate-400 leading-relaxed">
                  <strong className="text-slate-200">Direct Firebase Console Tip:</strong> You can also
                  add a doc inside <code className="text-sky-300">users/&lt;uid&gt;/gifts/&lt;id&gt;</code>{' '}
                  with <code className="text-amber-300">coins</code>,{' '}
                  <code className="text-amber-300">crowns</code>,{' '}
                  <code className="text-amber-300">items: [&quot;char-kritika&quot;]</code>, and{' '}
                  <code className="text-amber-300">claimed: false</code>—or edit{' '}
                  <code className="text-sky-300">users/&lt;uid&gt;</code> directly.
                </div>
              </form>
            </div>
          ) : (
            <form onSubmit={handleSaveRelease} className="max-w-2xl mx-auto space-y-4">
              {releaseStatus && (
                <div
                  className={`rounded-xl px-4 py-3 text-xs border ${
                    releaseStatus.ok
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                      : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                  }`}
                >
                  {releaseStatus.text}
                </div>
              )}

              <div className="rounded-2xl bg-slate-950 border border-slate-800 p-4 text-xs text-slate-300 space-y-1.5">
                <div className="font-bold text-amber-300">
                  How to update your friends&apos; website-link APK:
                </div>
                <p>
                  1. Click <strong>Publish</strong> in AI Studio so the live game URL gets your newest code.
                </p>
                <p>
                  2. Bump the version below (current APK bundle is{' '}
                  <span className="font-mono-nums text-sky-300">v{APP_VERSION}</span>
                  {currentRelease?.version
                    ? `, Firestore release is v${currentRelease.version}`
                    : ''}
                  ) so already-open APKs display an instant <strong>Update Now</strong> popup!
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    New Version (e.g. 1.2.0)
                  </label>
                  <input
                    type="text"
                    required
                    value={relVersion}
                    onChange={(e) => setRelVersion(e.target.value)}
                    placeholder="1.2.0"
                    className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-sm font-mono-nums text-white focus:outline-none focus:border-sky-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Popup Headline
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={relTitle}
                    onChange={(e) => setRelTitle(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-sky-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  What&apos;s New (Release Notes)
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={relNotes}
                  onChange={(e) => setRelNotes(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-sky-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Optional New APK Download Link (only needed if you ever change app icon/name)
                </label>
                <input
                  type="url"
                  maxLength={300}
                  value={relApkUrl}
                  onChange={(e) => setRelApkUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-xs font-mono-nums text-white focus:outline-none focus:border-sky-400"
                />
              </div>

              <label className="flex items-center justify-between gap-3 rounded-xl bg-slate-950 border border-slate-800 px-4 py-3 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-white">Require Immediate Update</div>
                  <div className="text-[11px] text-slate-400">
                    Hides the &quot;Later&quot; button until players tap Update Now
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={relForce}
                  onChange={(e) => setRelForce(e.target.checked)}
                  className="w-4 h-4 accent-sky-400"
                />
              </label>

              <button
                type="submit"
                disabled={savingRelease}
                className="w-full min-h-[46px] rounded-xl arcade-btn-blue text-white font-display font-bold text-base flex items-center justify-center gap-2 transition disabled:opacity-60"
              >
                <Rocket className="w-4 h-4 text-amber-300" />
                <span>{savingRelease ? 'Publishing Notice...' : 'Publish Live Update Notice'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
