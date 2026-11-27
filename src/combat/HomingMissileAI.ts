import * as THREE from 'three';
import type {
  AircraftEntity,
  CarrierSubsystem,
  MissileEntity,
  MissileType,
  Team,
} from '../core/types.ts';
import type { FlareDecoy } from './Countermeasures.ts';

export interface MissileHitEvent {
  ownerId: string;
  targetId: string;
  isSubsystem: boolean;
  damage: number;
  hitPos: THREE.Vector3;
  isDriftShot: boolean;
}

const MAX_MISSILES = 96;
const _r = new THREE.Vector3();
const _vRel = new THREE.Vector3();
const _los = new THREE.Vector3();
const _omega = new THREE.Vector3();
const _aCmd = new THREE.Vector3();
const _velDir = new THREE.Vector3();
const _desiredDir = new THREE.Vector3();
const _prevPos = new THREE.Vector3();
const _fwdRef = new THREE.Vector3(0, 0, -1);

export class HomingMissilePool {
  readonly missiles: MissileEntity[] = [];
  private readonly missileDriftFlag = new Map<string, boolean>();
  private readonly missileCruiseSpeed = new Map<string, number>();
  private readonly spoofVectors = new Map<string, THREE.Vector3>();
  private cursor = 0;

  constructor() {
    for (let i = 0; i < MAX_MISSILES; i++) {
      const id = `MSL_${i}`;
      this.missiles.push({
        id,
        active: false,
        ownerId: '',
        team: 'VANGUARD',
        targetId: null,
        type: 'IR',
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        quaternion: new THREE.Quaternion(),
        speed: 590,
        age: 0,
        maxLifetime: 7.5,
        turnRateRad: 4.4,
        damage: 58,
        spoofedTargetPos: null,
      });
      this.spoofVectors.set(id, new THREE.Vector3());
    }
  }

  launch(
    ownerId: string,
    team: Team,
    targetId: string | null,
    type: MissileType,
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    initialSpeed: number,
    launchedDuringDrift: boolean,
    customSpeed?: number,
    customLifetime?: number
  ): MissileEntity {
    let m = this.missiles[this.cursor];
    for (let i = 0; i < MAX_MISSILES; i++) {
      const idx = (this.cursor + i) % MAX_MISSILES;
      if (!this.missiles[idx].active) {
        m = this.missiles[idx];
        this.cursor = (idx + 1) % MAX_MISSILES;
        break;
      }
    }
    if (m.active) {
      this.cursor = (this.cursor + 1) % MAX_MISSILES;
    }

    const dir = direction.clone().normalize();
    const isRadar = type === 'RADAR';
    const cruiseSpd = customSpeed ?? (isRadar ? 740 : 605);
    m.active = true;
    m.ownerId = ownerId;
    m.team = team;
    m.targetId = targetId;
    m.type = type;
    m.position.copy(origin);
    m.speed = Math.max(initialSpeed + 120, cruiseSpd - 10);
    m.velocity.copy(dir).multiplyScalar(m.speed);
    m.quaternion.setFromUnitVectors(_fwdRef, dir);
    m.age = 0;
    m.maxLifetime = customLifetime ?? (isRadar ? 11.5 : 7.2);
    m.turnRateRad = isRadar ? 3.2 : 4.55;
    m.damage = isRadar ? 72 : 58;
    m.spoofedTargetPos = null;
    this.missileDriftFlag.set(m.id, launchedDuringDrift);
    this.missileCruiseSpeed.set(m.id, cruiseSpd);
    return m;
  }

  step(
    dt: number,
    aircraft: readonly AircraftEntity[],
    subsystems: readonly CarrierSubsystem[],
    flares: readonly FlareDecoy[],
    outHits: MissileHitEvent[]
  ): void {
    outHits.length = 0;
    for (let a = 0; a < aircraft.length; a++) {
      aircraft[a].incomingMissileWarning = false;
    }

    for (let i = 0; i < MAX_MISSILES; i++) {
      const m = this.missiles[i];
      if (!m.active) continue;

      m.age += dt;
      if (m.age >= m.maxLifetime || m.position.y <= 1) {
        m.active = false;
        continue;
      }

      _prevPos.copy(m.position);

      // Accelerate cleanly after rail launch
      const cruiseTarget = this.missileCruiseSpeed.get(m.id) ?? (m.type === 'RADAR' ? 740 : 605);
      m.speed += (cruiseTarget - m.speed) * Math.min(1, dt * 3.5);

      // Locate target & check cloud stealth + flare decoy spoofing
      let targetPos: THREE.Vector3 | null = null;
      let targetVel: THREE.Vector3 | null = null;
      let targetInCloud = false;
      let targetEntity: AircraftEntity | null = null;

      if (m.targetId) {
        for (let a = 0; a < aircraft.length; a++) {
          if (aircraft[a].id === m.targetId && aircraft[a].alive) {
            targetEntity = aircraft[a];
            targetPos = aircraft[a].flight.position;
            targetVel = aircraft[a].flight.velocity;
            targetInCloud = aircraft[a].flight.inCloudStealth;
            break;
          }
        }
        if (!targetPos) {
          for (let s = 0; s < subsystems.length; s++) {
            if (subsystems[s].id === m.targetId && subsystems[s].alive) {
              targetPos = subsystems[s].worldPos;
              break;
            }
          }
        }
      }

      // Check incoming RWR warning for targeted aircraft within 2,600m
      if (targetEntity && targetPos && m.position.distanceToSquared(targetPos) < 2600 * 2600) {
        targetEntity.incomingMissileWarning = true;
      }

      // Check flare spoofing if missile not yet spoofed
      if (targetPos && !m.spoofedTargetPos && m.age > 0.2) {
        const seekerCos = m.type === 'IR' ? 0.35 : 0.65;
        const flareRadiusSq = m.type === 'IR' ? 460 * 460 : 280 * 280;
        _velDir.copy(m.velocity).normalize();

        for (let f = 0; f < flares.length; f++) {
          const fl = flares[f];
          if (!fl.active || fl.team === m.team) continue;
          const dSq = m.position.distanceToSquared(fl.position);
          if (dSq < flareRadiusSq) {
            _los.subVectors(fl.position, m.position).normalize();
            if (_velDir.dot(_los) > seekerCos) {
              const sv = this.spoofVectors.get(m.id)!;
              sv.copy(fl.position);
              m.spoofedTargetPos = sv;
              break;
            }
          }
        }
      }

      const guidePos = m.spoofedTargetPos ?? targetPos;
      if (guidePos) {
        const dist = m.position.distanceTo(guidePos);
        const cloudBreaksLock =
          !m.spoofedTargetPos &&
          targetInCloud &&
          (m.type === 'RADAR' || dist > 420);

        if (!cloudBreaksLock) {
          // 3D True Proportional Navigation (PN)
          _r.subVectors(guidePos, m.position);
          const rSq = Math.max(1.0, _r.lengthSq());
          _los.copy(_r).divideScalar(Math.sqrt(rSq));
          _vRel.copy(targetVel ?? _fwdRef).sub(m.velocity);
          if (!targetVel) _vRel.copy(m.velocity).negate();

          _omega.crossVectors(_r, _vRel).divideScalar(rSq);
          const closingSpeed = Math.max(180, -_vRel.dot(_los));
          const navGain = 4.2;
          _aCmd.crossVectors(_omega, _los).multiplyScalar(navGain * closingSpeed);

          // Blend PN lateral acceleration + pure pursuit lead bias
          _velDir.copy(m.velocity).normalize();
          _desiredDir
            .copy(_velDir)
            .multiplyScalar(m.speed)
            .addScaledVector(_aCmd, dt)
            .lerp(_los, Math.min(0.25, dt * 1.4))
            .normalize();

          const maxTurn = m.turnRateRad * dt;
          const curAngle = Math.acos(THREE.MathUtils.clamp(_velDir.dot(_desiredDir), -1, 1));
          if (curAngle > maxTurn && curAngle > 1e-4) {
            _velDir.lerp(_desiredDir, maxTurn / curAngle).normalize();
          } else {
            _velDir.copy(_desiredDir);
          }
          m.velocity.copy(_velDir).multiplyScalar(m.speed);
          m.quaternion.setFromUnitVectors(_fwdRef, _velDir);
        }
      }

      m.position.addScaledVector(m.velocity, dt);

      // Proximity / swept hit test against enemy aircraft & carrier subsystems
      let hit = false;
      const isDriftShot = this.missileDriftFlag.get(m.id) ?? false;

      for (let a = 0; a < aircraft.length; a++) {
        const ac = aircraft[a];
        if (!ac.alive || ac.team === m.team || ac.id === m.ownerId) continue;
        if (segmentDistSq(_prevPos, m.position, ac.flight.position) <= 15 * 15) {
          m.active = false;
          hit = true;
          outHits.push({
            ownerId: m.ownerId,
            targetId: ac.id,
            isSubsystem: false,
            damage: m.damage,
            hitPos: m.position.clone(),
            isDriftShot,
          });
          break;
        }
      }
      if (hit) continue;

      if (m.team === 'VANGUARD') {
        for (let s = 0; s < subsystems.length; s++) {
          const sub = subsystems[s];
          if (!sub.alive) continue;
          const hitR = sub.radius + 9;
          if (segmentDistSq(_prevPos, m.position, sub.worldPos) <= hitR * hitR) {
            m.active = false;
            outHits.push({
              ownerId: m.ownerId,
              targetId: sub.id,
              isSubsystem: true,
              damage: sub.invulnerable ? 0 : m.damage * 1.25,
              hitPos: m.position.clone(),
              isDriftShot,
            });
            break;
          }
        }
      }
    }
  }

  clear(): void {
    for (let i = 0; i < MAX_MISSILES; i++) {
      this.missiles[i].active = false;
    }
  }
}

function segmentDistSq(a: THREE.Vector3, b: THREE.Vector3, p: THREE.Vector3): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq < 1e-6) return a.distanceToSquared(p);
  const t = THREE.MathUtils.clamp(
    ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / lenSq,
    0,
    1
  );
  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  const cz = a.z + abz * t;
  const dx = p.x - cx;
  const dy = p.y - cy;
  const dz = p.z - cz;
  return dx * dx + dy * dy + dz * dz;
}
