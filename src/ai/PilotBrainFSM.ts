import * as THREE from 'three';
import { solveBallisticLead } from '../combat/Ballistics.ts';
import type {
  AircraftEntity,
  AIState,
  CarrierSubsystem,
  ControlInputs,
  JetSpec,
} from '../core/types.ts';
import { CLOUD_BANKS } from '../world/CloudField.ts';
import { computeAvoidanceSteering } from './BoidsAvoidance.ts';
import { steerTowardDirection } from './DogfightManeuvers.ts';

const _dir = new THREE.Vector3();
const _leadPos = new THREE.Vector3();
const _fwd = new THREE.Vector3();

export class PilotBrainController {
  private readonly missileCooldowns = new Map<string, number>();
  private readonly flareCooldowns = new Map<string, number>();

  reset(): void {
    this.missileCooldowns.clear();
    this.flareCooldowns.clear();
  }

  computeInputs(
    entity: AircraftEntity,
    spec: JetSpec,
    dt: number,
    allAircraft: readonly AircraftEntity[],
    subsystems: readonly CarrierSubsystem[],
    carrierPos: THREE.Vector3 | null,
    playerEntity: AircraftEntity | null,
    simTime: number
  ): ControlInputs {
    const prevMslCd = Math.max(0, (this.missileCooldowns.get(entity.id) ?? 2.0) - dt);
    this.missileCooldowns.set(entity.id, prevMslCd);
    const prevFlareCd = Math.max(0, (this.flareCooldowns.get(entity.id) ?? 0) - dt);
    this.flareCooldowns.set(entity.id, prevFlareCd);

    const pos = entity.flight.position;
    const avoidance = computeAvoidanceSteering(entity, allAircraft, carrierPos);

    let nextState: AIState = 'PATROL';
    let targetPos: THREE.Vector3 | null = null;
    let targetVel: THREE.Vector3 | null = null;
    let desiredSpeed = spec.cruiseSpeed * 0.88;
    let evading = false;
    let deployFlare = false;
    let fireCannon = false;
    let fireMissile = false;
    let cycleMissile = false;

    // 1. Highest Priority: Terrain / Ocean / Spire / Arena Boundary Avoidance
    if (avoidance.urgent) {
      nextState = 'TERRAIN_AVOID';
      _dir.copy(avoidance.steerDir);
      desiredSpeed = spec.cruiseSpeed * 0.85;
    } else if (entity.incomingMissileWarning) {
      // 2. Evade Incoming Missile + Pop Flares (only barrel-roll when safely high!)
      nextState = 'EVADE_MISSILE';
      evading = pos.y > 460;
      desiredSpeed = spec.afterburnerSpeed * 0.95;
      _fwd.set(0, 0, -1).applyQuaternion(entity.flight.quaternion);
      _dir.set(-_fwd.z, 0.35, _fwd.x).normalize();
      if (entity.weapons.locked && prevMslCd <= 0) {
        fireMissile = true;
        this.missileCooldowns.set(entity.id, 4.4 + (entity.id.charCodeAt(entity.id.length - 1) % 3) * 0.8);
      }
      if (prevFlareCd <= 0 && entity.weapons.flares > 0) {
        deployFlare = true;
        this.flareCooldowns.set(entity.id, 3.2);
      }
    } else if (entity.hp < entity.maxHp * 0.4 && !entity.flight.inCloudStealth) {
      // 3. Cloud Stealth Break when damaged
      const cloud = findNearestCloud(pos);
      if (cloud && pos.distanceTo(cloud) < 1800) {
        nextState = 'CLOUD_BREAK';
        _dir.subVectors(cloud, pos).normalize();
        desiredSpeed = spec.afterburnerSpeed * 0.9;
      }
    }

    // 4. Target Selection (Squad Orders + Dogfighting + Carrier Strike)
    if (nextState === 'PATROL') {
      const selection = selectAITarget(entity, allAircraft, subsystems, playerEntity);
      if (selection.subsystem && entity.team === 'VANGUARD') {
        nextState = 'STRIKE_CARRIER';
        targetPos = selection.subsystem.worldPos;
        targetVel = null;
        entity.aiTargetId = selection.subsystem.id;
        entity.weapons.targetId = selection.subsystem.id;
      } else if (selection.aircraft) {
        const dist = pos.distanceTo(selection.aircraft.flight.position);
        nextState = dist < 1400 ? 'DOGFIGHT_PURSUIT' : 'ENGAGE';
        targetPos = selection.aircraft.flight.position;
        targetVel = selection.aircraft.flight.velocity;
        entity.aiTargetId = selection.aircraft.id;
        entity.weapons.targetId = selection.aircraft.id;
      }

      if (targetPos) {
        if (targetVel) {
          solveBallisticLead(pos, entity.flight.velocity, targetPos, targetVel, spec.cannonSpeed, _leadPos);
        } else {
          _leadPos.copy(targetPos);
        }

        const dist = pos.distanceTo(targetPos);
        // If striking carrier and very close (< 240m), pull up into climb-out loop to avoid ramming
        if (nextState === 'STRIKE_CARRIER' && dist < 240) {
          _dir.subVectors(pos, targetPos).setY(0.65).normalize();
          desiredSpeed = spec.afterburnerSpeed * 0.92;
        } else {
          _dir.subVectors(_leadPos, pos).normalize();
          desiredSpeed = dist > 1600 ? spec.afterburnerSpeed * 0.92 : spec.cruiseSpeed * 0.94;
        }

        // Blend subtle avoidance even when not urgent
        if (avoidance.urgency > 0.05) {
          _dir.lerp(avoidance.steerDir, avoidance.urgency).normalize();
        }

        // Tactical missile rack switching (RADAR BVR for long strike / empty IR; IR for close dogfight)
        const wp = entity.weapons;
        if (wp.selectedMissile === 'IR' && (wp.irAmmo === 0 || (nextState === 'STRIKE_CARRIER' && dist > 2050)) && wp.radarAmmo > 0) {
          cycleMissile = true;
        } else if (wp.selectedMissile === 'RADAR' && wp.radarAmmo === 0 && wp.irAmmo > 0) {
          cycleMissile = true;
        }

        // Weapon firing decision
        _fwd.set(0, 0, -1).applyQuaternion(entity.flight.quaternion).normalize();
        const aimCos = _fwd.dot(_dir);
        const cannonThreshold = nextState === 'STRIKE_CARRIER' ? 0.945 : 0.985;
        const maxCannonDist = nextState === 'STRIKE_CARRIER' ? 1350 : 1150;
        if (dist < maxCannonDist && aimCos > cannonThreshold && !entity.weapons.cannonOverheated) {
          fireCannon = true;
        }
        if (entity.weapons.locked && prevMslCd <= 0 && dist > 320) {
          fireMissile = true;
          this.missileCooldowns.set(entity.id, 4.4 + (entity.id.charCodeAt(entity.id.length - 1) % 3) * 0.8);
        }
      } else {
        // Orbit Patrol around archipelago
        const orbitIdx = entity.id.charCodeAt(entity.id.length - 1) || 1;
        const ang = simTime * 0.12 + orbitIdx * 1.1;
        const patrolPt = new THREE.Vector3(Math.cos(ang) * 2100, 780 + (orbitIdx % 3) * 140, Math.sin(ang) * 2100);
        _dir.subVectors(patrolPt, pos).normalize();
      }
    }

    entity.aiState = nextState;
    const allowDrift =
      nextState !== 'TERRAIN_AVOID' &&
      (entity.jetId === 'VX22' || nextState === 'DOGFIGHT_PURSUIT');
    const inputs = steerTowardDirection(entity, _dir, desiredSpeed, allowDrift, evading);
    inputs.fireCannon = fireCannon;
    inputs.fireMissileJustPressed = fireMissile;
    inputs.deployFlareJustPressed = deployFlare;
    inputs.cycleMissileJustPressed = cycleMissile;
    return inputs;
  }
}

function findNearestCloud(pos: THREE.Vector3): THREE.Vector3 | null {
  let bestDist = Infinity;
  let best: THREE.Vector3 | null = null;
  for (let i = 0; i < CLOUD_BANKS.length; i++) {
    const b = CLOUD_BANKS[i];
    const d = Math.hypot(b.x - pos.x, b.y - pos.y, b.z - pos.z);
    if (d < bestDist) {
      bestDist = d;
      best = new THREE.Vector3(b.x, b.y, b.z);
    }
  }
  return best;
}

function selectAITarget(
  entity: AircraftEntity,
  allAircraft: readonly AircraftEntity[],
  subsystems: readonly CarrierSubsystem[],
  playerEntity: AircraftEntity | null
): { aircraft: AircraftEntity | null; subsystem: CarrierSubsystem | null } {
  const pos = entity.flight.position;

  // Vanguard wingmen respect Squad Orders
  if (entity.team === 'VANGUARD' && !entity.isPlayer) {
    if (entity.squadOrder === 'ATTACK_TARGET' && playerEntity?.weapons.targetId) {
      const tgtAc = allAircraft.find(
        (a) => a.id === playerEntity.weapons.targetId && a.alive && a.team === 'OBSIDIAN'
      );
      if (tgtAc) return { aircraft: tgtAc, subsystem: null };
      const tgtSub = subsystems.find(
        (s) => s.id === playerEntity.weapons.targetId && s.alive && !s.invulnerable
      );
      if (tgtSub) return { aircraft: null, subsystem: tgtSub };
    }

    if (entity.squadOrder === 'ENGAGE_CARRIER' && entity.id !== 'VAN_1') {
      const aliveSub = pickCarrierSubsystem(subsystems, pos);
      if (aliveSub) return { aircraft: null, subsystem: aliveSub };
    }

    if (entity.squadOrder === 'COVER_ME' && playerEntity?.alive) {
      let nearestThreat: AircraftEntity | null = null;
      let nearestThreatDist = 2400;
      for (let i = 0; i < allAircraft.length; i++) {
        const ac = allAircraft[i];
        if (!ac.alive || ac.team === entity.team) continue;
        const d = ac.flight.position.distanceTo(playerEntity.flight.position);
        if (d < nearestThreatDist) {
          nearestThreatDist = d;
          nearestThreat = ac;
        }
      }
      if (nearestThreat) return { aircraft: nearestThreat, subsystem: null };
    }
  }

  // Default: nearest visible enemy fighter (ignoring stealthed enemies > 550m away unless close)
  let bestAc: AircraftEntity | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < allAircraft.length; i++) {
    const other = allAircraft[i];
    if (!other.alive || other.team === entity.team) continue;
    const d = pos.distanceTo(other.flight.position);
    const stealthPenalty = other.flight.inCloudStealth && d > 550 ? 2200 : 0;
    if (d + stealthPenalty < bestDist) {
      bestDist = d + stealthPenalty;
      bestAc = other;
    }
  }

  if (bestAc) return { aircraft: bestAc, subsystem: null };
  if (entity.team === 'VANGUARD') {
    return { aircraft: null, subsystem: pickCarrierSubsystem(subsystems, pos) };
  }
  return { aircraft: null, subsystem: null };
}

function pickCarrierSubsystem(
  subsystems: readonly CarrierSubsystem[],
  pos: THREE.Vector3
): CarrierSubsystem | null {
  const priorityScore = (s: CarrierSubsystem): number => {
    if (s.type === 'MAIN_CORE') return 0;
    if (s.type === 'SHIELD_GEN') return 400;
    if (s.type === 'TURRET_SAM' || s.type === 'TURRET_FLAK') return 750;
    return 1000;
  };
  let best: CarrierSubsystem | null = null;
  let bestScore = Infinity;
  for (let i = 0; i < subsystems.length; i++) {
    const s = subsystems[i];
    if (!s.alive || s.invulnerable) continue;
    const score = pos.distanceTo(s.worldPos) + priorityScore(s);
    if (score < bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}
