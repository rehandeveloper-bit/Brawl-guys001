import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server, WebSocketTransport, matchMaker } from 'colyseus';
import { createServer as createViteServer } from 'vite';
import { ArenaRoom } from './server/ArenaRoom.ts';
import {
  extractBearerToken,
  getFirebaseProjectConfig,
  issueSessionToken,
  sanitizeDisplayName,
  verifyFirebaseIdToken,
  verifySessionToken,
} from './server/auth.ts';
import { createHttpRateLimiter } from './server/rateLimiter.ts';
import { rewardRegistry } from './server/rewards.ts';
import { progressionStore } from './server/progressionStore.ts';
import {
  DAILY_REWARD_TIERS,
  getAllPurchasableCatalog,
  getDailyShopCatalog,
} from './src/game-state/gameData.ts';
import { APP_VERSION } from './src/game-state/appVersion.ts';
import type { GameModeId, MapId } from './src/game-state/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_ONLY = process.env.SERVER_ONLY === 'true';
const cliPortIdx = process.argv.indexOf('--port');
const cliPort =
  cliPortIdx >= 0 && process.argv[cliPortIdx + 1]
    ? Number(process.argv[cliPortIdx + 1])
    : NaN;
const PORT =
  Number.isFinite(cliPort) && cliPort > 0
    ? cliPort
    : Number(process.env.PORT || (SERVER_ONLY ? 3001 : 3000));
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || '*';

const VALID_SOLO_MODES: GameModeId[] = ['race', 'survival', 'team', 'final', 'practice'];
const VALID_SOLO_MAPS: MapId[] = [
  'sky-rush',
  'lava-land',
  'ice-kingdom',
  'cyber-city',
  'jungle-run',
  'candy-world',
];

async function startServer() {
  let viteMiddleware: express.RequestHandler | null = null;
  if (!SERVER_ONLY && process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    viteMiddleware = vite.middlewares;
  }

  const authRateLimit = createHttpRateLimiter({
    windowMs: 60_000,
    maxRequests: 25,
    keyPrefix: 'auth',
  });
  const roomsRateLimit = createHttpRateLimiter({
    windowMs: 60_000,
    maxRequests: 90,
    keyPrefix: 'rooms',
  });
  const rewardRateLimit = createHttpRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    keyPrefix: 'reward',
  });
  const shopRateLimit = createHttpRateLimiter({
    windowMs: 60_000,
    maxRequests: 40,
    keyPrefix: 'shop',
  });

  const gameServer = new Server({
    transport: new WebSocketTransport(),
    greet: false,
    express: async (app) => {
      app.use(express.json({ limit: '32kb' }));

      // Enable CORS for standalone frontend <-> separate multiplayer server deployments
      app.use('/api', (req, res, next) => {
        res.setHeader('Access-Control-Allow-Origin', CLIENT_ORIGIN);
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        if (req.method === 'OPTIONS') {
          res.status(204).end();
          return;
        }
        next();
      });

      app.get('/api/health', (_req, res) => {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.json({
          ok: true,
          engine: 'colyseus',
          standalone: SERVER_ONLY,
          version: APP_VERSION,
        });
      });

      // Guest authentication — binds Firebase Anonymous UID when available, otherwise issues a guest session ID
      app.post('/api/auth/guest', authRateLimit, async (req, res) => {
        const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
        if (idToken) {
          const verified = await verifyFirebaseIdToken(idToken);
          if (!verified) {
            res.status(401).json({ error: 'Invalid Firebase guest session token.' });
            return;
          }
          const nickname = sanitizeDisplayName(req.body?.nickname, verified.name);
          const token = issueSessionToken(verified.uid, nickname, 'guest');
          const profile = progressionStore.getOrCreateProfile(verified.uid, nickname);
          res.json({
            token,
            playerId: verified.uid,
            nickname,
            authType: 'guest',
            profile,
          });
          return;
        }

        const nickname = sanitizeDisplayName(req.body?.nickname, 'GuestRunner');
        const guestId = `guest_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        const token = issueSessionToken(guestId, nickname, 'guest');
        const profile = progressionStore.getOrCreateProfile(guestId, nickname);
        res.json({
          token,
          playerId: guestId,
          nickname,
          authType: 'guest',
          profile,
        });
      });

      // Firebase social authentication (Google / Facebook) — verifies Firebase ID token and binds verified UID
      const handleFirebaseAuth = async (req: express.Request, res: express.Response) => {
        const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
        if (!idToken) {
          res.status(400).json({ error: 'Missing Firebase ID token.' });
          return;
        }
        const verified = await verifyFirebaseIdToken(idToken);
        if (!verified) {
          res.status(401).json({ error: 'Invalid or unverified account token.' });
          return;
        }
        const customName = sanitizeDisplayName(req.body?.nickname, verified.name);
        const token = issueSessionToken(verified.uid, customName, verified.provider);
        const profile = progressionStore.getOrCreateProfile(verified.uid, customName);
        res.json({
          token,
          playerId: verified.uid,
          nickname: customName,
          authType: verified.provider,
          profile,
        });
      };

      app.post('/api/auth/google', authRateLimit, handleFirebaseAuth);
      app.post('/api/auth/facebook', authRateLimit, handleFirebaseAuth);

      // Authenticated nickname update — refreshes signed session token & persistent profile
      app.post('/api/auth/rename', authRateLimit, (req, res) => {
        const rawToken = extractBearerToken(req.headers.authorization);
        const claims = verifySessionToken(rawToken);
        if (!claims) {
          res.status(401).json({ error: 'Valid session token required.' });
          return;
        }
        const nickname = sanitizeDisplayName(req.body?.nickname, claims.name);
        const token = issueSessionToken(claims.sub, nickname, claims.authType);
        const profile = progressionStore.updateNickname(claims.sub, nickname);
        res.json({
          token,
          playerId: claims.sub,
          nickname,
          authType: claims.authType,
          profile,
        });
      });

      // Canonical shop catalog & daily rotating discounted offers
      app.get('/api/shop/catalog', shopRateLimit, (_req, res) => {
        const daily = getDailyShopCatalog(new Date());
        res.json({
          items: getAllPurchasableCatalog(),
          daily,
          dailyRewardTiers: DAILY_REWARD_TIERS,
        });
      });

      // Authoritative player profile fetch
      app.get('/api/profile/me', shopRateLimit, (req, res) => {
        const rawToken = extractBearerToken(req.headers.authorization);
        const claims = verifySessionToken(rawToken);
        if (!claims) {
          res.status(401).json({ error: 'Authentication required.' });
          return;
        }
        const profile = progressionStore.getOrCreateProfile(claims.sub, claims.name);
        res.json({ profile });
      });

      // Verified Firebase Firestore sync — fetches the caller's own Firestore doc using their Firebase ID token
      app.post('/api/profile/sync-firebase', shopRateLimit, async (req, res) => {
        const rawToken = extractBearerToken(req.headers.authorization);
        const claims = verifySessionToken(rawToken);
        const firebaseIdToken =
          typeof req.body?.firebaseIdToken === 'string' ? req.body.firebaseIdToken.trim() : '';
        if (!claims || !firebaseIdToken) {
          res.status(401).json({ error: 'Valid session and Firebase token required.' });
          return;
        }
        const verified = await verifyFirebaseIdToken(firebaseIdToken);
        if (!verified || verified.uid !== claims.sub) {
          res.status(403).json({ error: 'Firebase identity mismatch.' });
          return;
        }
        const cfg = getFirebaseProjectConfig();
        if (!cfg) {
          res.json({ ok: true, profile: progressionStore.getOrCreateProfile(claims.sub, claims.name) });
          return;
        }

        try {
          const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
            cfg.projectId
          )}/databases/${encodeURIComponent(
            cfg.firestoreDatabaseId
          )}/documents/users/${encodeURIComponent(verified.uid)}`;
          const docRes = await fetch(url, {
            headers: {
              Accept: 'application/json',
              Authorization: `Bearer ${firebaseIdToken}`,
            },
          });
          if (!docRes.ok) {
            res.json({
              ok: true,
              profile: progressionStore.getOrCreateProfile(claims.sub, claims.name),
            });
            return;
          }
          const docJson = (await docRes.json()) as { fields?: Record<string, any> };
          const fields = docJson?.fields ?? {};
          const str = (k: string) =>
            typeof fields[k]?.stringValue === 'string' ? fields[k].stringValue : undefined;
          const intVal = (k: string) => {
            const raw = fields[k]?.integerValue ?? fields[k]?.doubleValue;
            const n = Number(raw);
            return Number.isFinite(n) ? Math.floor(n) : undefined;
          };
          const strArr = (k: string) => {
            const vals = fields[k]?.arrayValue?.values;
            if (!Array.isArray(vals)) return undefined;
            return vals
              .map((v: any) => (typeof v?.stringValue === 'string' ? v.stringValue : null))
              .filter((v: string | null): v is string => v !== null);
          };

          const merged = progressionStore.syncFromCloudProfile(verified.uid, claims.name, {
            nickname: str('nickname'),
            coins: intVal('coins'),
            xp: intVal('xp'),
            level: intVal('level'),
            crowns: intVal('crowns'),
            wins: intVal('wins'),
            matchesPlayed: intVal('matchesPlayed'),
            qualifications: intVal('qualifications'),
            dailyLoginStreak: intVal('dailyLoginStreak'),
            lastDailyClaimDate: str('lastDailyClaimDate'),
            unlockedCharacters: strArr('unlockedCharacters'),
            unlockedSkins: strArr('unlockedSkins'),
            unlockedCostumes: strArr('unlockedCostumes'),
            unlockedFaces: strArr('unlockedFaces'),
            unlockedCelebrations: strArr('unlockedCelebrations'),
            unlockedVictoryPoses: strArr('unlockedVictoryPoses'),
            unlockedAccessories: strArr('unlockedAccessories'),
            equippedCharacterId: str('equippedCharacterId'),
            equippedSkinId: str('equippedSkinId'),
            equippedCostumeId: str('equippedCostumeId'),
            equippedFaceId: str('equippedFaceId'),
            equippedHatId: str('equippedHatId'),
            equippedCelebrationId: str('equippedCelebrationId'),
            equippedVictoryPoseId: str('equippedVictoryPoseId'),
            equippedTrailId: str('equippedTrailId'),
          });

          res.json({ ok: true, profile: merged });
        } catch {
          res.json({
            ok: true,
            profile: progressionStore.getOrCreateProfile(claims.sub, claims.name),
          });
        }
      });

      // Server-validated cosmetic shop purchase (strict balance & ownership checks)
      app.post('/api/shop/purchase', shopRateLimit, (req, res) => {
        const rawToken = extractBearerToken(req.headers.authorization);
        const claims = verifySessionToken(rawToken);
        if (!claims) {
          res.status(401).json({ error: 'Sign in required before making shop purchases.' });
          return;
        }
        const result = progressionStore.purchaseCosmetic(
          claims.sub,
          claims.name,
          req.body?.itemId
        );
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json({
          ok: true,
          itemId: result.itemId,
          pricePaid: result.pricePaid,
          profile: result.profile,
        });
      });

      // Server-validated Luck Royale spin (special characters & emotes)
      app.post('/api/royale/spin', shopRateLimit, (req, res) => {
        const rawToken = extractBearerToken(req.headers.authorization);
        const claims = verifySessionToken(rawToken);
        if (!claims) {
          res.status(401).json({ error: 'Sign in required before spinning Luck Royale.' });
          return;
        }
        const result = progressionStore.spinLuckRoyale(
          claims.sub,
          claims.name,
          req.body?.count,
          req.body?.pity
        );
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json({
          ok: true,
          outcomes: result.outcomes,
          costPaid: result.costPaid,
          nextLuckPity: result.nextLuckPity,
          profile: result.profile,
        });
      });

      // Server-validated cosmetic equip & nickname update (verifies ownership of every cosmetic)
      app.post('/api/profile/equip', shopRateLimit, (req, res) => {
        const rawToken = extractBearerToken(req.headers.authorization);
        const claims = verifySessionToken(rawToken);
        if (!claims) {
          res.status(401).json({ error: 'Authentication required to save loadout.' });
          return;
        }
        const result = progressionStore.equipCosmetics(claims.sub, claims.name, req.body ?? {});
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json({ ok: true, profile: result.profile });
      });

      // Server-validated Daily Login Reward (strictly once per UTC day)
      app.post('/api/rewards/daily', rewardRateLimit, (req, res) => {
        const rawToken = extractBearerToken(req.headers.authorization);
        const claims = verifySessionToken(rawToken);
        if (!claims) {
          res.status(401).json({ error: 'Authentication required to claim daily rewards.' });
          return;
        }
        const result = progressionStore.claimDailyLoginReward(claims.sub, claims.name);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        res.json({
          ok: true,
          coins: result.coins,
          xp: result.xp,
          streak: result.streak,
          leveledUp: result.leveledUp,
          profile: result.profile,
        });
      });

      // Single-use server-verified multiplayer reward claim endpoint
      app.post('/api/rewards/claim', rewardRateLimit, (req, res) => {
        const rawToken = extractBearerToken(req.headers.authorization);
        const claims = verifySessionToken(rawToken);
        if (!claims) {
          res.status(401).json({ error: 'Authentication required to claim rewards.' });
          return;
        }
        const grantId = typeof req.body?.grantId === 'string' ? req.body.grantId.trim() : '';
        const result = rewardRegistry.claimGrant(grantId, claims.sub);
        if (!result.ok) {
          res.status(result.status).json({ error: result.error });
          return;
        }
        const updated = progressionStore.recordMatchReward(claims.sub, claims.name, {
          matchId: result.grant.matchId,
          mode: result.grant.mode,
          mapId: result.grant.mapId,
          coins: result.grant.coins,
          xp: result.grant.xp,
          crowns: result.grant.crowns,
          qualified: result.grant.qualified,
          won: result.grant.won,
          rank: result.grant.rank,
          durationSec: result.grant.durationSec,
          isFinalRound: result.grant.isFinalRound,
        });
        res.json({
          ok: true,
          grantId: result.grant.grantId,
          coins: result.grant.coins,
          xp: result.grant.xp,
          crowns: result.grant.crowns,
          qualified: result.grant.qualified,
          won: result.grant.won,
          leveledUp: updated.leveledUp,
          profile: updated.profile,
        });
      });

      // Server-calculated rewards for solo/AI matches when connected to backend
      app.post('/api/rewards/solo', rewardRateLimit, (req, res) => {
        const rawToken = extractBearerToken(req.headers.authorization);
        const claims = verifySessionToken(rawToken);
        if (!claims) {
          res.status(401).json({ error: 'Authentication required.' });
          return;
        }
        const mode: GameModeId = VALID_SOLO_MODES.includes(req.body?.mode)
          ? req.body.mode
          : 'practice';
        const mapId: MapId = VALID_SOLO_MAPS.includes(req.body?.mapId)
          ? req.body.mapId
          : 'sky-rush';
        const qualified = Boolean(req.body?.qualified);
        const won = Boolean(req.body?.won) && qualified;
        const isFinalRound = Boolean(req.body?.isFinalRound);
        const rank =
          typeof req.body?.rank === 'number' &&
          Number.isFinite(req.body.rank) &&
          req.body.rank >= 1 &&
          req.body.rank <= 20
            ? Math.floor(req.body.rank)
            : null;
        const durationSec =
          typeof req.body?.durationSec === 'number' &&
          Number.isFinite(req.body.durationSec) &&
          req.body.durationSec >= 5 &&
          req.body.durationSec <= 600
            ? Number(req.body.durationSec.toFixed(2))
            : null;

        // Server strictly calculates coins, XP, and crowns — ignores any client values
        let coins = 0;
        let xp = 0;
        let crowns = 0;
        if (isFinalRound) {
          if (won) {
            coins = mode === 'practice' ? 95 : 200;
            xp = mode === 'practice' ? 110 : 210;
            crowns = mode === 'practice' ? 0 : 1;
          } else {
            coins = 40;
            xp = 50;
          }
        } else {
          coins = qualified ? 60 : 30;
          xp = qualified ? 80 : 35;
        }
        if (qualified && rank === 1) {
          coins += 20;
          xp += 25;
        }

        const matchId = `solo_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        const updated = progressionStore.recordMatchReward(claims.sub, claims.name, {
          matchId,
          mode,
          mapId,
          coins,
          xp,
          crowns,
          qualified,
          won,
          rank,
          durationSec,
          isFinalRound,
        });

        res.json({
          ok: true,
          coins,
          xp,
          crowns,
          leveledUp: updated.leveledUp,
          profile: updated.profile,
        });
      });

      app.get('/api/rooms', roomsRateLimit, async (_req, res) => {
        try {
          const listings = await matchMaker.query({ name: 'arena_room' });
          const rooms = listings.map((r) => ({
            roomId: r.roomId,
            roomCode: (r.metadata?.roomCode as string) ?? r.roomId.slice(0, 6).toUpperCase(),
            hostName: (r.metadata?.hostName as string) ?? 'Host',
            mode: (r.metadata?.mode as string) ?? 'race',
            mapId: (r.metadata?.mapId as string) ?? 'sky-rush',
            playerCount: r.clients,
            maxPlayers: r.maxClients,
            humanCount: Number(r.metadata?.humanCount ?? r.clients),
            botCount: Number(r.metadata?.botCount ?? 0),
            fillBots: Boolean(r.metadata?.fillBots ?? true),
            minPlayers: Number(r.metadata?.minPlayers ?? 2),
            hasPassword: Boolean(r.metadata?.hasPassword ?? false),
            status: (r.metadata?.status as string) ?? 'waiting',
          }));
          res.json({ rooms });
        } catch {
          res.json({ rooms: [] });
        }
      });

      app.get('/api/rooms/resolve/:code', roomsRateLimit, async (req, res) => {
        const code = String(req.params.code || '').trim().toUpperCase();
        if (!/^[A-Z0-9_-]{3,32}$/.test(code)) {
          res.status(400).json({ error: 'Invalid room code format.' });
          return;
        }
        try {
          const listings = await matchMaker.query({ name: 'arena_room' });
          const match = listings.find(
            (r) =>
              String(r.metadata?.roomCode ?? '').toUpperCase() === code ||
              r.roomId.toUpperCase() === code
          );
          if (!match) {
            res.status(404).json({ error: `Room "${code}" not found.` });
            return;
          }
          res.json({
            roomId: match.roomId,
            roomCode: match.metadata?.roomCode ?? code,
            hasPassword: Boolean(match.metadata?.hasPassword ?? false),
          });
        } catch {
          res.status(500).json({ error: 'Unable to query rooms.' });
        }
      });

      if (SERVER_ONLY) {
        app.get('/', (_req, res) => {
          res.json({
            service: 'Ultimate Fall Arena Multiplayer Server',
            engine: 'Colyseus 0.18 + WebSocket',
            health: '/api/health',
          });
        });
      } else if (viteMiddleware) {
        app.use(viteMiddleware);
      } else {
        const distDir = path.resolve(__dirname, 'dist');
        app.use(
          express.static(distDir, {
            setHeaders: (res, filePath) => {
              if (filePath.endsWith('.html')) {
                res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
                res.setHeader('Pragma', 'no-cache');
                res.setHeader('Expires', '0');
              } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
                res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
              }
            },
          })
        );
        app.get('*', (_req, res) => {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
          res.sendFile(path.join(distDir, 'index.html'));
        });
      }
    },
  });

  gameServer.define('arena_room', ArenaRoom).filterBy(['isPublic']);

  await gameServer.listen(PORT, '0.0.0.0');
  console.log(
    `Ultimate Fall Arena Colyseus server (${SERVER_ONLY ? 'standalone' : 'full-stack'}) running on http://0.0.0.0:${PORT}`
  );
}

startServer();
