import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  FacebookAuthProvider,
  signInAnonymously,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type {
  AuthMode,
  LeaderboardEntry,
  MatchHistoryEntry,
  PlayerProfile,
} from './game-state/types';
import {
  ACCESSORIES,
  CELEBRATIONS,
  COSTUMES,
  FACE_DESIGNS,
  PLAYABLE_CHARACTERS,
  SKINS,
  VICTORY_POSES,
  getLevelFromXp,
} from './game-state/gameData';
import type { AppReleaseConfig } from './game-state/appVersion';
import { DEFAULT_PROFILE, normalizeProfile } from './game-state/storage';

export const ADMIN_EMAIL = 'gs2422979@gmail.com';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const facebookProvider = new FacebookAuthProvider();
facebookProvider.addScope('public_profile');
facebookProvider.addScope('email');

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export { onAuthStateChanged, signInAnonymously, signInWithPopup, signOut };
export type { User };

export function isAdminUser(user: User | null | undefined): boolean {
  return Boolean(
    user && user.emailVerified && user.email && user.email.toLowerCase() === ADMIN_EMAIL
  );
}

export function resolveAuthProvider(user: User | null | undefined): AuthMode {
  if (!user || user.isAnonymous) return 'guest';
  if (user.providerData?.some((p) => p.providerId === 'facebook.com')) {
    return 'facebook';
  }
  return 'google';
}

function sanitizeNickname(name: string | null | undefined): string {
  const cleaned = (name ?? '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, 20);
  return cleaned || 'Challenger';
}

function buildUserDocPayload(userId: string, profile: PlayerProfile, authProvider?: AuthMode) {
  const normalized = normalizeProfile(profile);
  const nickname = sanitizeNickname(normalized.nickname);
  const payload: Record<string, unknown> = {
    uid: userId,
    nickname,
    authProvider: authProvider ?? resolveAuthProvider(auth.currentUser),
    coins: Math.max(0, Math.min(1000000, Math.floor(normalized.coins))),
    xp: Math.max(0, Math.min(10000000, Math.floor(normalized.xp))),
    level: Math.max(1, Math.min(100, Math.floor(normalized.level))),
    crowns: Math.max(0, Math.min(100000, Math.floor(normalized.crowns))),
    wins: Math.max(0, Math.min(100000, Math.floor(normalized.wins))),
    matchesPlayed: Math.max(0, Math.min(1000000, Math.floor(normalized.matchesPlayed))),
    qualifications: Math.max(0, Math.min(1000000, Math.floor(normalized.qualifications))),
    dailyLoginStreak: Math.max(0, Math.min(3650, Math.floor(normalized.dailyLoginStreak))),
    unlockedCharacters: normalized.unlockedCharacters.slice(0, 50),
    unlockedSkins: normalized.unlockedSkins.slice(0, 60),
    unlockedCostumes: normalized.unlockedCostumes.slice(0, 60),
    unlockedFaces: normalized.unlockedFaces.slice(0, 60),
    unlockedCelebrations: normalized.unlockedCelebrations.slice(0, 60),
    unlockedVictoryPoses: normalized.unlockedVictoryPoses.slice(0, 60),
    unlockedAccessories: normalized.unlockedAccessories.slice(0, 60),
    equippedCharacterId: normalized.equippedCharacterId.slice(0, 40),
    equippedSkinId: normalized.equippedSkinId.slice(0, 40),
    equippedCostumeId: normalized.equippedCostumeId.slice(0, 40),
    equippedFaceId: normalized.equippedFaceId.slice(0, 40),
    equippedHatId: normalized.equippedHatId.slice(0, 40),
    equippedCelebrationId: normalized.equippedCelebrationId.slice(0, 40),
    equippedVictoryPoseId: normalized.equippedVictoryPoseId.slice(0, 40),
    equippedTrailId: normalized.equippedTrailId.slice(0, 40),
    updatedAt: serverTimestamp(),
  };

  if (normalized.bestRank !== null && normalized.bestRank >= 1 && normalized.bestRank <= 20) {
    payload.bestRank = Math.floor(normalized.bestRank);
  }
  if (
    normalized.bestTimeSec !== null &&
    normalized.bestTimeSec >= 5 &&
    normalized.bestTimeSec <= 600
  ) {
    payload.bestTimeSec = Number(normalized.bestTimeSec.toFixed(2));
  }
  if (normalized.lastDailyClaimDate && normalized.lastDailyClaimDate.length === 10) {
    payload.lastDailyClaimDate = normalized.lastDailyClaimDate;
  }

  return payload;
}

function docDataToProfile(
  uid: string,
  fallbackName: string | null | undefined,
  data: Record<string, any>,
  matchHistory: MatchHistoryEntry[] = []
): PlayerProfile {
  return normalizeProfile({
    playerId: uid,
    nickname: sanitizeNickname(data.nickname ?? fallbackName),
    coins: Number.isInteger(data.coins) ? data.coins : DEFAULT_PROFILE.coins,
    xp: Number.isInteger(data.xp) ? data.xp : 0,
    level: Number.isInteger(data.level) ? data.level : 1,
    crowns: Number.isInteger(data.crowns) ? data.crowns : 0,
    wins: Number.isInteger(data.wins) ? data.wins : 0,
    matchesPlayed: Number.isInteger(data.matchesPlayed) ? data.matchesPlayed : 0,
    qualifications: Number.isInteger(data.qualifications) ? data.qualifications : 0,
    bestRank: typeof data.bestRank === 'number' ? data.bestRank : null,
    bestTimeSec: typeof data.bestTimeSec === 'number' ? data.bestTimeSec : null,
    dailyLoginStreak: Number.isInteger(data.dailyLoginStreak) ? data.dailyLoginStreak : 0,
    lastDailyClaimDate:
      typeof data.lastDailyClaimDate === 'string' ? data.lastDailyClaimDate : null,
    unlockedCharacters: data.unlockedCharacters,
    unlockedSkins: data.unlockedSkins,
    unlockedCostumes: data.unlockedCostumes,
    unlockedFaces: data.unlockedFaces,
    unlockedCelebrations: data.unlockedCelebrations,
    unlockedVictoryPoses: data.unlockedVictoryPoses,
    unlockedAccessories: data.unlockedAccessories,
    equippedCharacterId: data.equippedCharacterId,
    equippedSkinId: data.equippedSkinId,
    equippedCostumeId: data.equippedCostumeId,
    equippedFaceId: data.equippedFaceId,
    equippedHatId: data.equippedHatId,
    equippedCelebrationId: data.equippedCelebrationId,
    equippedVictoryPoseId: data.equippedVictoryPoseId,
    equippedTrailId: data.equippedTrailId,
    matchHistory,
  });
}

export async function loadOrCreateCloudProfile(
  user: User,
  preferredNickname?: string
): Promise<PlayerProfile> {
  const path = `users/${user.uid}`;
  const docRef = doc(db, 'users', user.uid);
  const provider = resolveAuthProvider(user);

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data();
      let matchHistory: MatchHistoryEntry[] = [];
      try {
        const matchesPath = `users/${user.uid}/matches`;
        const mq = query(
          collection(db, matchesPath),
          where('uid', '==', user.uid),
          orderBy('createdAt', 'desc'),
          limit(20)
        );
        const mSnap = await getDocs(mq);
        matchHistory = mSnap.docs.map((d) => {
          const m = d.data();
          return {
            id: String(m.matchId ?? d.id),
            mode: m.mode,
            mapId: m.mapId,
            mapName: String(m.mapName ?? m.mapId),
            rank: typeof m.rank === 'number' ? m.rank : null,
            qualified: Boolean(m.qualified),
            won: Boolean(m.won),
            coinsEarned: Number(m.coinsEarned ?? 0),
            xpEarned: Number(m.xpEarned ?? 0),
            durationSec: typeof m.durationSec === 'number' ? m.durationSec : null,
            playedAt: String(m.playedAt ?? ''),
          };
        });
      } catch {
        // Fallback silently if index not yet built or empty
      }

      const loaded = docDataToProfile(user.uid, preferredNickname || user.displayName, data, matchHistory);
      if (data.authProvider !== provider) {
        void updateDoc(docRef, {
          authProvider: provider,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      return loaded;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  const initial: PlayerProfile = normalizeProfile({
    ...DEFAULT_PROFILE,
    playerId: user.uid,
    nickname: sanitizeNickname(preferredNickname || user.displayName || (provider === 'guest' ? 'GuestRunner' : 'Challenger')),
  });

  try {
    await setDoc(docRef, {
      ...buildUserDocPayload(user.uid, initial, provider),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return initial;
}

export async function saveCloudProfile(
  user: User,
  profile: PlayerProfile,
  bestTimeSec: number | null = null
): Promise<void> {
  const userPath = `users/${user.uid}`;
  const docRef = doc(db, 'users', user.uid);
  const normalized = normalizeProfile(profile);
  const nickname = sanitizeNickname(normalized.nickname);
  const provider = resolveAuthProvider(user);

  try {
    const existing = await getDoc(docRef);
    const payload = buildUserDocPayload(user.uid, normalized, provider);

    if (existing.exists()) {
      await setDoc(
        docRef,
        { ...payload, createdAt: existing.data().createdAt ?? serverTimestamp() },
        { merge: true }
      );
    } else {
      await setDoc(docRef, { ...payload, createdAt: serverTimestamp() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  // Record newest match entry to subcollection if not yet saved
  const latestMatch = normalized.matchHistory[0];
  if (latestMatch) {
    const safeMatchId = latestMatch.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    if (safeMatchId) {
      const matchPath = `users/${user.uid}/matches/${safeMatchId}`;
      const matchRef = doc(db, 'users', user.uid, 'matches', safeMatchId);
      try {
        const matchSnap = await getDoc(matchRef);
        if (!matchSnap.exists()) {
          const matchPayload: Record<string, unknown> = {
            uid: user.uid,
            matchId: safeMatchId,
            mode: String(latestMatch.mode).slice(0, 24),
            mapId: String(latestMatch.mapId).slice(0, 32),
            mapName: String(latestMatch.mapName).slice(0, 40),
            qualified: Boolean(latestMatch.qualified),
            won: Boolean(latestMatch.won),
            coinsEarned: Math.max(0, Math.min(500, Math.floor(latestMatch.coinsEarned))),
            xpEarned: Math.max(0, Math.min(500, Math.floor(latestMatch.xpEarned))),
            playedAt: String(latestMatch.playedAt).slice(0, 40),
            createdAt: serverTimestamp(),
          };
          if (latestMatch.rank !== null && latestMatch.rank >= 1 && latestMatch.rank <= 20) {
            matchPayload.rank = Math.floor(latestMatch.rank);
          }
          if (
            latestMatch.durationSec !== null &&
            latestMatch.durationSec >= 5 &&
            latestMatch.durationSec <= 600
          ) {
            matchPayload.durationSec = Number(latestMatch.durationSec.toFixed(2));
          }
          await setDoc(matchRef, matchPayload);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, matchPath);
      }
    }
  }

  const lbPath = `leaderboard/${user.uid}`;
  const lbRef = doc(db, 'leaderboard', user.uid);
  try {
    const existingLb = await getDoc(lbRef);
    const lbPayload: Record<string, unknown> = {
      uid: user.uid,
      name: nickname,
      crowns: Math.max(0, Math.min(100000, Math.floor(normalized.crowns))),
      wins: Math.max(0, Math.min(100000, Math.floor(normalized.wins))),
      level: Math.max(1, Math.min(100, Math.floor(normalized.level))),
      skinId: normalized.equippedSkinId.slice(0, 40),
      isPublic: true,
      updatedAt: serverTimestamp(),
    };
    const candidateTime = bestTimeSec ?? normalized.bestTimeSec;
    if (candidateTime !== null && candidateTime >= 5 && candidateTime <= 600) {
      lbPayload.bestTimeSec = Number(candidateTime.toFixed(2));
    }
    if (existingLb.exists()) {
      await setDoc(
        lbRef,
        {
          ...lbPayload,
          createdAt: existingLb.data().createdAt ?? serverTimestamp(),
          ...(lbPayload.bestTimeSec === undefined && existingLb.data().bestTimeSec !== undefined
            ? { bestTimeSec: existingLb.data().bestTimeSec }
            : {}),
        },
        { merge: true }
      );
    } else {
      await setDoc(lbRef, { ...lbPayload, createdAt: serverTimestamp() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, lbPath);
  }
}

export type GiftItemCategory =
  | 'character'
  | 'skin'
  | 'costume'
  | 'face'
  | 'celebration'
  | 'victoryPose'
  | 'accessory';

export interface ResolvedGiftItem {
  id: string;
  category: GiftItemCategory;
  name: string;
}

export function resolveGiftItem(itemId: string): ResolvedGiftItem | null {
  const char = PLAYABLE_CHARACTERS.find((c) => c.id === itemId);
  if (char) return { id: char.id, category: 'character', name: char.name };

  const skin = SKINS.find((s) => s.id === itemId);
  if (skin) return { id: skin.id, category: 'skin', name: skin.name };

  const costume = COSTUMES.find((c) => c.id === itemId);
  if (costume) return { id: costume.id, category: 'costume', name: costume.name };

  const face = FACE_DESIGNS.find((f) => f.id === itemId);
  if (face) return { id: face.id, category: 'face', name: face.name };

  const celeb = CELEBRATIONS.find((c) => c.id === itemId);
  if (celeb) return { id: celeb.id, category: 'celebration', name: celeb.name };

  const pose = VICTORY_POSES.find((p) => p.id === itemId);
  if (pose) return { id: pose.id, category: 'victoryPose', name: pose.name };

  const acc = ACCESSORIES.find((a) => a.id === itemId);
  if (acc) return { id: acc.id, category: 'accessory', name: acc.name };

  return null;
}

export interface GiftClaimSummary {
  giftId: string;
  coins: number;
  crowns: number;
  xp: number;
  unlockedNames: string[];
  message: string;
  senderName: string;
}

function profileSignature(p: PlayerProfile): string {
  return JSON.stringify({
    nickname: p.nickname,
    coins: p.coins,
    xp: p.xp,
    level: p.level,
    crowns: p.crowns,
    wins: p.wins,
    matchesPlayed: p.matchesPlayed,
    qualifications: p.qualifications,
    unlockedCharacters: p.unlockedCharacters,
    unlockedSkins: p.unlockedSkins,
    unlockedCostumes: p.unlockedCostumes,
    unlockedFaces: p.unlockedFaces,
    unlockedCelebrations: p.unlockedCelebrations,
    unlockedVictoryPoses: p.unlockedVictoryPoses,
    unlockedAccessories: p.unlockedAccessories,
    equippedCharacterId: p.equippedCharacterId,
    equippedSkinId: p.equippedSkinId,
    equippedCostumeId: p.equippedCostumeId,
    equippedFaceId: p.equippedFaceId,
    equippedHatId: p.equippedHatId,
    equippedCelebrationId: p.equippedCelebrationId,
    equippedVictoryPoseId: p.equippedVictoryPoseId,
    equippedTrailId: p.equippedTrailId,
  });
}

export function subscribeToCloudProfileAndGifts(
  user: User,
  callbacks: {
    getCurrentProfile: () => PlayerProfile;
    onProfileSync: (nextProfile: PlayerProfile) => void;
    onGiftApplied: (summary: GiftClaimSummary, updatedProfile: PlayerProfile) => void;
  }
): () => void {
  const userPath = `users/${user.uid}`;
  const giftsPath = `users/${user.uid}/gifts`;
  const claimingGiftIds = new Set<string>();
  let lastSeenProfileSig = '';

  const unsubUser = onSnapshot(
    doc(db, 'users', user.uid),
    (snap) => {
      if (!snap.exists() || snap.metadata.hasPendingWrites) return;
      const current = callbacks.getCurrentProfile();
      const cloud = docDataToProfile(user.uid, current.nickname, snap.data(), current.matchHistory);
      const sig = profileSignature(cloud);
      if (sig !== lastSeenProfileSig && sig !== profileSignature(current)) {
        lastSeenProfileSig = sig;
        callbacks.onProfileSync(cloud);
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, userPath);
    }
  );

  const giftsQuery = query(collection(db, giftsPath), limit(20));
  const unsubGifts = onSnapshot(
    giftsQuery,
    async (snapshot) => {
      for (const giftDoc of snapshot.docs) {
        const data = giftDoc.data();
        if (data.claimed === true || claimingGiftIds.has(giftDoc.id)) continue;
        claimingGiftIds.add(giftDoc.id);

        try {
          const coinsBonus = Math.max(0, Math.min(1000000, Math.floor(Number(data.coins ?? 0) || 0)));
          const crownsBonus = Math.max(0, Math.min(10000, Math.floor(Number(data.crowns ?? 0) || 0)));
          const xpBonus = Math.max(0, Math.min(1000000, Math.floor(Number(data.xp ?? 0) || 0)));
          const rawItems = Array.isArray(data.items)
            ? data.items.filter((v: unknown): v is string => typeof v === 'string').slice(0, 40)
            : [];

          const base = normalizeProfile(callbacks.getCurrentProfile());
          const next: PlayerProfile = {
            ...base,
            coins: Math.min(1000000, base.coins + coinsBonus),
            crowns: Math.min(100000, base.crowns + crownsBonus),
            xp: Math.min(10000000, base.xp + xpBonus),
          };
          next.level = getLevelFromXp(next.xp).level;

          const unlockedNames: string[] = [];
          for (const itemId of rawItems) {
            const resolved = resolveGiftItem(itemId);
            if (!resolved) continue;
            unlockedNames.push(resolved.name);
            if (resolved.category === 'character' && !next.unlockedCharacters.includes(resolved.id)) {
              next.unlockedCharacters = [...next.unlockedCharacters, resolved.id];
            } else if (resolved.category === 'skin' && !next.unlockedSkins.includes(resolved.id)) {
              next.unlockedSkins = [...next.unlockedSkins, resolved.id];
            } else if (resolved.category === 'costume' && !next.unlockedCostumes.includes(resolved.id)) {
              next.unlockedCostumes = [...next.unlockedCostumes, resolved.id];
            } else if (resolved.category === 'face' && !next.unlockedFaces.includes(resolved.id)) {
              next.unlockedFaces = [...next.unlockedFaces, resolved.id];
            } else if (
              resolved.category === 'celebration' &&
              !next.unlockedCelebrations.includes(resolved.id)
            ) {
              next.unlockedCelebrations = [...next.unlockedCelebrations, resolved.id];
            } else if (
              resolved.category === 'victoryPose' &&
              !next.unlockedVictoryPoses.includes(resolved.id)
            ) {
              next.unlockedVictoryPoses = [...next.unlockedVictoryPoses, resolved.id];
            } else if (
              resolved.category === 'accessory' &&
              !next.unlockedAccessories.includes(resolved.id)
            ) {
              next.unlockedAccessories = [...next.unlockedAccessories, resolved.id];
            }
          }

          const normalizedNext = normalizeProfile(next);
          lastSeenProfileSig = profileSignature(normalizedNext);
          await saveCloudProfile(user, normalizedNext);
          await updateDoc(giftDoc.ref, {
            claimed: true,
            claimedAt: serverTimestamp(),
          });

          callbacks.onGiftApplied(
            {
              giftId: giftDoc.id,
              coins: coinsBonus,
              crowns: crownsBonus,
              xp: xpBonus,
              unlockedNames,
              message:
                typeof data.message === 'string' && data.message.trim()
                  ? data.message.trim()
                  : 'You received an official gift from the Brawl Guys owner!',
              senderName:
                typeof data.senderName === 'string' && data.senderName.trim()
                  ? data.senderName.trim()
                  : 'Admin',
            },
            normalizedNext
          );
        } catch (err) {
          claimingGiftIds.delete(giftDoc.id);
          console.error('Failed to claim Firebase gift:', err);
        }
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, giftsPath);
    }
  );

  return () => {
    unsubUser();
    unsubGifts();
  };
}

export interface CloudPlayerSummary {
  uid: string;
  nickname: string;
  authProvider: AuthMode;
  coins: number;
  crowns: number;
  level: number;
  wins: number;
}

export async function fetchAllCloudPlayers(): Promise<CloudPlayerSummary[]> {
  if (!isAdminUser(auth.currentUser)) {
    throw new Error('Only the game owner can list all players.');
  }
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const providerRaw = data.authProvider;
        const authProvider: AuthMode =
          providerRaw === 'facebook' || providerRaw === 'guest' ? providerRaw : 'google';
        return {
          uid: String(data.uid ?? d.id),
          nickname: sanitizeNickname(data.nickname),
          authProvider,
          coins: Number(data.coins ?? 0),
          crowns: Number(data.crowns ?? 0),
          level: Number(data.level ?? 1),
          wins: Number(data.wins ?? 0),
        };
      })
      .sort((a, b) => b.crowns - a.crowns || b.coins - a.coins);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function sendAdminGiftToPlayer(params: {
  targetUid: string;
  coins: number;
  crowns: number;
  xp: number;
  items: string[];
  message: string;
}): Promise<string> {
  if (!isAdminUser(auth.currentUser)) {
    throw new Error('Only the game owner can send gifts.');
  }
  const cleanUid = params.targetUid.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanUid)) {
    throw new Error('Invalid target player UID.');
  }
  const giftCol = collection(db, 'users', cleanUid, 'gifts');
  const giftRef = doc(giftCol);
  const path = `users/${cleanUid}/gifts/${giftRef.id}`;

  const cleanCoins = Math.max(0, Math.min(1000000, Math.floor(params.coins || 0)));
  const cleanCrowns = Math.max(0, Math.min(10000, Math.floor(params.crowns || 0)));
  const cleanXp = Math.max(0, Math.min(1000000, Math.floor(params.xp || 0)));
  const cleanItems = Array.from(new Set(params.items.filter(Boolean))).slice(0, 40);
  const cleanMsg = params.message.trim().slice(0, 160) || 'Gift from Brawl Guys Admin!';

  if (cleanCoins === 0 && cleanCrowns === 0 && cleanXp === 0 && cleanItems.length === 0) {
    throw new Error('Select at least one reward (Coins, Crowns, XP, or Item).');
  }

  try {
    await setDoc(giftRef, {
      coins: cleanCoins,
      crowns: cleanCrowns,
      xp: cleanXp,
      items: cleanItems,
      message: cleanMsg,
      senderName: 'Owner (Sahil)',
      claimed: false,
      createdAt: serverTimestamp(),
    });
    return giftRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeToAppReleaseConfig(
  onRelease: (config: AppReleaseConfig | null) => void
): () => void {
  const docPath = 'app_config/release';
  return onSnapshot(
    doc(db, 'app_config', 'release'),
    (snap) => {
      if (!snap.exists()) {
        onRelease(null);
        return;
      }
      const data = snap.data();
      if (typeof data.version !== 'string' || !data.version.trim()) {
        onRelease(null);
        return;
      }
      onRelease({
        version: data.version.trim(),
        title: typeof data.title === 'string' ? data.title : 'New Update Available!',
        notes: typeof data.notes === 'string' ? data.notes : '',
        forceUpdate: Boolean(data.forceUpdate),
        apkDownloadUrl:
          typeof data.apkDownloadUrl === 'string' && data.apkDownloadUrl.startsWith('https://')
            ? data.apkDownloadUrl
            : undefined,
        updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
      });
    },
    (error) => {
      console.warn('Release config listener skipped:', error instanceof Error ? error.message : error);
      onRelease(null);
    }
  );
}

export async function saveAppReleaseConfig(
  config: Omit<AppReleaseConfig, 'updatedBy'>
): Promise<void> {
  if (!isAdminUser(auth.currentUser)) {
    throw new Error('Only the game owner can publish release notices.');
  }
  const cleanVersion = config.version.trim();
  if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(cleanVersion)) {
    throw new Error('Version must look like 1.2.0 (numbers and dots only).');
  }
  const cleanTitle = config.title.trim().slice(0, 80);
  if (!cleanTitle) {
    throw new Error('Please enter an update title.');
  }
  const cleanApkUrl = config.apkDownloadUrl?.trim() ?? '';
  if (cleanApkUrl && !cleanApkUrl.startsWith('https://')) {
    throw new Error('APK download link must start with https://');
  }

  const path = 'app_config/release';
  try {
    await setDoc(doc(db, 'app_config', 'release'), {
      version: cleanVersion,
      title: cleanTitle,
      notes: config.notes.trim().slice(0, 500),
      forceUpdate: Boolean(config.forceUpdate),
      apkDownloadUrl: cleanApkUrl.slice(0, 300),
      updatedBy: auth.currentUser?.email ?? ADMIN_EMAIL,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCloudLeaderboard(): Promise<LeaderboardEntry[]> {
  if (!auth.currentUser) return [];
  const path = 'leaderboard';
  try {
    const q = query(
      collection(db, path),
      where('isPublic', '==', true),
      orderBy('crowns', 'desc'),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.uid ?? d.id),
        name: String(data.name ?? 'Challenger'),
        crowns: Number(data.crowns ?? 0),
        wins: Number(data.wins ?? 0),
        level: Number(data.level ?? 1),
        bestTimeSec: typeof data.bestTimeSec === 'number' ? data.bestTimeSec : null,
        skinId: String(data.skinId ?? 'bumble-bean'),
        isLocal: data.uid === auth.currentUser?.uid,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
