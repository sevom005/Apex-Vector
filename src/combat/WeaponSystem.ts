import * as THREE from 'three';
import type { EventBus } from '../core/EventBus.ts';
import { JET_SPECS } from '../core/JetSpecs.ts';
import type {
  AircraftEntity,
  CarrierSubsystem,
  ControlInputs,
  JetSpec,
  WeaponState,
} from '../core/types.ts';
import type { BallisticsPool } from './Ballistics.ts';
import type { CountermeasuresPool } from './Countermeasures.ts';
import type { HomingMissilePool } from './HomingMissileAI.ts';

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _muzzlePos = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _bulletDir = new THREE.Vector3();

export function createWeaponState(spec: JetSpec): WeaponState {
  return {
    cannonHeat: 0,
    cannonOverheated: false,
    cannonCooldown: 0,
    selectedMissile: 'IR',
    irAmmo: spec.missileCountIR,
    radarAmmo: spec.missileCountRadar,
    irReloadTimer: 0,
    radarReloadTimer: 0,
    flares: spec.flareCount,
    flareCooldown: 0,
    flareReloadTimer: 0,
    targetId: null,
    lockProgress: 0,
    locked: false,
    lockBrokenByCloud: false,
  };
}

interface TargetCandidate {
  id: string;
  pos: THREE.Vector3;
  inCloud: boolean;
  stealthFactor: number;
  score: number;
}

export function stepAircraftWeapons(
  entity: AircraftEntity,
  spec: JetSpec,
  inputs: ControlInputs,
  dt: number,
  allAircraft: readonly AircraftEntity[],
  subsystems: readonly CarrierSubsystem[],
  radarArrayAlive: boolean,
  ballistics: BallisticsPool,
  missiles: HomingMissilePool,
  flares: CountermeasuresPool,
  bus: EventBus,
  onPlayerShot?: () => void
): void {
  if (!entity.alive) return;
  const w = entity.weapons;
  const fl = entity.flight;
  _fwd.set(0, 0, -1).applyQuaternion(fl.quaternion).normalize();

  // 1. Cycle missile mode
  if (inputs.cycleMissileJustPressed) {
    w.selectedMissile = w.selectedMissile === 'IR' ? 'RADAR' : 'IR';
    w.lockProgress = 0;
    w.locked = false;
  }

  // 2. Auto-reload ammo racks & flares
  if (w.irAmmo < spec.missileCountIR) {
    w.irReloadTimer += dt;
    if (w.irReloadTimer >= 7.5) {
      w.irAmmo++;
      w.irReloadTimer = 0;
    }
  }
  if (w.radarAmmo < spec.missileCountRadar) {
    w.radarReloadTimer += dt;
    if (w.radarReloadTimer >= 11.0) {
      w.radarAmmo++;
      w.radarReloadTimer = 0;
    }
  }
  if (w.flares < spec.flareCount) {
    w.flareReloadTimer += dt;
    if (w.flareReloadTimer >= spec.flareReloadTime) {
      w.flares++;
      w.flareReloadTimer = 0;
    }
  }
  w.flareCooldown = Math.max(0, w.flareCooldown - dt);

  // 3. Target acquisition & lock-on tracking
  const maxLockRange = w.selectedMissile === 'RADAR'
    ? (entity.team === 'OBSIDIAN' && !radarArrayAlive ? Math.min(2800, spec.radarLockRange) : spec.radarLockRange)
    : 2250;

  const candidates: TargetCandidate[] = [];
  for (let i = 0; i < allAircraft.length; i++) {
    const other = allAircraft[i];
    if (!other.alive || other.team === entity.team) continue;
    const dist = fl.position.distanceTo(other.flight.position);
    if (dist > 6400) continue;
    _toTarget.subVectors(other.flight.position, fl.position).divideScalar(Math.max(1, dist));
    const align = _fwd.dot(_toTarget);
    const score = align * 1400 - dist * 0.22;
    candidates.push({
      id: other.id,
      pos: other.flight.position,
      inCloud: other.flight.inCloudStealth,
      stealthFactor: JET_SPECS[other.jetId].stealthFactor,
      score,
    });
  }

  if (entity.team === 'VANGUARD') {
    for (let s = 0; s < subsystems.length; s++) {
      const sub = subsystems[s];
      if (!sub.alive || sub.invulnerable) continue;
      const dist = fl.position.distanceTo(sub.worldPos);
      if (dist > 6200) continue;
      _toTarget.subVectors(sub.worldPos, fl.position).divideScalar(Math.max(1, dist));
      const align = _fwd.dot(_toTarget);
      candidates.push({
        id: sub.id,
        pos: sub.worldPos,
        inCloud: false,
        stealthFactor: 1.0,
        score: align * 1100 - dist * 0.2,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  if (inputs.cycleTargetJustPressed && candidates.length > 0) {
    const curIdx = candidates.findIndex((c) => c.id === w.targetId);
    const nextIdx = (curIdx + 1) % candidates.length;
    w.targetId = candidates[nextIdx].id;
    w.lockProgress = 0;
    w.locked = false;
  } else if (!w.targetId || !candidates.some((c) => c.id === w.targetId)) {
    w.targetId = candidates.length > 0 ? candidates[0].id : null;
    w.lockProgress = 0;
    w.locked = false;
  }

  const activeTarget = candidates.find((c) => c.id === w.targetId) ?? null;
  if (activeTarget) {
    const dist = fl.position.distanceTo(activeTarget.pos);
    _toTarget.subVectors(activeTarget.pos, fl.position).divideScalar(Math.max(1, dist));
    const coneCos = w.selectedMissile === 'RADAR' ? 0.78 : 0.84;
    const inCone = _fwd.dot(_toTarget) >= coneCos && dist <= maxLockRange;

    if (activeTarget.inCloud && (w.selectedMissile === 'RADAR' || dist > 420)) {
      w.lockBrokenByCloud = true;
      w.lockProgress = Math.max(0, w.lockProgress - dt * 2.2);
      w.locked = false;
    } else if (inCone) {
      w.lockBrokenByCloud = false;
      const stealthMult = w.selectedMissile === 'RADAR' ? 1 / Math.max(0.5, activeTarget.stealthFactor) : 1.0;
      const lockTime = (w.selectedMissile === 'RADAR' ? spec.radarLockTime : 0.9) * stealthMult;
      const wasLocked = w.locked;
      w.lockProgress = Math.min(1, w.lockProgress + dt / lockTime);
      w.locked = w.lockProgress >= 1;
      if (w.locked && !wasLocked) {
        bus.emit('missile:locked', { entityId: entity.id, targetId: activeTarget.id });
      }
    } else {
      w.lockBrokenByCloud = false;
      w.lockProgress = Math.max(0, w.lockProgress - dt * 1.4);
      w.locked = false;
    }
  } else {
    w.lockBrokenByCloud = false;
    w.lockProgress = 0;
    w.locked = false;
  }

  // 4. Rotary Vulcan Cannon
  w.cannonCooldown = Math.max(0, w.cannonCooldown - dt);
  if (w.cannonOverheated) {
    w.cannonHeat = Math.max(0, w.cannonHeat - dt * 0.28);
    if (w.cannonHeat <= 0.2) w.cannonOverheated = false;
  } else if (inputs.fireCannon && w.cannonCooldown <= 0) {
    const interval = 60 / spec.cannonRpm;
    w.cannonCooldown = interval;
    w.cannonHeat = Math.min(1, w.cannonHeat + 0.018);
    if (w.cannonHeat >= 1) w.cannonOverheated = true;

    _muzzlePos.copy(fl.position).addScaledVector(_fwd, 7.6);
    const spread = 0.008;
    const seed = fl.position.x * 0.13 + fl.position.z * 0.17 + w.cannonHeat * 97.3 + entity.id.charCodeAt(entity.id.length - 1);
    const sx = (Math.abs(Math.sin(seed * 12.9898) * 43758.5453) % 1) - 0.5;
    const sy = (Math.abs(Math.sin(seed * 78.233) * 24634.6345) % 1) - 0.5;
    const sz = (Math.abs(Math.sin(seed * 37.719) * 19283.4712) % 1) - 0.5;
    _bulletDir.copy(_fwd);
    _bulletDir.x += sx * spread;
    _bulletDir.y += sy * spread;
    _bulletDir.z += sz * spread;
    _bulletDir.normalize();

    ballistics.spawn(
      entity.id,
      entity.team,
      _muzzlePos,
      _bulletDir,
      fl.velocity,
      spec.cannonSpeed,
      spec.cannonDamage,
      fl.driftActive || fl.driftAngleDeg > 22
    );
    if (entity.isPlayer && onPlayerShot) onPlayerShot();
    bus.emit('cannon:fired', { ownerId: entity.id, isPlayer: entity.isPlayer });
  } else {
    w.cannonHeat = Math.max(0, w.cannonHeat - dt * 0.32);
  }

  // 5. Launch Lock-On Missile (supports A-40 Bastion Dual Salvo)
  if (inputs.fireMissileJustPressed) {
    const availAmmo = w.selectedMissile === 'IR' ? w.irAmmo : w.radarAmmo;
    if (availAmmo > 0) {
      const salvo = Math.min(spec.missileSalvo, availAmmo);
      if (w.selectedMissile === 'IR') w.irAmmo -= salvo;
      else w.radarAmmo -= salvo;

      _right.set(1, 0, 0).applyQuaternion(fl.quaternion).normalize();
      const customSpd = w.selectedMissile === 'RADAR' ? spec.radarMissileSpeed : undefined;
      const customLife = w.selectedMissile === 'RADAR' ? spec.radarMissileLifetime : undefined;

      for (let sIdx = 0; sIdx < salvo; sIdx++) {
        const wingSign = salvo > 1 ? (sIdx === 0 ? -1 : 1) : 0;
        _muzzlePos
          .copy(fl.position)
          .addScaledVector(_fwd, 3.5)
          .addScaledVector(_right, wingSign * 3.2);
        _muzzlePos.y -= 1.2;

        missiles.launch(
          entity.id,
          entity.team,
          w.locked ? w.targetId : null,
          w.selectedMissile,
          _muzzlePos,
          _fwd,
          fl.speed,
          fl.driftActive || fl.driftAngleDeg > 22,
          customSpd,
          customLife
        );
      }
      bus.emit('missile:fired', {
        ownerId: entity.id,
        team: entity.team,
        isPlayer: entity.isPlayer,
        type: w.selectedMissile,
      });
    }
  }

  // 6. Deploy Flares/Chaff
  if (inputs.deployFlareJustPressed && w.flares > 0 && w.flareCooldown <= 0) {
    w.flares--;
    w.flareCooldown = spec.flareCooldown;
    flares.deploySalvo(entity.id, entity.team, fl.position, fl.velocity, fl.quaternion);
    bus.emit('flare:deployed', { ownerId: entity.id, isPlayer: entity.isPlayer });
  }
}
