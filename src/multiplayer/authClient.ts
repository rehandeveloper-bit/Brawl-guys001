import {
  auth,
  facebookProvider,
  googleProvider,
  signInAnonymously,
  signInWithPopup,
  signOut,
} from '../firebase';
import type { CatalogItemRecord } from '../game-state/gameData';
import { normalizeProfile } from '../game-state/storage';
import type {
  AuthSession,
  DailyRewardTier,
  DailyShopCatalog,
  GameModeId,
  LuckRoyaleSpinOutcome,
  MapId,
  PlayerProfile,
} from '../game-state/types';
import { getMultiplayerHttpBase, probeMultiplayerBackend } from './config';

async function parseJsonSafe(res: Response): Promise<Record<string, any> | null> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return null;
  }
  try {
    return (await res.json()) as Record<string, any>;
  } catch {
    return null;
  }
}

function sanitizeLocalName(name?: string | null): string {
  const cleaned = (name ?? '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
  return cleaned || 'Challenger';
}

export function formatFirebaseAuthError(err: any, providerLabel = 'Sign-in'): string {
  const code = typeof err?.code === 'string' ? err.code : '';
  if (code === 'auth/popup-closed-by-user') {
    return 'Sign-in popup was closed before finishing.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Browser blocked the sign-in popup. Allow popups and try again.';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'Another sign-in window is already open.';
  }
  if (code === 'auth/operation-not-allowed') {
    return `${providerLabel} is not enabled yet in Firebase Authentication. Enable it in Firebase Console or continue with Google / Guest.`;
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'An account already exists for this email using another sign-in provider. Try signing in with Google.';
  }
  return err?.message || `${providerLabel} failed.`;
}

export interface AuthSessionWithProfile extends AuthSession {
  serverProfile?: PlayerProfile;
}

class AuthClient {
  // Held strictly in JS memory (never written to localStorage)
  private currentSession: AuthSession | null = null;
  private listeners = new Set<(session: AuthSession | null) => void>();

  public getSession(): AuthSession | null {
    return this.currentSession;
  }

  public getToken(): string | null {
    return this.currentSession?.token || null;
  }

  public subscribe(cb: (session: AuthSession | null) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private setSession(session: AuthSession | null) {
    this.currentSession = session;
    this.listeners.forEach((cb) => cb(session));
  }

  public async loginAsGuest(preferredName?: string): Promise<AuthSessionWithProfile> {
    const nickname = sanitizeLocalName(preferredName || 'GuestRunner');
    let firebaseIdToken = '';
    let firebaseUid = '';

    try {
      const existing = auth.currentUser;
      if (existing && existing.isAnonymous) {
        firebaseUid = existing.uid;
        firebaseIdToken = await existing.getIdToken();
      } else {
        const cred = await signInAnonymously(auth);
        firebaseUid = cred.user.uid;
        firebaseIdToken = await cred.user.getIdToken();
      }
    } catch {
      // Fallback cleanly if Anonymous sign-in is not yet toggled on in Firebase Console
    }

    const online = await probeMultiplayerBackend();
    if (!online) {
      const offlineId = firebaseUid || this.currentSession?.playerId || `offline_${Math.random().toString(36).slice(2, 10)}`;
      const session: AuthSession = {
        playerId: offlineId,
        nickname,
        authType: 'guest',
        token: '',
        email: null,
      };
      this.setSession(session);
      return session;
    }

    const res = await fetch(`${getMultiplayerHttpBase()}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nickname,
        ...(firebaseIdToken ? { idToken: firebaseIdToken } : {}),
      }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.token) {
      throw new Error(data?.error || 'Guest authentication failed.');
    }
    const session: AuthSession = {
      playerId: String(data.playerId),
      nickname: String(data.nickname),
      authType: 'guest',
      token: String(data.token),
      email: null,
    };
    this.setSession(session);
    return {
      ...session,
      serverProfile: data.profile ? normalizeProfile(data.profile) : undefined,
    };
  }

  public async loginWithGoogle(preferredName?: string): Promise<AuthSessionWithProfile> {
    const cred = await signInWithPopup(auth, googleProvider);
    const idToken = await cred.user.getIdToken();
    const displayName = sanitizeLocalName(preferredName || cred.user.displayName);

    const online = await probeMultiplayerBackend();
    if (online) {
      try {
        return await this.exchangeFirebaseUser(idToken, displayName, cred.user.email, 'google');
      } catch {
        // Fall through to Firebase-only session if backend token exchange is temporarily unavailable
      }
    }

    const session: AuthSession = {
      playerId: cred.user.uid,
      nickname: displayName,
      authType: 'google',
      token: '',
      email: cred.user.email,
    };
    this.setSession(session);
    return session;
  }

  public async loginWithFacebook(preferredName?: string): Promise<AuthSessionWithProfile> {
    const cred = await signInWithPopup(auth, facebookProvider);
    const idToken = await cred.user.getIdToken();
    const displayName = sanitizeLocalName(preferredName || cred.user.displayName);

    const online = await probeMultiplayerBackend();
    if (online) {
      try {
        return await this.exchangeFirebaseUser(idToken, displayName, cred.user.email, 'facebook');
      } catch {
        // Fall through to Firebase-only session if backend token exchange is temporarily unavailable
      }
    }

    const session: AuthSession = {
      playerId: cred.user.uid,
      nickname: displayName,
      authType: 'facebook',
      token: '',
      email: cred.user.email,
    };
    this.setSession(session);
    return session;
  }

  public async exchangeFirebaseUser(
    idToken: string,
    nickname?: string,
    email?: string | null,
    authType: 'google' | 'facebook' = 'google'
  ): Promise<AuthSessionWithProfile> {
    const online = await probeMultiplayerBackend();
    const fallbackUid = auth.currentUser?.uid || '';
    const fallbackName = sanitizeLocalName(nickname || auth.currentUser?.displayName);

    if (!online) {
      const offlineSession: AuthSession = {
        playerId: fallbackUid,
        nickname: fallbackName,
        authType,
        token: '',
        email: email ?? auth.currentUser?.email ?? null,
      };
      this.setSession(offlineSession);
      return offlineSession;
    }

    const endpoint = authType === 'facebook' ? '/api/auth/facebook' : '/api/auth/google';
    const res = await fetch(`${getMultiplayerHttpBase()}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken, nickname: fallbackName }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.token) {
      throw new Error(
        data?.error ||
          `${authType === 'facebook' ? 'Facebook' : 'Google'} session verification failed.`
      );
    }
    const resolvedType = data.authType === 'facebook' ? 'facebook' : 'google';
    const session: AuthSession = {
      playerId: String(data.playerId),
      nickname: String(data.nickname),
      authType: resolvedType,
      token: String(data.token),
      email: email ?? null,
    };
    this.setSession(session);
    return {
      ...session,
      serverProfile: data.profile ? normalizeProfile(data.profile) : undefined,
    };
  }

  public async ensureMultiplayerToken(fallbackName?: string): Promise<string | null> {
    if (this.currentSession?.token) return this.currentSession.token;
    const isFacebookUser = Boolean(
      auth.currentUser?.providerData?.some((p) => p.providerId === 'facebook.com')
    );
    if (auth.currentUser?.isAnonymous) {
      try {
        const upgraded = await this.loginAsGuest(this.currentSession?.nickname || fallbackName);
        return upgraded.token || null;
      } catch {
        return null;
      }
    }
    if (auth.currentUser && (auth.currentUser.emailVerified || isFacebookUser)) {
      try {
        const idToken = await auth.currentUser.getIdToken();
        const refreshed = await this.exchangeFirebaseUser(
          idToken,
          this.currentSession?.nickname || fallbackName || auth.currentUser.displayName || undefined,
          auth.currentUser.email,
          isFacebookUser ? 'facebook' : 'google'
        );
        return refreshed.token || null;
      } catch {
        return null;
      }
    }
    if (this.currentSession?.authType === 'guest') {
      try {
        const upgraded = await this.loginAsGuest(this.currentSession.nickname || fallbackName);
        return upgraded.token || null;
      } catch {
        return null;
      }
    }
    return null;
  }

  public async syncFirebaseProfileToServer(fallbackName?: string): Promise<PlayerProfile | null> {
    if (!auth.currentUser) return null;
    const token = await this.ensureMultiplayerToken(fallbackName);
    if (!token) return null;
    try {
      const firebaseIdToken = await auth.currentUser.getIdToken();
      const res = await fetch(`${getMultiplayerHttpBase()}/api/profile/sync-firebase`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ firebaseIdToken }),
      });
      const data = await parseJsonSafe(res);
      if (res.ok && data?.profile) {
        return normalizeProfile(data.profile);
      }
    } catch {
      // Ignore transient sync errors
    }
    return null;
  }

  public async checkLiveAppVersion(): Promise<string | null> {
    try {
      const res = await fetch(`${getMultiplayerHttpBase()}/api/health?_ts=${Date.now()}`, {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      const data = await parseJsonSafe(res);
      return typeof data?.version === 'string' ? data.version : null;
    } catch {
      return null;
    }
  }

  public async ensureAuthenticatedToken(fallbackName?: string): Promise<string | null> {
    const existing = await this.ensureMultiplayerToken(fallbackName);
    if (existing) return existing;
    const online = await probeMultiplayerBackend();
    if (!online) return null;
    try {
      const guest = await this.loginAsGuest(fallbackName || 'Challenger');
      return guest.token || null;
    } catch {
      return null;
    }
  }

  public async renameSession(nickname: string): Promise<AuthSessionWithProfile | null> {
    if (!this.currentSession) return null;
    const clean = sanitizeLocalName(nickname);
    if (!this.currentSession.token) {
      const updated: AuthSession = { ...this.currentSession, nickname: clean };
      this.setSession(updated);
      return updated;
    }

    const res = await fetch(`${getMultiplayerHttpBase()}/api/auth/rename`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.currentSession.token}`,
      },
      body: JSON.stringify({ nickname: clean }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.token) {
      throw new Error(data?.error || 'Could not update display name.');
    }
    const updated: AuthSession = {
      ...this.currentSession,
      nickname: String(data.nickname),
      token: String(data.token),
    };
    this.setSession(updated);
    return {
      ...updated,
      serverProfile: data.profile ? normalizeProfile(data.profile) : undefined,
    };
  }

  public async fetchShopCatalog(): Promise<{
    items: CatalogItemRecord[];
    daily: DailyShopCatalog;
    dailyRewardTiers: DailyRewardTier[];
  }> {
    const res = await fetch(`${getMultiplayerHttpBase()}/api/shop/catalog`, {
      headers: { Accept: 'application/json' },
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.daily) {
      throw new Error(data?.error || 'Unable to load shop catalog.');
    }
    return {
      items: (data.items ?? []) as CatalogItemRecord[],
      daily: data.daily as DailyShopCatalog,
      dailyRewardTiers: (data.dailyRewardTiers ?? []) as DailyRewardTier[],
    };
  }

  public async fetchServerProfile(fallbackName?: string): Promise<PlayerProfile> {
    const token = await this.ensureAuthenticatedToken(fallbackName);
    if (!token) {
      throw new Error('Backend session unavailable.');
    }
    const res = await fetch(`${getMultiplayerHttpBase()}/api/profile/me`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.profile) {
      throw new Error(data?.error || 'Unable to load server profile.');
    }
    return normalizeProfile(data.profile);
  }

  public async purchaseCosmetic(
    itemId: string,
    fallbackName?: string
  ): Promise<{ profile: PlayerProfile; pricePaid: number }> {
    const token = await this.ensureAuthenticatedToken(fallbackName);
    if (!token) {
      throw new Error('Server connection required to verify shop purchase.');
    }
    const res = await fetch(`${getMultiplayerHttpBase()}/api/shop/purchase`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ itemId }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.profile) {
      throw new Error(data?.error || 'Purchase rejected by server.');
    }
    return {
      profile: normalizeProfile(data.profile),
      pricePaid: Number(data.pricePaid ?? 0),
    };
  }

  public async spinLuckRoyale(
    count: 1 | 5 | 11,
    pity: number,
    fallbackName?: string
  ): Promise<{
    profile: PlayerProfile;
    outcomes: LuckRoyaleSpinOutcome[];
    costPaid: number;
    nextLuckPity: number;
  }> {
    const token = await this.ensureAuthenticatedToken(fallbackName);
    if (!token) {
      throw new Error('Server connection required to spin Luck Royale.');
    }
    const res = await fetch(`${getMultiplayerHttpBase()}/api/royale/spin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ count, pity }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.profile || !Array.isArray(data?.outcomes)) {
      throw new Error(data?.error || 'Luck Royale spin rejected by server.');
    }
    return {
      profile: normalizeProfile(data.profile),
      outcomes: data.outcomes as LuckRoyaleSpinOutcome[],
      costPaid: Number(data.costPaid ?? 0),
      nextLuckPity: Number(data.nextLuckPity ?? 0),
    };
  }

  public async equipServerCosmetics(
    payload: {
      nickname?: string;
      characterId?: string;
      skinId?: string;
      costumeId?: string;
      faceId?: string;
      hatId?: string;
      celebrationId?: string;
      victoryPoseId?: string;
      trailId?: string;
    },
    fallbackName?: string
  ): Promise<PlayerProfile> {
    const token = await this.ensureAuthenticatedToken(fallbackName);
    if (!token) {
      throw new Error('Server connection required.');
    }
    const res = await fetch(`${getMultiplayerHttpBase()}/api/profile/equip`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.profile) {
      throw new Error(data?.error || 'Equip update rejected by server.');
    }
    return normalizeProfile(data.profile);
  }

  public async claimDailyReward(fallbackName?: string): Promise<{
    coins: number;
    xp: number;
    streak: number;
    leveledUp: boolean;
    profile: PlayerProfile;
  }> {
    const token = await this.ensureAuthenticatedToken(fallbackName);
    if (!token) {
      throw new Error('Server connection required to claim daily reward.');
    }
    const res = await fetch(`${getMultiplayerHttpBase()}/api/rewards/daily`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({}),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.profile) {
      throw new Error(data?.error || 'Daily login reward claim rejected.');
    }
    return {
      coins: Number(data.coins ?? 0),
      xp: Number(data.xp ?? 0),
      streak: Number(data.streak ?? 1),
      leveledUp: Boolean(data.leveledUp),
      profile: normalizeProfile(data.profile),
    };
  }

  public async recordSoloMatchReward(
    payload: {
      mode: GameModeId;
      mapId: MapId;
      qualified: boolean;
      won: boolean;
      rank: number | null;
      durationSec: number | null;
      isFinalRound: boolean;
    },
    fallbackName?: string
  ): Promise<{
    coins: number;
    xp: number;
    crowns: number;
    leveledUp: boolean;
    profile: PlayerProfile;
  }> {
    const token = await this.ensureAuthenticatedToken(fallbackName);
    if (!token) {
      throw new Error('Server connection required.');
    }
    const res = await fetch(`${getMultiplayerHttpBase()}/api/rewards/solo`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data?.profile) {
      throw new Error(data?.error || 'Unable to record solo match reward.');
    }
    return {
      coins: Number(data.coins ?? 0),
      xp: Number(data.xp ?? 0),
      crowns: Number(data.crowns ?? 0),
      leveledUp: Boolean(data.leveledUp),
      profile: normalizeProfile(data.profile),
    };
  }

  public async claimReward(grantId: string): Promise<{
    ok: boolean;
    coins: number;
    xp: number;
    crowns: number;
    won: boolean;
    qualified: boolean;
    leveledUp: boolean;
    profile: PlayerProfile | null;
  }> {
    if (!this.currentSession?.token) {
      throw new Error('Authentication required to claim rewards.');
    }
    const res = await fetch(`${getMultiplayerHttpBase()}/api/rewards/claim`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.currentSession.token}`,
      },
      body: JSON.stringify({ grantId }),
    });
    const data = await parseJsonSafe(res);
    if (!res.ok || !data) {
      throw new Error(data?.error || 'Reward claim rejected.');
    }
    return {
      ok: Boolean(data.ok),
      coins: Number(data.coins ?? 0),
      xp: Number(data.xp ?? 0),
      crowns: Number(data.crowns ?? 0),
      won: Boolean(data.won),
      qualified: Boolean(data.qualified),
      leveledUp: Boolean(data.leveledUp),
      profile: data.profile ? normalizeProfile(data.profile) : null,
    };
  }

  public async logout(): Promise<void> {
    if (auth.currentUser) {
      await signOut(auth).catch(() => {});
    }
    this.setSession(null);
  }
}

export const authClient = new AuthClient();
