import * as THREE from 'three';
import type { AircraftEntity, CarrierSubsystem, Team } from '../core/types.ts';

export interface BulletProjectile {
  active: boolean;
  ownerId: string;
  team: Team;
  position: THREE.Vector3;
  prevPosition: THREE.Vector3;
  velocity: THREE.Vector3;
  age: number;
  maxAge: number;
  damage: number;
  isDriftShot: boolean;
}

export interface BulletHitEvent {
  ownerId: string;
  targetId: string;
  isSubsystem: boolean;
  damage: number;
  hitPos: THREE.Vector3;
  isDriftShot: boolean;
}

const MAX_BULLETS = 420;
const _seg = new THREE.Vector3();
const _toSphere = new THREE.Vector3();
const _closest = new THREE.Vector3();

export function solveBallisticLead(
  shooterPos: THREE.Vector3,
  shooterVel: THREE.Vector3,
  targetPos: THREE.Vector3,
  targetVel: THREE.Vector3,
  muzzleSpeed: number,
  out: THREE.Vector3
): THREE.Vector3 {
  out.copy(targetPos);
  let t = shooterPos.distanceTo(targetPos) / Math.max(100, muzzleSpeed);
  for (let i = 0; i < 4; i++) {
    out.copy(targetPos)
      .addScaledVector(targetVel, t)
      .addScaledVector(shooterVel, -t * 0.55);
    out.y += 1.6 * t * t; // Compensate 3.2 m/s^2 ballistic drop (0.5 * g_b * t^2)
    const dist = shooterPos.distanceTo(out);
    t = Math.min(2.2, dist / Math.max(100, muzzleSpeed));
  }
  return out;
}

export class BallisticsPool {
  readonly bullets: BulletProjectile[] = [];
  private cursor = 0;

  constructor() {
    for (let i = 0; i < MAX_BULLETS; i++) {
      this.bullets.push({
        active: false,
        ownerId: '',
        team: 'VANGUARD',
        position: new THREE.Vector3(),
        prevPosition: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        age: 0,
        maxAge: 2.0,
        damage: 12,
        isDriftShot: false,
      });
    }
  }

  spawn(
    ownerId: string,
    team: Team,
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    inheritedVel: THREE.Vector3,
    muzzleSpeed: number,
    damage: number,
    isDriftShot: boolean
  ): void {
    for (let attempt = 0; attempt < MAX_BULLETS; attempt++) {
      const idx = (this.cursor + attempt) % MAX_BULLETS;
      const b = this.bullets[idx];
      if (!b.active) {
        this.cursor = (idx + 1) % MAX_BULLETS;
        b.active = true;
        b.ownerId = ownerId;
        b.team = team;
        b.position.copy(origin);
        b.prevPosition.copy(origin);
        b.velocity.copy(direction).multiplyScalar(muzzleSpeed).addScaledVector(inheritedVel, 0.55);
        b.age = 0;
        b.maxAge = 1.9;
        b.damage = damage;
        b.isDriftShot = isDriftShot;
        return;
      }
    }
    // Overwrite oldest if saturated
    const b = this.bullets[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_BULLETS;
    b.active = true;
    b.ownerId = ownerId;
    b.team = team;
    b.position.copy(origin);
    b.prevPosition.copy(origin);
    b.velocity.copy(direction).multiplyScalar(muzzleSpeed).addScaledVector(inheritedVel, 0.55);
    b.age = 0;
    b.maxAge = 1.9;
    b.damage = damage;
    b.isDriftShot = isDriftShot;
  }

  step(
    dt: number,
    aircraft: readonly AircraftEntity[],
    subsystems: readonly CarrierSubsystem[],
    outHits: BulletHitEvent[]
  ): void {
    outHits.length = 0;

    for (let i = 0; i < MAX_BULLETS; i++) {
      const b = this.bullets[i];
      if (!b.active) continue;

      b.age += dt;
      if (b.age >= b.maxAge || b.position.y <= 0) {
        b.active = false;
        continue;
      }

      b.prevPosition.copy(b.position);
      b.position.addScaledVector(b.velocity, dt);
      b.velocity.y -= 3.2 * dt; // slight ballistic drop

      // Swept segment-sphere hit test against enemy aircraft
      let hit = false;
      for (let a = 0; a < aircraft.length; a++) {
        const target = aircraft[a];
        if (!target.alive || target.team === b.team || target.id === b.ownerId) continue;
        if (segmentHitsSphere(b.prevPosition, b.position, target.flight.position, 11.5)) {
          b.active = false;
          hit = true;
          outHits.push({
            ownerId: b.ownerId,
            targetId: target.id,
            isSubsystem: false,
            damage: b.damage,
            hitPos: b.position.clone(),
            isDriftShot: b.isDriftShot,
          });
          break;
        }
      }
      if (hit) continue;

      // Check Carrier subsystems (only VANGUARD projectiles harm OBSIDIAN carrier)
      if (b.team === 'VANGUARD') {
        for (let s = 0; s < subsystems.length; s++) {
          const sub = subsystems[s];
          if (!sub.alive) continue;
          if (segmentHitsSphere(b.prevPosition, b.position, sub.worldPos, sub.radius + 4)) {
            b.active = false;
            outHits.push({
              ownerId: b.ownerId,
              targetId: sub.id,
              isSubsystem: true,
              damage: sub.invulnerable ? 0 : b.damage,
              hitPos: b.position.clone(),
              isDriftShot: b.isDriftShot,
            });
            break;
          }
        }
      }
    }
  }

  clear(): void {
    for (let i = 0; i < MAX_BULLETS; i++) {
      this.bullets[i].active = false;
    }
  }
}

function segmentHitsSphere(
  a: THREE.Vector3,
  b: THREE.Vector3,
  center: THREE.Vector3,
  radius: number
): boolean {
  _seg.subVectors(b, a);
  const segLenSq = _seg.lengthSq();
  if (segLenSq < 1e-6) {
    return a.distanceToSquared(center) <= radius * radius;
  }
  _toSphere.subVectors(center, a);
  const t = THREE.MathUtils.clamp(_toSphere.dot(_seg) / segLenSq, 0, 1);
  _closest.copy(a).addScaledVector(_seg, t);
  return _closest.distanceToSquared(center) <= radius * radius;
}
