import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Coins,
  Crown,
  Dices,
  Flame,
  Package,
  Plus,
  Sparkles,
  Star,
  Ticket,
  Trophy,
  User,
  X,
} from 'lucide-react';
import {
  LUCK_ROYALE_MULTI_COST,
  LUCK_ROYALE_MULTI_COUNT,
  LUCK_ROYALE_POOL,
  LUCK_ROYALE_SINGLE_COST,
  getCelebrationById,
  getCharacterById,
  getLevelFromXp,
  getVictoryPoseById,
} from '../game-state/gameData';
import type {
  CharacterAnimState,
  CosmeticRarity,
  LuckRoyaleRewardDef,
  LuckRoyaleSpinOutcome,
  PlayerProfile,
} from '../game-state/types';
import { CharacterPreview3D } from './CharacterPreview3D';
import { soundEngine } from '../audio/soundEngine';

interface LuckRoyaleModalProps {
  profile: PlayerProfile;
  luckPity: number;
  onSpin: (count: 1 | 5 | 11) => Promise<{
    outcomes: LuckRoyaleSpinOutcome[];
    costPaid: number;
    nextLuckPity: number;
  }>;
  onEquipReward: (reward: LuckRoyaleRewardDef) => Promise<void> | void;
  onClose: () => void;
}

type RoyaleTabId = 'luck' | 'character' | 'gold' | 'emote' | 'faded';

interface RoyaleTabDef {
  id: RoyaleTabId;
  label: string;
  headline: string;
  gradient: string;
  icon: 'crown' | 'user' | 'coins' | 'star' | 'sparkles';
}

const ROYALE_TABS: RoyaleTabDef[] = [
  {
    id: 'luck',
    label: 'Luck Royale',
    headline: 'LUCK ROYALE',
    gradient: 'from-violet-600 via-purple-600 to-fuchsia-600',
    icon: 'crown',
  },
  {
    id: 'character',
    label: 'Character Royale',
    headline: 'CHARACTER ROYALE',
    gradient: 'from-sky-500 via-blue-600 to-indigo-700',
    icon: 'user',
  },
  {
    id: 'gold',
    label: 'Filler & Gold',
    headline: 'FILLER & GOLD ROYALE',
    gradient: 'from-amber-400 via-amber-500 to-orange-600',
    icon: 'coins',
  },
  {
    id: 'emote',
    label: 'Emote Royale',
    headline: 'EMOTE ROYALE',
    gradient: 'from-fuchsia-600 via-purple-700 to-indigo-800',
    icon: 'star',
  },
  {
    id: 'faded',
    label: 'Faded Wheel',
    headline: 'FADED WHEEL',
    gradient: 'from-purple-600 via-fuchsia-600 to-pink-600',
    icon: 'sparkles',
  },
];

const FEATURED_LUCK_IDS = new Set([
  'lr-mahi',
  'lr-kritika',
  'lr-disha',
  'lr-galaxy-titan',
  'lr-inferno-blaze',
  'lr-shreyanshi',
  'lr-moonwalk',
  'lr-throne-sit',
  'lr-matrix-arch',
  'lr-ninja-flurry',
  'lr-star-spin',
  'lr-trophy-dab',
  'lr-filler-wrapper',
  'lr-filler-chicken',
  'lr-filler-shoes',
  'lr-coins-mega',
]);

function getRewardsForTab(tabId: RoyaleTabId): LuckRoyaleRewardDef[] {
  if (tabId === 'character') {
    return LUCK_ROYALE_POOL.filter((r) => r.type === 'character');
  }
  if (tabId === 'emote') {
    return LUCK_ROYALE_POOL.filter(
      (r) => r.type === 'celebration' || r.type === 'victoryPose'
    );
  }
  if (tabId === 'gold') {
    return LUCK_ROYALE_POOL.filter(
      (r) => r.type === 'filler' || r.type === 'coins'
    );
  }
  if (tabId === 'faded') {
    return LUCK_ROYALE_POOL.filter((r) => r.rarity === 'Legendary');
  }
  const featured = LUCK_ROYALE_POOL.filter((r) => FEATURED_LUCK_IDS.has(r.id));
  return featured.length > 0 ? featured : LUCK_ROYALE_POOL.slice(0, 16);
}

function isRewardOwned(profile: PlayerProfile, reward: LuckRoyaleRewardDef): boolean {
  if (!reward.itemId) return false;
  if (reward.type === 'character') return profile.unlockedCharacters.includes(reward.itemId);
  if (reward.type === 'celebration') return profile.unlockedCelebrations.includes(reward.itemId);
  if (reward.type === 'victoryPose') return profile.unlockedVictoryPoses.includes(reward.itemId);
  return false;
}

function isRewardEquipped(profile: PlayerProfile, reward: LuckRoyaleRewardDef): boolean {
  if (!reward.itemId) return false;
  if (reward.type === 'character') return profile.equippedCharacterId === reward.itemId;
  if (reward.type === 'celebration') return profile.equippedCelebrationId === reward.itemId;
  if (reward.type === 'victoryPose') return profile.equippedVictoryPoseId === reward.itemId;
  return false;
}

function rarityTextClass(rarity: CosmeticRarity): string {
  if (rarity === 'Legendary') return 'text-amber-300';
  if (rarity === 'Epic') return 'text-fuchsia-300';
  if (rarity === 'Rare') return 'text-sky-300';
  return 'text-slate-300';
}

function rarityBgTint(rarity: CosmeticRarity): string {
  if (rarity === 'Legendary') return 'from-amber-500/20 via-purple-950/75 to-slate-950/95';
  if (rarity === 'Epic') return 'from-fuchsia-500/20 via-indigo-950/75 to-slate-950/95';
  return 'from-sky-500/15 via-slate-900/80 to-slate-950/95';
}

function rewardTypeLabel(reward: LuckRoyaleRewardDef): string {
  if (reward.type === 'character') return 'Special Character';
  if (reward.type === 'celebration') return 'Finish Emote';
  if (reward.type === 'victoryPose') return 'Victory Pose';
  if (reward.type === 'filler') return 'Consolation Scrap';
  return 'Arena Coins';
}

export const LuckRoyaleModal: React.FC<LuckRoyaleModalProps> = ({
  profile,
  luckPity,
  onSpin,
  onEquipReward,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const levelInfo = useMemo(() => getLevelFromXp(profile.xp), [profile.xp]);

  const [activeTab, setActiveTab] = useState<RoyaleTabId>('luck');
  const [selectedReward, setSelectedReward] = useState<LuckRoyaleRewardDef>(LUCK_ROYALE_POOL[0]);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [showPrizeDetails, setShowPrizeDetails] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [outcomes, setOutcomes] = useState<LuckRoyaleSpinOutcome[] | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [equippingId, setEquippingId] = useState<string | null>(null);

  const chaseTimerRef = useRef<number | null>(null);
  const finishTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (chaseTimerRef.current !== null) window.clearInterval(chaseTimerRef.current);
      if (finishTimerRef.current !== null) window.clearTimeout(finishTimerRef.current);
    };
  }, []);

  const currentTabMeta = useMemo(
    () => ROYALE_TABS.find((t) => t.id === activeTab) ?? ROYALE_TABS[0],
    [activeTab]
  );

  // Build visible grid items based on sidebar Royale tab (curated 4x4 on main Luck Royale)
  const visibleRewards = useMemo(() => getRewardsForTab(activeTab), [activeTab]);

  // Keep selectedReward relevant when tab changes (while idle)
  const handleSelectTab = (tabId: RoyaleTabId) => {
    if (isSpinning) return;
    soundEngine.playClick();
    setActiveTab(tabId);
    setOutcomes(null);
    const poolForTab = getRewardsForTab(tabId);
    if (poolForTab.length > 0 && !poolForTab.some((r) => r.id === selectedReward.id)) {
      setSelectedReward(poolForTab[0]);
    }
  };

  const previewProps = useMemo(() => {
    let characterId = profile.equippedCharacterId;
    let skinId = profile.equippedSkinId;
    let hatId = profile.equippedHatId;
    let costumeId = profile.equippedCostumeId;
    let faceId = profile.equippedFaceId;
    let celebrationId = profile.equippedCelebrationId;
    let victoryPoseId = profile.equippedVictoryPoseId;
    let animState: CharacterAnimState = 'victory';

    if (selectedReward.type === 'character' && selectedReward.itemId) {
      characterId = selectedReward.itemId;
      skinId = 'bumble-bean';
      hatId = 'hat-none';
      costumeId = 'costume-none';
      faceId = 'face-classic';
      animState = 'idle';
    } else if (selectedReward.type === 'celebration' && selectedReward.itemId) {
      celebrationId = selectedReward.itemId;
      animState = 'celebrate';
    } else if (selectedReward.type === 'victoryPose' && selectedReward.itemId) {
      victoryPoseId = selectedReward.itemId;
      animState = 'victory';
    } else if (selectedReward.type === 'coins') {
      animState = 'celebrate';
    } else if (selectedReward.type === 'filler') {
      animState = 'idle';
    }

    return {
      characterId,
      skinId,
      hatId,
      costumeId,
      faceId,
      celebrationId,
      victoryPoseId,
      animState,
    };
  }, [
    profile.equippedCharacterId,
    profile.equippedSkinId,
    profile.equippedHatId,
    profile.equippedCostumeId,
    profile.equippedFaceId,
    profile.equippedCelebrationId,
    profile.equippedVictoryPoseId,
    selectedReward,
  ]);

  const selectedCharDetail =
    selectedReward.type === 'character' && selectedReward.itemId
      ? getCharacterById(selectedReward.itemId)
      : null;
  const selectedCelebDetail =
    selectedReward.type === 'celebration' && selectedReward.itemId
      ? getCelebrationById(selectedReward.itemId)
      : null;
  const selectedPoseDetail =
    selectedReward.type === 'victoryPose' && selectedReward.itemId
      ? getVictoryPoseById(selectedReward.itemId)
      : null;

  const handleSpin = async (count: 1 | 11) => {
    if (isSpinning) return;
    const cost = count === 11 ? LUCK_ROYALE_MULTI_COST : LUCK_ROYALE_SINGLE_COST;
    if (profile.coins < cost) {
      setErrorMsg(
        `Insufficient Arena Coins! Need ${cost.toLocaleString()} Coins for ${
          count === 11 ? '10+1 Spins' : '1 Spin'
        }.`
      );
      return;
    }

    setErrorMsg(null);
    setOutcomes(null);
    setIsSpinning(true);
    soundEngine.unlock();
    soundEngine.playClick();

    try {
      const result = await onSpin(count);
      const featuredOutcome =
        result.outcomes.find((o) => o.isNewUnlock && o.reward.rarity === 'Legendary') ??
        result.outcomes.find((o) => o.isNewUnlock) ??
        result.outcomes[0];

      const finishReveal = () => {
        if (chaseTimerRef.current !== null) {
          window.clearInterval(chaseTimerRef.current);
          chaseTimerRef.current = null;
        }
        setHighlightedId(null);
        setSelectedReward(featuredOutcome.reward);
        setOutcomes(result.outcomes);
        setIsSpinning(false);
        const wonBig = result.outcomes.some(
          (o) => o.isNewUnlock || o.reward.rarity === 'Legendary'
        );
        if (wonBig) {
          soundEngine.playVictory();
        } else {
          soundEngine.playPurchase();
        }
      };

      if (prefersReducedMotion || visibleRewards.length === 0) {
        finishReveal();
        return;
      }

      // Grid roulette cursor chase effect across visible prize tiles
      let step = 0;
      const totalSteps = 16;
      chaseTimerRef.current = window.setInterval(() => {
        const idx = step % visibleRewards.length;
        setHighlightedId(visibleRewards[idx].id);
        if (step % 2 === 0) soundEngine.playClick();
        step++;
        if (step >= totalSteps && chaseTimerRef.current !== null) {
          window.clearInterval(chaseTimerRef.current);
          chaseTimerRef.current = null;
          setHighlightedId(featuredOutcome.reward.id);
        }
      }, 95);

      finishTimerRef.current = window.setTimeout(finishReveal, 1700);
    } catch (err) {
      setIsSpinning(false);
      setHighlightedId(null);
      setErrorMsg((err as Error).message || 'Unable to complete spin.');
    }
  };

  const handleEquip = async (reward: LuckRoyaleRewardDef) => {
    if (!reward.itemId || reward.type === 'coins' || reward.type === 'filler') return;
    setEquippingId(reward.id);
    soundEngine.playClick();
    try {
      await onEquipReward(reward);
      setSelectedReward(reward);
    } finally {
      setEquippingId(null);
    }
  };

  const pityPct = Math.min(100, Math.round((luckPity / 10) * 100));

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col h-dvh w-screen overflow-hidden text-white select-none"
      style={{
        background:
          'radial-gradient(circle at 75% 45%, rgba(139, 92, 246, 0.36) 0%, rgba(46, 16, 101, 0.55) 36%, rgba(8, 10, 22, 0.98) 78%)',
      }}
    >
      {/* Subtle geometric violet stage glow */}
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_25%_20%,rgba(59,130,246,0.12),transparent_55%)]" />

      {/* TOP BAR */}
      <header className="relative z-20 flex items-center justify-between gap-3 px-3 sm:px-6 py-2 bg-slate-950/85 border-b border-white/10 backdrop-blur-md shrink-0">
        {/* Player Badge + Currencies */}
        <div className="flex items-center gap-3 sm:gap-5 min-w-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-gradient-to-br from-fuchsia-600 to-purple-800 border border-amber-400/70 flex items-center justify-center shadow">
              <Crown className="w-5 h-5 text-amber-300" />
            </div>
            <div className="leading-tight hidden sm:block">
              <div className="text-sm font-bold text-white truncate max-w-[140px]">
                {profile.nickname}
              </div>
              <div className="font-mono-nums text-[11px] font-semibold text-slate-300">
                Lv. {levelInfo.level}
              </div>
            </div>
          </div>

          <div className="h-5 w-px bg-white/15 hidden sm:block" />

          {/* Arena Coins (Primary Spin Currency) */}
          <div className="flex items-center gap-2 font-mono-nums tabular-nums text-sm sm:text-base font-bold text-white">
            <span className="w-6 h-6 rounded-full bg-gradient-to-br from-amber-300 to-amber-500 border border-amber-200 flex items-center justify-center shadow">
              <Coins className="w-3.5 h-3.5 text-slate-950" />
            </span>
            <span>{profile.coins.toLocaleString()}</span>
          </div>

          {/* Crowns */}
          <div className="flex items-center gap-1.5 font-mono-nums tabular-nums text-sm sm:text-base font-bold text-emerald-300">
            <span className="w-6 h-6 rounded-md bg-gradient-to-br from-emerald-400 to-emerald-600 border border-emerald-200/40 flex items-center justify-center shadow">
              <Crown className="w-3.5 h-3.5 text-yellow-200" />
            </span>
            <span>{profile.crowns.toLocaleString()}</span>
            <Plus className="w-3.5 h-3.5 text-slate-400 hidden sm:inline" />
          </div>
        </div>

        {/* Right: Luck Meter, Title & Close X */}
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <div className="hidden md:flex items-center gap-2 px-3 py-1 rounded-md bg-slate-900/90 border border-amber-400/35 text-xs font-mono-nums">
            <Ticket className="w-4 h-4 text-amber-400" />
            <span className="font-bold text-amber-300">{luckPity}/10</span>
            <span className="text-slate-400">Guaranteed</span>
          </div>

          <span className="hidden sm:inline font-display text-sm sm:text-base font-bold tracking-wide text-amber-300 whitespace-nowrap">
            LUCK ROYALE
          </span>

          <button
            type="button"
            disabled={isSpinning}
            onClick={() => {
              soundEngine.playClick();
              onClose();
            }}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/20 flex items-center justify-center text-white transition disabled:opacity-50"
            aria-label="Close Luck Royale"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* MAIN CONTENT BODY: Left Sidebar Tabs + Center 4x4 Grid & Spin Buttons + Right 3D Character Spotlight */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto touch-pan-y lg:overflow-hidden">
        {/* LEFT SIDEBAR: Royale Category Tabs */}
        <aside className="lg:w-48 xl:w-52 shrink-0 bg-slate-950/70 border-b lg:border-b-0 lg:border-r border-white/10 p-2 sm:p-2.5 flex lg:flex-col gap-2 overflow-x-auto touch-pan-x lg:overflow-y-auto">
          {ROYALE_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                disabled={isSpinning}
                onClick={() => handleSelectTab(tab.id)}
                className={`relative shrink-0 lg:w-full h-12 sm:h-14 px-3 rounded-lg border transition flex items-center gap-2.5 text-left overflow-hidden ${
                  active
                    ? `bg-gradient-to-r ${tab.gradient} border-amber-400 shadow-[0_0_16px_rgba(250,204,21,0.35)]`
                    : 'bg-slate-900/85 border-white/10 hover:border-white/30 hover:bg-slate-800/80'
                }`}
              >
                <div className="w-8 h-8 rounded-lg bg-slate-950/45 border border-white/15 flex items-center justify-center shrink-0">
                  {tab.icon === 'crown' && <Crown className="w-4 h-4 text-amber-300" />}
                  {tab.icon === 'user' && <User className="w-4 h-4 text-sky-300" />}
                  {tab.icon === 'coins' && <Coins className="w-4 h-4 text-amber-300" />}
                  {tab.icon === 'star' && <Star className="w-4 h-4 text-fuchsia-300" />}
                  {tab.icon === 'sparkles' && <Sparkles className="w-4 h-4 text-pink-300" />}
                </div>
                <span className="font-display text-xs sm:text-sm font-bold leading-tight text-white whitespace-nowrap lg:whitespace-normal">
                  {tab.label}
                </span>
              </button>
            );
          })}

          {/* Compact Luck Pity Meter in Sidebar */}
          <div className="hidden lg:block mt-auto rounded-lg bg-slate-900/80 border border-white/10 p-3 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="text-amber-300 flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 text-orange-400" />
                Luck Meter
              </span>
              <span className="font-mono-nums text-white">{luckPity}/10</span>
            </div>
            <div className="h-2 rounded-full bg-slate-950 border border-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-amber-400 transition-all duration-300"
                style={{ width: `${pityPct}%` }}
              />
            </div>
            <p className="text-[10px] text-slate-400 leading-snug">
              10th spin guarantees a new Character or Emote unlock.
            </p>
          </div>
        </aside>

        {/* CENTER COLUMN: Header + 4x4 Prize Grid + 1 SPIN / 10+1 SPINS Buttons */}
        <section className="flex-none lg:flex-1 lg:min-h-0 min-w-0 flex flex-col justify-center p-3 sm:p-4 lg:px-5 lg:py-3 lg:overflow-y-auto">
          <div className="max-w-xl w-full mx-auto space-y-2.5 sm:space-y-3">
            {/* Title + VIEW PRIZES bar */}
            <div className="flex items-center justify-between gap-3">
              <h1 className="font-display italic text-xl sm:text-3xl font-black tracking-tight text-amber-400 drop-shadow-[0_3px_0_#0f172a]">
                {currentTabMeta.headline}
              </h1>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setShowPrizeDetails((prev) => !prev);
                }}
                className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-xs sm:text-sm font-black tracking-wide flex items-center gap-1.5 shadow-md transition whitespace-nowrap shrink-0"
                style={{ clipPath: 'polygon(10% 0, 100% 0, 100% 100%, 0% 100%)' }}
              >
                <span className="pl-1">VIEW PRIZES</span>
                {showPrizeDetails ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
            </div>

            {/* Expandable Prize Details Info Strip */}
            {showPrizeDetails && (
              <div className="rounded-lg bg-slate-950/90 border border-amber-400/40 px-3 py-2 text-xs text-slate-200 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-amber-300">Mahi, Kritika &amp; Disha</strong> plus
                  special characters &amp; emotes drop exclusively here. Duplicates automatically
                  refund Arena Coins.
                </span>
                <span className="font-mono-nums font-bold text-fuchsia-300">
                  Luck Meter: {luckPity}/10
                </span>
              </div>
            )}

            {/* 4x4 DARK METALLIC PRIZE GRID */}
            <div className="rounded-xl bg-slate-950/75 border-2 border-white/15 p-2 sm:p-2.5 shadow-2xl backdrop-blur-sm">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {visibleRewards.map((reward) => {
                  const owned = isRewardOwned(profile, reward);
                  const isSelected = selectedReward.id === reward.id;
                  const isChased = highlightedId === reward.id;
                  const activeHighlight = isChased || (!highlightedId && isSelected);
                  const isHighTier =
                    reward.rarity === 'Legendary' || reward.rarity === 'Epic';

                  return (
                    <button
                      key={reward.id}
                      type="button"
                      disabled={isSpinning}
                      onClick={() => {
                        soundEngine.playClick();
                        setSelectedReward(reward);
                      }}
                      className={`group relative min-h-[84px] sm:min-h-[92px] lg:h-[94px] xl:h-[108px] rounded-lg border-2 p-2 flex flex-col justify-between text-left transition overflow-hidden bg-gradient-to-b ${rarityBgTint(
                        reward.rarity
                      )} ${
                        activeHighlight
                          ? 'border-amber-400 shadow-[0_0_16px_rgba(250,204,21,0.65)] scale-[1.02] z-10'
                          : 'border-white/15 hover:border-white/40'
                      }`}
                    >
                      {/* Top-left Crown Marker + Top-right Owned/Price Indicator */}
                      <div className="flex items-start justify-between gap-1 w-full">
                        {isHighTier ? (
                          <Crown
                            className={`w-3.5 h-3.5 shrink-0 ${
                              reward.rarity === 'Legendary'
                                ? 'text-amber-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]'
                                : 'text-fuchsia-300'
                            }`}
                          />
                        ) : (
                          <Star className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                        )}

                        {owned ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/25 border border-emerald-400/50 text-[9px] font-bold text-emerald-300 flex items-center gap-0.5">
                            <Check className="w-2.5 h-2.5" />
                            OWNED
                          </span>
                        ) : reward.displayPrice ? (
                          <span className="font-mono-nums text-[10px] font-bold text-amber-300">
                            {reward.displayPrice.toLocaleString()}
                          </span>
                        ) : null}
                      </div>

                      {/* Center Visual Emblem */}
                      <div className="flex-1 flex items-center justify-center my-0.5">
                        <div
                          className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl border-2 border-white/25 shadow-lg flex items-center justify-center group-hover:scale-105 transition-transform"
                          style={{
                            background: `linear-gradient(135deg, ${reward.accentColor}, #0f172a)`,
                          }}
                        >
                          {reward.type === 'character' ? (
                            <User className="w-5 h-5 text-white drop-shadow" />
                          ) : reward.type === 'coins' ? (
                            <Coins className="w-5 h-5 text-amber-200 drop-shadow" />
                          ) : reward.type === 'filler' ? (
                            <Package className="w-5 h-5 text-slate-200 drop-shadow" />
                          ) : reward.type === 'victoryPose' ? (
                            <Trophy className="w-5 h-5 text-white drop-shadow" />
                          ) : (
                            <Sparkles className="w-5 h-5 text-white drop-shadow" />
                          )}
                        </div>
                      </div>

                      {/* Bottom Item Name + Sub-label */}
                      <div className="w-full">
                        <div className="text-[11px] font-bold text-white truncate leading-tight">
                          {reward.name}
                        </div>
                        <div
                          className={`text-[9px] font-semibold truncate ${rarityTextClass(
                            reward.rarity
                          )}`}
                        >
                          {reward.rarity} · {rewardTypeLabel(reward)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* SPIN CTA BUTTONS */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 pt-0.5 max-w-lg mx-auto">
              <button
                type="button"
                disabled={isSpinning}
                onClick={() => void handleSpin(1)}
                className="relative py-2 sm:py-2.5 px-4 rounded-lg bg-gradient-to-b from-sky-400 via-cyan-500 to-blue-600 border-2 border-sky-200/70 shadow-[0_4px_0_#075985] hover:brightness-110 active:translate-y-0.5 disabled:opacity-55 transition flex flex-col items-center justify-center"
              >
                <span className="font-display text-sm sm:text-base font-black tracking-wide text-white drop-shadow-[0_2px_0_#0c4a6e]">
                  {isSpinning ? 'SPINNING...' : '1 SPIN'}
                </span>
                <span className="mt-0.5 flex items-center gap-1.5 font-mono-nums tabular-nums text-xs sm:text-sm font-extrabold text-white">
                  <Coins className="w-4 h-4 text-amber-300" />
                  <span>{LUCK_ROYALE_SINGLE_COST.toLocaleString()}</span>
                </span>
              </button>

              <button
                type="button"
                disabled={isSpinning}
                onClick={() => void handleSpin(11)}
                className="relative py-2 sm:py-2.5 px-4 rounded-lg bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 border-2 border-yellow-100/80 shadow-[0_4px_0_#9a3412] hover:brightness-110 active:translate-y-0.5 disabled:opacity-55 transition flex flex-col items-center justify-center"
              >
                <span className="font-display text-sm sm:text-base font-black tracking-wide text-slate-950">
                  {isSpinning ? 'SPINNING...' : '10+1 SPINS'}
                </span>
                <span className="mt-0.5 flex items-center gap-1.5 font-mono-nums tabular-nums text-xs sm:text-sm font-extrabold text-slate-950">
                  <Coins className="w-4 h-4 text-slate-950" />
                  <span>{LUCK_ROYALE_MULTI_COST.toLocaleString()}</span>
                </span>
              </button>
            </div>

            {errorMsg && (
              <div className="rounded-lg bg-rose-500/20 border border-rose-400/50 px-3.5 py-2 text-xs font-semibold text-rose-200 text-center">
                {errorMsg}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT STAGE: Explicit-Bounds Interactive 3D Character Spotlight + Info Overlay */}
        <section className="flex-none lg:w-[38%] xl:w-[40%] shrink-0 relative flex flex-col gap-2.5 p-3 sm:p-4 lg:p-5 lg:h-full">
          {/* Glowing stage backdrop */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-72 h-72 rounded-full bg-fuchsia-600/20 blur-3xl" />
          </div>

          {/* Interactive 3D Preview inside explicit positioned bounds so Canvas always measures accurately */}
          <div className="relative w-full h-[300px] sm:h-[340px] lg:h-auto lg:flex-1 lg:min-h-[260px]">
            <div className="absolute inset-0">
              <CharacterPreview3D
                characterId={previewProps.characterId}
                skinId={previewProps.skinId}
                hatId={previewProps.hatId}
                costumeId={previewProps.costumeId}
                faceId={previewProps.faceId}
                celebrationId={previewProps.celebrationId}
                victoryPoseId={previewProps.victoryPoseId}
                animState={previewProps.animState}
                heightClassName="h-full"
                transparentBg
                pedestalAccentColor={selectedReward.accentColor}
              />
            </div>
          </div>

          {/* Bottom-Right Spotlight Info Card */}
          <div className="relative z-10 shrink-0 rounded-lg bg-slate-950/80 border border-white/15 backdrop-blur-md p-3.5 space-y-2 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-8 h-8 rounded-lg border border-white/25 flex items-center justify-center shrink-0"
                  style={{ backgroundColor: selectedReward.accentColor }}
                >
                  {selectedReward.type === 'character' ? (
                    <User className="w-4 h-4 text-white" />
                  ) : selectedReward.type === 'coins' ? (
                    <Coins className="w-4 h-4 text-slate-950" />
                  ) : selectedReward.type === 'filler' ? (
                    <Package className="w-4 h-4 text-white" />
                  ) : (
                    <Crown className="w-4 h-4 text-white" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="font-display text-base sm:text-lg font-bold text-white truncate leading-tight">
                    {selectedReward.name}
                  </div>
                  <div className="text-[11px] font-semibold text-slate-300 flex flex-wrap items-center gap-1.5">
                    <span className={rarityTextClass(selectedReward.rarity)}>
                      {selectedReward.rarity}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{rewardTypeLabel(selectedReward)}</span>
                    {selectedReward.displayPrice && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-nums text-amber-300">
                          {selectedReward.displayPrice.toLocaleString()} Coins Value
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {selectedReward.type !== 'coins' &&
                selectedReward.type !== 'filler' &&
                isRewardOwned(profile, selectedReward) && (
                <button
                  type="button"
                  disabled={
                    isRewardEquipped(profile, selectedReward) || equippingId === selectedReward.id
                  }
                  onClick={() => void handleEquip(selectedReward)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition ${
                    isRewardEquipped(profile, selectedReward)
                      ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-300'
                      : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                  }`}
                >
                  {isRewardEquipped(profile, selectedReward)
                    ? 'Equipped'
                    : equippingId === selectedReward.id
                    ? 'Equipping...'
                    : 'Equip Now'}
                </button>
              )}
            </div>

            <p className="text-xs text-slate-300 leading-relaxed border-t border-white/10 pt-2">
              {selectedCharDetail
                ? `${selectedCharDetail.abilityName} (${selectedCharDetail.cooldownSec}s CD): ${selectedCharDetail.abilityDescription}`
                : selectedCelebDetail?.description ??
                  selectedPoseDetail?.description ??
                  (selectedReward.type === 'filler'
                    ? `Consolation Scrap Drop — refunds only ${
                        selectedReward.coinsAmount ?? selectedReward.duplicateCoins
                      } Arena Coins, pushing your Luck Meter +1 closer to the guaranteed special!`
                    : `Spin in Luck Royale using Arena Coins to unlock ${selectedReward.name}!`)}
            </p>
          </div>
        </section>
      </div>

      {/* SPIN OUTCOME REVEAL MODAL OVERLAY */}
      {outcomes && outcomes.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-slate-900 border-2 border-amber-400/75 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 bg-gradient-to-r from-violet-700 via-fuchsia-600 to-amber-500 border-b border-white/15 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Dices className="w-6 h-6 text-amber-200" />
                <h3 className="font-display text-xl font-bold text-white arcade-stroke-sm">
                  {outcomes.length === 1
                    ? 'Luck Royale Spin Reward!'
                    : `10+1 Spin Rewards (${LUCK_ROYALE_MULTI_COUNT} Rolls)!`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOutcomes(null)}
                className="w-8 h-8 rounded-lg bg-slate-950/40 hover:bg-slate-950/70 flex items-center justify-center"
                aria-label="Close rewards"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3">
              {outcomes.map((o, idx) => {
                const eq = isRewardEquipped(profile, o.reward);
                return (
                  <div
                    key={`${o.reward.id}-${idx}`}
                    onClick={() => setSelectedReward(o.reward)}
                    className={`cursor-pointer rounded-xl p-3 border transition flex items-center justify-between gap-2 ${
                      o.isNewUnlock
                        ? 'bg-violet-950/70 border-amber-400/70'
                        : 'bg-slate-950/85 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: o.reward.accentColor }}
                        />
                        <span className="text-sm font-bold text-white truncate">
                          {o.reward.name}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px]">
                        {o.isNewUnlock ? (
                          <span className="font-bold text-emerald-300">NEW UNLOCK!</span>
                        ) : o.reward.type === 'filler' ? (
                          <span className="font-mono-nums font-bold text-slate-300">
                            +{o.coinsGranted.toLocaleString()} Coins (Scrap)
                          </span>
                        ) : (
                          <span className="font-mono-nums font-bold text-amber-300">
                            +{o.coinsGranted.toLocaleString()} Coins
                          </span>
                        )}
                        <span className="text-slate-400">· {o.reward.rarity}</span>
                      </div>
                    </div>

                    {o.reward.type !== 'coins' && o.reward.type !== 'filler' && (
                      <button
                        type="button"
                        disabled={eq || equippingId === o.reward.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleEquip(o.reward);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 transition ${
                          eq
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                        }`}
                      >
                        {eq ? 'Equipped' : 'Equip'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="px-5 py-3 bg-slate-950/90 border-t border-white/10 flex justify-end">
              <button
                type="button"
                onClick={() => setOutcomes(null)}
                className="px-6 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-sm font-bold transition"
              >
                Continue
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
};
