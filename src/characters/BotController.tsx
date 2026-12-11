import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { CapsuleCollider, RapierRigidBody, RigidBody, useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { CharacterAnimState, MapId, TeamColor } from '../game-state/types';
import { getCharacterById } from '../game-state/gameData';
import { COURSE_DATA, sampleZoneForces } from '../scenes/levelDefinitions';
import { CharacterModel } from './CharacterModel';
import { spawnParticles } from '../scenes/ParticleEffects';
import { removeSpectatorTarget, updateSpectatorTarget } from './spectatorRegistry';
import {
  type ParticipantStatus,
  computeTeleportDestination,
  consumeAbilityKnockback,
  getNearbyDistractingDecoy,
  getParticipantStatus,
  isPointOnEnemySnowPatch,
  removeAbilityParticipant,
  triggerLocalAbilityEffect,
  triggerSnowSlipEffect,
  updateAbilityParticipant,
} from './abilityBus';

interface BotControllerProps {
  id: string;
  name: string;
  characterId?: string;
  skinId: string;
  hatId: string;
  costumeId?: string;
  faceId?: string;
  celebrationId?: string;
  mapId: MapId;
  team: TeamColor;
  spawnPos: [number, number, number];
  laneOffset: number;
  speedFactor: number;
  canMove: boolean;
  showName: boolean;
  qualified: boolean;
  eliminated: boolean;
  onBotQualify: (id: string) => void;
  onBotEliminated: (id: string) => void;
  onBotProgress?: (id: string, z: number) => void;
}

const INITIAL_BOT_STATUS: ParticipantStatus = {
  blinded: false,
  shaken: false,
  trappedInBalloon: false,
  vanished: false,
  turboBoosting: false,
  speedBoosted: false,
  zeroGravity: false,
  howlHighlighted: false,
  howlRadar: false,
  wobbled: false,
  snowSlipped: false,
  distractTarget: null,
  shieldType: null,
};

function botStatusChanged(a: ParticipantStatus, b: ParticipantStatus): boolean {
  return (
    a.blinded !== b.blinded ||
    a.shaken !== b.shaken ||
    a.trappedInBalloon !== b.trappedInBalloon ||
    a.vanished !== b.vanished ||
    a.turboBoosting !== b.turboBoosting ||
    a.speedBoosted !== b.speedBoosted ||
    a.zeroGravity !== b.zeroGravity ||
    a.howlHighlighted !== b.howlHighlighted ||
    a.wobbled !== b.wobbled ||
    a.snowSlipped !== b.snowSlipped ||
    a.shieldType !== b.shieldType
  );
}

const FEELER_COS = Math.cos(Math.PI * 0.24); // ~43 deg obstacle dodge feelers
const FEELER_SIN = Math.sin(Math.PI * 0.24);

export const BotController: React.FC<BotControllerProps> = ({
  id,
  name,
  characterId = 'char-classic',
  skinId,
  hatId,
  costumeId = 'costume-none',
  faceId = 'face-classic',
  celebrationId = 'celeb-cheer',
  mapId,
  team,
  spawnPos,
  laneOffset,
  speedFactor,
  canMove,
  showName,
  qualified,
  eliminated,
  onBotQualify,
  onBotEliminated,
  onBotProgress,
}) => {
  const course = COURSE_DATA[mapId];
  const characterDef = getCharacterById(characterId);
  const rbRef = useRef<RapierRigidBody>(null);
  const visualRef = useRef<THREE.Group>(null);
  const { rapier, world } = useRapier();

  const waypointIdxRef = useRef(0);
  const highestSafeWpRef = useRef(0);
  const yawRef = useRef(Math.PI);
  const animRef = useRef<CharacterAnimState>('idle');
  const [animState, setAnimState] = useState<CharacterAnimState>('idle');
  const [statusFlags, setStatusFlags] = useState<ParticipantStatus>(INITIAL_BOT_STATUS);
  const statusFlagsRef = useRef<ParticipantStatus>(INITIAL_BOT_STATUS);
  const jumpCooldownRef = useRef(0.15 + Math.random() * 0.25);
  const diveTimerRef = useRef(0);
  const diveCooldownRef = useRef(0);
  const knockbackStunRef = useRef(0);
  const sliceTimerRef = useRef(0);
  const sliceDirRef = useRef(new THREE.Vector2(0, -1));
  const abilityCooldownRef = useRef(4 + Math.random() * 6);
  const finishedRef = useRef(false);
  const eliminatedRef = useRef(false);
  const stuckTimerRef = useRef(0);
  const unstuckSideTimerRef = useRef(0);
  const unstuckSideSignRef = useRef(laneOffset >= 0 ? 1 : -1);
  const lastPosRef = useRef(new THREE.Vector3(spawnPos[0], spawnPos[1], spawnPos[2]));
  const wasGroundedRef = useRef(true);
  const prevVelYRef = useRef(0);
  const lastFootstepDustRef = useRef(0);

  useEffect(() => {
    waypointIdxRef.current = 0;
    highestSafeWpRef.current = 0;
    finishedRef.current = false;
    eliminatedRef.current = false;
    sliceTimerRef.current = 0;
    diveTimerRef.current = 0;
    diveCooldownRef.current = 0;
    stuckTimerRef.current = 0;
    unstuckSideTimerRef.current = 0;
    abilityCooldownRef.current = 4 + Math.random() * 6;
    lastPosRef.current.set(spawnPos[0], spawnPos[1], spawnPos[2]);
    if (rbRef.current) {
      rbRef.current.setTranslation({ x: spawnPos[0], y: spawnPos[1], z: spawnPos[2] }, true);
      rbRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapId]);

  useEffect(() => {
    return () => {
      removeSpectatorTarget(id);
      removeAbilityParticipant(id);
    };
  }, [id]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const rb = rbRef.current;
    if (!rb || eliminated || eliminatedRef.current) {
      updateSpectatorTarget(id, name, 0, 0, 0, false);
      updateAbilityParticipant(id, name, true, false, team, 0, 0, 0, false);
      return;
    }

    const pos = rb.translation();
    const vel = rb.linvel();
    const isActive = !qualified && !eliminated && !finishedRef.current;
    updateSpectatorTarget(id, name, pos.x, pos.y, pos.z, !qualified && !eliminated);
    updateAbilityParticipant(id, name, true, false, team, pos.x, pos.y, pos.z, isActive);

    if (canMove && isActive && isPointOnEnemySnowPatch(pos.x, pos.y, pos.z, id, team)) {
      triggerSnowSlipEffect(id, 1400);
    }

    const effectStatus = getParticipantStatus(id);
    if (botStatusChanged(effectStatus, statusFlagsRef.current)) {
      statusFlagsRef.current = effectStatus;
      setStatusFlags(effectStatus);
    }

    if (pos.y < course.fallY) {
      if (course.isSurvivalArena) {
        eliminatedRef.current = true;
        onBotEliminated(id);
        return;
      } else {
        const safeIdx = Math.max(0, highestSafeWpRef.current - 1);
        const wp = safeIdx > 0 ? course.waypoints[safeIdx] : spawnPos;
        waypointIdxRef.current = safeIdx > 0 ? safeIdx : 0;
        const safeOffset = THREE.MathUtils.clamp(laneOffset * 0.28, -0.6, 0.6);
        rb.setTranslation({ x: wp[0] + safeOffset, y: wp[1] + 2.3, z: wp[2] }, true);
        rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
        diveTimerRef.current = 0;
        sliceTimerRef.current = 0;
        stuckTimerRef.current = 0;
        unstuckSideTimerRef.current = 0;
        lastPosRef.current.set(wp[0] + safeOffset, wp[1] + 2.3, wp[2]);
        return;
      }
    }

    if (onBotProgress) {
      onBotProgress(id, pos.z);
    }

    if (!course.isSurvivalArena && course.finishZ !== null && pos.z <= course.finishZ + 1.5) {
      if (!finishedRef.current) {
        finishedRef.current = true;
        onBotQualify(id);
      }
    }

    const ray = new rapier.Ray({ x: pos.x, y: pos.y - 0.55, z: pos.z }, { x: 0, y: -1, z: 0 });
    const hit = world.castRay(ray, 0.45, true, undefined, undefined, undefined, rb);
    const grounded = hit !== null;
    if (grounded && !wasGroundedRef.current && prevVelYRef.current < -5.0) {
      spawnParticles([pos.x, pos.y - 0.72, pos.z], '#F1F5F9', 5, {
        spreadMin: 1.2,
        spreadMax: 2.8,
        upMin: 0.5,
        upMax: 1.6,
        sizeMin: 0.05,
        sizeMax: 0.095,
        lifeMin: 0.24,
        lifeMax: 0.4,
        gravity: 7,
        yJitter: 0.06,
      });
    }
    wasGroundedRef.current = grounded;
    prevVelYRef.current = vel.y;

    jumpCooldownRef.current = Math.max(0, jumpCooldownRef.current - dt);
    diveTimerRef.current = Math.max(0, diveTimerRef.current - dt);
    diveCooldownRef.current = Math.max(0, diveCooldownRef.current - dt);
    knockbackStunRef.current = Math.max(0, knockbackStunRef.current - dt);
    sliceTimerRef.current = Math.max(0, sliceTimerRef.current - dt);
    abilityCooldownRef.current = Math.max(0, abilityCooldownRef.current - dt);
    unstuckSideTimerRef.current = Math.max(0, unstuckSideTimerRef.current - dt);

    let nextVx = vel.x;
    let nextVy = vel.y;
    let nextVz = vel.z;

    if (canMove && !qualified && !finishedRef.current) {
      const waypoints = course.waypoints;
      const currentWpIdx = Math.min(waypointIdxRef.current, Math.max(0, waypoints.length - 1));
      const target = waypoints[currentWpIdx] ?? [0, 1, -135];
      const isLastWp = currentWpIdx >= waypoints.length - 1;

      // Keep tight lane discipline on narrow off-center platforms so bots don't walk off edges
      const clampedLane =
        Math.abs(target[0]) > 1.0
          ? THREE.MathUtils.clamp(laneOffset * 0.25, -0.55, 0.55)
          : isLastWp
          ? THREE.MathUtils.clamp(laneOffset * 0.45, -1.2, 1.2)
          : THREE.MathUtils.clamp(laneOffset * 0.55, -1.5, 1.5);

      let tx = course.isSurvivalArena
        ? target[0] + Math.sin(currentWpIdx + laneOffset) * 2.1
        : target[0] + clampedLane;
      let tz = target[2];

      // Check decoy distraction (Clown Balloon Decoy / Agent 47 Mirror Double)
      const nearbyDecoy =
        effectStatus.distractTarget ??
        getNearbyDistractingDecoy(pos.x, pos.y, pos.z, id, team, 8.5);
      if (nearbyDecoy) {
        tx = nearbyDecoy[0];
        tz = nearbyDecoy[2];
      }

      const dx = tx - pos.x;
      const dz = tz - pos.z;
      const distSq = dx * dx + dz * dz;

      if (!nearbyDecoy) {
        if (course.isSurvivalArena) {
          if (distSq < 10) {
            waypointIdxRef.current = (currentWpIdx + 1) % waypoints.length;
          }
        } else if (!isLastWp && (distSq < 13 || pos.z <= target[2] + 0.75)) {
          waypointIdxRef.current = currentWpIdx + 1;
        }
      }

      if (grounded && currentWpIdx > highestSafeWpRef.current) {
        highestSafeWpRef.current = currentWpIdx;
      }

      const len = Math.sqrt(distSq) || 1;
      let dirX = dx / len;
      let dirZ = dz / len;

      // Sample ground ahead for gap jumping & hazard avoidance
      let aheadGroundMissing = false;
      if (sliceTimerRef.current <= 0 && !effectStatus.trappedInBalloon) {
        const aheadRay = new rapier.Ray(
          { x: pos.x + dirX * 1.15, y: pos.y + 0.35, z: pos.z + dirZ * 1.15 },
          { x: 0, y: -1, z: 0 }
        );
        const aheadHit = world.castRay(aheadRay, 2.55, true, undefined, undefined, undefined, rb);
        aheadGroundMissing = aheadHit === null;

        // If on a survival arena edge, steer inward instead of jumping off
        if (course.isSurvivalArena && aheadGroundMissing) {
          const toCenterLen = Math.hypot(pos.x, pos.z) || 1;
          dirX = -pos.x / toCenterLen;
          dirZ = -pos.z / toCenterLen;
          aheadGroundMissing = false;
        }
      }

      let teleportedThisFrame = false;

      if (
        characterDef.abilityId !== 'none' &&
        abilityCooldownRef.current <= 0 &&
        grounded &&
        !effectStatus.trappedInBalloon &&
        (!course.isSurvivalArena || characterDef.abilityId !== 'teleport')
      ) {
        abilityCooldownRef.current = characterDef.cooldownSec + 3.5 + Math.random() * 4;
        spawnParticles([pos.x, pos.y + 0.5, pos.z], characterDef.accentColor, 12);

        let targetPos: [number, number, number] | undefined;
        if (characterDef.abilityId === 'teleport') {
          targetPos = computeTeleportDestination(mapId, pos, 0);
          rb.setTranslation({ x: targetPos[0], y: targetPos[1], z: targetPos[2] }, true);
          rb.setLinvel({ x: 0, y: 0.5, z: 0 }, true);
          spawnParticles(targetPos, '#FACC15', 16);
          const nextWp = course.waypoints.findIndex((wp) => wp[2] < targetPos![2] - 2);
          if (nextWp >= 0) {
            waypointIdxRef.current = nextWp;
            highestSafeWpRef.current = Math.max(highestSafeWpRef.current, nextWp);
          }
          nextVx = 0;
          nextVy = 0.5;
          nextVz = 0;
          teleportedThisFrame = true;
        } else if (characterDef.abilityId === 'bunnyBounce') {
          nextVy = 17.8;
          jumpCooldownRef.current = 1.0;
          spawnParticles([pos.x, pos.y - 0.5, pos.z], '#F472B6', 14);
        } else if (characterDef.abilityId === 'swiftSlice') {
          targetPos = [pos.x + dirX * 7.5, pos.y, pos.z + dirZ * 7.5];
          sliceTimerRef.current = 0.34;
          sliceDirRef.current.set(dirX, dirZ);
          nextVx = dirX * 20.5;
          nextVz = dirZ * 20.5;
          nextVy = Math.max(nextVy, 2.2);
        } else if (characterDef.abilityId === 'turboDash') {
          targetPos = [pos.x + dirX * 9, pos.y, pos.z + dirZ * 9];
          nextVx = dirX * 15.0;
          nextVz = dirZ * 15.0;
        } else if (characterDef.abilityId === 'mirrorDouble') {
          targetPos = [pos.x + dirX * 14, pos.y, pos.z + dirZ * 14];
        }

        triggerLocalAbilityEffect(
          id,
          name,
          characterDef.id,
          [pos.x, pos.y, pos.z],
          team,
          targetPos
        );
      }

      const pendingKb = consumeAbilityKnockback(id);
      if (pendingKb) {
        nextVx = pendingKb.vx;
        nextVy = pendingKb.vy;
        nextVz = pendingKb.vz;
        knockbackStunRef.current =
          pendingKb.kind === 'dinoStomp'
            ? 0.25
            : pendingKb.kind === 'dragonBurst'
            ? 0.34
            : 0.48;
        const pColor =
          pendingKb.kind === 'dinoStomp'
            ? '#4ADE80'
            : pendingKb.kind === 'dragonBurst'
            ? '#FB923C'
            : '#22C55E';
        spawnParticles([pos.x, pos.y + 0.4, pos.z], pColor, 12);
        rb.setLinvel({ x: nextVx, y: nextVy, z: nextVz }, true);
      } else if (!teleportedThisFrame) {
        if (effectStatus.trappedInBalloon) {
          nextVx = vel.x * 0.85;
          nextVz = vel.z * 0.85;
          nextVy = pos.y < 10 ? 1.2 : 0.05;
          rb.setLinvel({ x: nextVx, y: nextVy, z: nextVz }, true);
        } else {
          // Forward obstacle sensing: hurdle jump vs tall wall steering
          let wantHurdleJump = false;
          if (!effectStatus.blinded && sliceTimerRef.current <= 0) {
            const lowObsRay = new rapier.Ray(
              { x: pos.x + dirX * 0.42, y: pos.y - 0.32, z: pos.z + dirZ * 0.42 },
              { x: dirX, y: 0, z: dirZ }
            );
            const highObsRay = new rapier.Ray(
              { x: pos.x + dirX * 0.42, y: pos.y + 0.44, z: pos.z + dirZ * 0.42 },
              { x: dirX, y: 0, z: dirZ }
            );
            const lowHit = world.castRay(lowObsRay, 1.55, true, undefined, undefined, undefined, rb);
            const highHit = world.castRay(highObsRay, 1.8, true, undefined, undefined, undefined, rb);

            if (lowHit !== null && highHit === null) {
              wantHurdleJump = true;
            } else if (highHit !== null) {
              // Steer around tall wall / pillar using angled feeler rays
              const leftX = dirX * FEELER_COS - dirZ * FEELER_SIN;
              const leftZ = dirX * FEELER_SIN + dirZ * FEELER_COS;
              const rightX = dirX * FEELER_COS + dirZ * FEELER_SIN;
              const rightZ = -dirX * FEELER_SIN + dirZ * FEELER_COS;

              const leftHit = world.castRay(
                new rapier.Ray({ x: pos.x, y: pos.y + 0.1, z: pos.z }, { x: leftX, y: 0, z: leftZ }),
                2.5,
                true,
                undefined,
                undefined,
                undefined,
                rb
              );
              const rightHit = world.castRay(
                new rapier.Ray({ x: pos.x, y: pos.y + 0.1, z: pos.z }, { x: rightX, y: 0, z: rightZ }),
                2.5,
                true,
                undefined,
                undefined,
                undefined,
                rb
              );

              const leftClear = leftHit ? leftHit.timeOfImpact : 99;
              const rightClear = rightHit ? rightHit.timeOfImpact : 99;
              if (leftClear > rightClear + 0.15) {
                dirX = leftX;
                dirZ = leftZ;
              } else if (rightClear > leftClear + 0.15) {
                dirX = rightX;
                dirZ = rightZ;
              } else if (laneOffset >= 0) {
                dirX = rightX;
                dirZ = rightZ;
              } else {
                dirX = leftX;
                dirZ = leftZ;
              }
            }
          }

          if (unstuckSideTimerRef.current > 0) {
            const sideX = -dirZ * unstuckSideSignRef.current;
            const sideZ = dirX * unstuckSideSignRef.current;
            dirX = dirX * 0.45 + sideX * 0.89;
            dirZ = dirZ * 0.45 + sideZ * 0.89;
            const sLen = Math.hypot(dirX, dirZ) || 1;
            dirX /= sLen;
            dirZ /= sLen;
          }

          if (effectStatus.blinded) {
            dirX += Math.sin(state.clock.elapsedTime * 3.8 + laneOffset) * 0.65;
            dirZ += Math.cos(state.clock.elapsedTime * 3.1 + laneOffset) * 0.35;
            const bLen = Math.hypot(dirX, dirZ) || 1;
            dirX /= bLen;
            dirZ /= bLen;
          }

          const targetYaw = Math.atan2(dirX, dirZ);
          let diff = targetYaw - yawRef.current;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          yawRef.current += diff * Math.min(1, dt * 12);

          let speedMod = effectStatus.blinded ? 0.65 : effectStatus.shaken ? 0.85 : 1.0;
          if (effectStatus.turboBoosting) speedMod *= 1.4;
          else if (effectStatus.speedBoosted) speedMod *= 1.24;
          if (effectStatus.wobbled) speedMod *= 0.86;

          const botSpeed = 9.8 * speedFactor * speedMod;
          const steerLerp = effectStatus.snowSlipped ? 2.8 : grounded ? 11 : 6.8;
          if (sliceTimerRef.current > 0) {
            nextVx = sliceDirRef.current.x * 20.5;
            nextVz = sliceDirRef.current.y * 20.5;
          } else if (diveTimerRef.current <= 0 && knockbackStunRef.current <= 0) {
            nextVx = THREE.MathUtils.lerp(vel.x, dirX * botSpeed, Math.min(1, dt * steerLerp));
            nextVz = THREE.MathUtils.lerp(vel.z, dirZ * botSpeed, Math.min(1, dt * steerLerp));
          }

          if (effectStatus.shaken) {
            nextVx += Math.sin(state.clock.elapsedTime * 34 + laneOffset) * 1.1;
            nextVz += Math.cos(state.clock.elapsedTime * 29 + laneOffset) * 1.1;
          }
          if (effectStatus.wobbled) {
            nextVx += Math.sin(state.clock.elapsedTime * 19 + laneOffset) * 1.1;
            nextVz += Math.cos(state.clock.elapsedTime * 16 + laneOffset) * 0.9;
          }
          if (effectStatus.zeroGravity && !grounded) {
            nextVy = Math.max(nextVy + 13.8 * dt, -5.6);
          }

          // Track true horizontal movement to detect snagging on walls/bumpers
          const movedDist = Math.hypot(
            pos.x - lastPosRef.current.x,
            pos.z - lastPosRef.current.z
          );
          if (movedDist < dt * 1.4 && !course.isSurvivalArena && diveTimerRef.current <= 0) {
            stuckTimerRef.current += dt;
          } else {
            stuckTimerRef.current = Math.max(0, stuckTimerRef.current - dt * 2);
          }
          lastPosRef.current.set(pos.x, pos.y, pos.z);

          if (stuckTimerRef.current > 0.55) {
            stuckTimerRef.current = 0;
            unstuckSideTimerRef.current = 0.5;
            unstuckSideSignRef.current *= -1;
            if (grounded && jumpCooldownRef.current <= 0) {
              nextVy = effectStatus.zeroGravity ? 13.6 : 11.8;
              jumpCooldownRef.current = 0.6;
            }
          }

          // Deliberate gap & hurdle jumping (no aimless random hopping)
          if (grounded && jumpCooldownRef.current <= 0 && diveTimerRef.current <= 0) {
            if (aheadGroundMissing || wantHurdleJump) {
              nextVy = effectStatus.zeroGravity ? 13.8 : 12.1;
              if (aheadGroundMissing) {
                nextVx = dirX * Math.max(botSpeed, 9.8);
                nextVz = dirZ * Math.max(botSpeed, 9.8);
              }
              jumpCooldownRef.current = 0.62;
              spawnParticles([pos.x, pos.y - 0.72, pos.z], '#FFFFFF', 4);
            }
          }

          // Mid-air dive across wide gaps when ground isn't yet below landing point
          if (
            !grounded &&
            diveTimerRef.current <= 0 &&
            diveCooldownRef.current <= 0 &&
            sliceTimerRef.current <= 0 &&
            knockbackStunRef.current <= 0 &&
            !course.isSurvivalArena &&
            nextVy < 1.5 &&
            nextVy > -5.5 &&
            distSq > 4.0
          ) {
            const landCheckRay = new rapier.Ray(
              { x: pos.x + dirX * 0.75, y: pos.y + 0.15, z: pos.z + dirZ * 0.75 },
              { x: 0, y: -1, z: 0 }
            );
            const landHit = world.castRay(
              landCheckRay,
              2.8,
              true,
              undefined,
              undefined,
              undefined,
              rb
            );
            if (landHit === null) {
              diveTimerRef.current = 0.42;
              diveCooldownRef.current = 1.05;
              nextVx = dirX * 13.8;
              nextVz = dirZ * 13.8;
              nextVy = Math.max(nextVy, 4.6);
              spawnParticles([pos.x, pos.y, pos.z], '#FACC15', 7);
            }
          }

          const zone = sampleZoneForces(mapId, pos.x, pos.y, pos.z, Date.now() / 1000);
          if (zone.windX !== 0 || zone.windZ !== 0) {
            nextVx += zone.windX * dt * 6.5;
            nextVz += zone.windZ * dt * 6.5;
          }
          if (zone.boosterSpeed !== null) {
            nextVx = THREE.MathUtils.lerp(
              nextVx,
              zone.boostDirX * zone.boosterSpeed,
              Math.min(1, dt * 16)
            );
            nextVz = THREE.MathUtils.lerp(
              nextVz,
              zone.boostDirZ * zone.boosterSpeed,
              Math.min(1, dt * 16)
            );
          }

          rb.setLinvel({ x: nextVx, y: nextVy, z: nextVz }, true);
        }
      }
    } else if (qualified || finishedRef.current) {
      rb.setLinvel({ x: vel.x * 0.85, y: vel.y, z: vel.z * 0.85 }, true);
    }

    const horizSpeed = Math.hypot(nextVx, nextVz);
    if (
      grounded &&
      horizSpeed > 5.8 &&
      sliceTimerRef.current <= 0 &&
      !qualified &&
      !finishedRef.current &&
      state.clock.elapsedTime - lastFootstepDustRef.current > 0.32
    ) {
      lastFootstepDustRef.current = state.clock.elapsedTime;
      spawnParticles([pos.x, pos.y - 0.72, pos.z], '#E2E8F0', 1, {
        spreadMin: 0.5,
        spreadMax: 1.4,
        upMin: 0.4,
        upMax: 1.1,
        sizeMin: 0.045,
        sizeMax: 0.075,
        lifeMin: 0.2,
        lifeMax: 0.34,
        gravity: 6,
        yJitter: 0.05,
      });
    }

    let nextAnim: CharacterAnimState = 'idle';
    if (qualified || finishedRef.current) {
      nextAnim = 'celebrate';
    } else if (sliceTimerRef.current > 0 || diveTimerRef.current > 0) {
      nextAnim = 'dive';
    } else if (!grounded) {
      nextAnim = nextVy < -5 ? 'fall' : 'jump';
    } else if (horizSpeed > 0.9) {
      nextAnim = 'run';
    }

    if (visualRef.current) {
      visualRef.current.rotation.y = yawRef.current;
    }

    if (nextAnim !== animRef.current) {
      animRef.current = nextAnim;
      setAnimState(nextAnim);
    }
  });

  if (eliminated) return null;

  return (
    <RigidBody
      ref={rbRef}
      type="dynamic"
      position={spawnPos}
      colliders={false}
      enabledRotations={[false, false, false]}
      ccd
      mass={1.1}
      linearDamping={0.35}
      userData={{ isBot: true, botId: id, participantId: id }}
    >
      <CapsuleCollider
        args={[0.38, characterDef.bodyType === 'heavy' ? 0.5 : 0.42]}
        friction={0.18}
        restitution={0.1}
      />
      <group ref={visualRef}>
        <CharacterModel
          characterId={characterId}
          skinId={skinId}
          hatId={hatId}
          costumeId={costumeId}
          faceId={faceId}
          celebrationId={celebrationId}
          animState={animState}
          team={team}
          name={name}
          showName={showName}
          qualified={qualified}
          eliminated={eliminated}
          trappedInBalloon={statusFlags.trappedInBalloon}
          blinded={statusFlags.blinded}
          shaken={statusFlags.shaken}
          vanished={statusFlags.vanished}
          shieldType={statusFlags.shieldType}
          howlHighlighted={statusFlags.howlHighlighted}
          zeroGravity={statusFlags.zeroGravity}
          turboBoosting={statusFlags.turboBoosting}
          snowSlipped={statusFlags.snowSlipped}
          wobbled={statusFlags.wobbled}
        />
      </group>
    </RigidBody>
  );
};
