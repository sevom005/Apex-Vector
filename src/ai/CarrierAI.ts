import * as THREE from 'three';
import type { BallisticsPool } from '../combat/Ballistics.ts';
import type { HomingMissilePool } from '../combat/HomingMissileAI.ts';
import type { EventBus } from '../core/EventBus.ts';
import type { AircraftEntity, CarrierSubsystem } from '../core/types.ts';
import { createCarrierSubsystems } from '../models/AirborneCarrierFactory.ts';

const _toTarget = new THREE.Vector3();
const _leadDir = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _zeroVel = new THREE.Vector3();
const _yAxis = new THREE.Vector3(0, 1, 0);

export class CarrierAI {
  readonly position = new THREE.Vector3(0, 790, -2050);
  readonly quaternion = new THREE.Quaternion();
  readonly subsystems: CarrierSubsystem[];
  readonly maxShieldHp = 380;
  shieldHp = 380;
  destroyed = false;

  private orbitAngle = -Math.PI / 2;
  private readonly orbitRadius = 2150;
  private readonly bus: EventBus;
  private flakShotIdx = 0;

  constructor(bus: EventBus) {
    this.bus = bus;
    this.subsystems = createCarrierSubsystems();
    this.syncWorldTransforms();
  }

  reset(): void {
    this.destroyed = false;
    this.shieldHp = this.maxShieldHp;
    this.orbitAngle = -Math.PI / 2;
    this.flakShotIdx = 0;
    const fresh = createCarrierSubsystems();
    for (let i = 0; i < this.subsystems.length; i++) {
      Object.assign(this.subsystems[i], fresh[i]);
    }
    this.syncWorldTransforms();
  }

  isRadarAlive(): boolean {
    const r = this.subsystems.find((s) => s.type === 'RADAR_ARRAY');
    return Boolean(r?.alive);
  }

  areShieldsActive(): boolean {
    return this.subsystems.some((s) => s.type === 'SHIELD_GEN' && s.alive);
  }

  private syncWorldTransforms(): void {
    const yaw = -this.orbitAngle;
    this.quaternion.setFromAxisAngle(_yAxis, yaw);
    for (let i = 0; i < this.subsystems.length; i++) {
      const sub = this.subsystems[i];
      sub.worldPos.copy(sub.localOffset).applyQuaternion(this.quaternion).add(this.position);
    }
  }

  applySubsystemDamage(
    subsystemId: string,
    damage: number,
    attackerId: string | null
  ): { destroyed: boolean; ticketValue: number; isCore: boolean } {
    const sub = this.subsystems.find((s) => s.id === subsystemId);
    if (!sub || !sub.alive || sub.invulnerable || damage <= 0) {
      return { destroyed: false, ticketValue: 0, isCore: false };
    }

    let effectiveDmg = damage;
    if (sub.type !== 'SHIELD_GEN' && this.shieldHp > 0 && this.areShieldsActive()) {
      const absorbed = Math.min(this.shieldHp, damage * 0.65);
      this.shieldHp -= absorbed;
      effectiveDmg = damage - absorbed;
    }

    sub.hp = Math.max(0, sub.hp - effectiveDmg);
    if (sub.hp <= 0) {
      sub.alive = false;
      this.bus.emit('carrier:subsystem', {
        subsystemId: sub.id,
        name: sub.name,
        type: sub.type,
        killerId: attackerId,
      });

      const shieldsUp = this.areShieldsActive();
      if (!shieldsUp) {
        this.shieldHp = 0;
      }
      const core = this.subsystems.find((s) => s.type === 'MAIN_CORE');
      if (core) {
        core.invulnerable = shieldsUp;
      }

      if (sub.type === 'MAIN_CORE') {
        this.destroyed = true;
        for (const s of this.subsystems) s.alive = false;
        this.bus.emit('carrier:destroyed', { killerId: attackerId });
        return { destroyed: true, ticketValue: sub.ticketValue, isCore: true };
      }

      return { destroyed: true, ticketValue: sub.ticketValue, isCore: false };
    }
    return { destroyed: false, ticketValue: 0, isCore: false };
  }

  step(
    dt: number,
    allAircraft: readonly AircraftEntity[],
    ballistics: BallisticsPool,
    missiles: HomingMissilePool
  ): void {
    if (this.destroyed) return;

    // Regenerate energy shield while at least one Shield Generator remains online
    if (this.areShieldsActive()) {
      this.shieldHp = Math.min(this.maxShieldHp, this.shieldHp + dt * 26);
    } else {
      this.shieldHp = 0;
    }

    // Gentle orbital patrol around central canyon ring
    this.orbitAngle += dt * 0.014;
    this.position.set(
      Math.cos(this.orbitAngle) * this.orbitRadius,
      790 + Math.sin(this.orbitAngle * 2) * 30,
      Math.sin(this.orbitAngle) * this.orbitRadius
    );
    this.syncWorldTransforms();

    // Defensive AA Flak & SAM Turrets
    for (let i = 0; i < this.subsystems.length; i++) {
      const sub = this.subsystems[i];
      if (!sub.alive) continue;
      if (sub.type !== 'TURRET_FLAK' && sub.type !== 'TURRET_SAM') continue;

      sub.fireCooldown -= dt;
      if (sub.fireCooldown > 0) continue;

      let target: AircraftEntity | null = null;
      let bestDist = sub.type === 'TURRET_SAM' ? 2550 : 1750;

      for (let a = 0; a < allAircraft.length; a++) {
        const ac = allAircraft[a];
        if (!ac.alive || ac.team !== 'VANGUARD' || ac.flight.inCloudStealth) continue;
        const d = sub.worldPos.distanceTo(ac.flight.position);
        if (d < bestDist) {
          bestDist = d;
          target = ac;
        }
      }

      if (!target) {
        sub.fireCooldown = 0.6;
        continue;
      }

      _toTarget.subVectors(target.flight.position, sub.worldPos).normalize();
      if (sub.type === 'TURRET_FLAK') {
        sub.fireCooldown = 0.58;
        this.flakShotIdx++;
        const n = this.flakShotIdx;
        const jx = (Math.sin(n * 12.9898) * 43758.5453) % 1;
        const jy = (Math.sin(n * 78.233) * 24634.6345) % 1;
        const jz = (Math.sin(n * 37.719) * 19283.4712) % 1;
        _leadDir
          .copy(_toTarget)
          .addScaledVector(target.flight.velocity, 0.0005);
        _leadDir.x += (Math.abs(jx) - 0.5) * 0.036;
        _leadDir.y += (Math.abs(jy) - 0.5) * 0.036;
        _leadDir.z += (Math.abs(jz) - 0.5) * 0.036;
        _leadDir.normalize();
        _muzzle.copy(sub.worldPos).addScaledVector(_leadDir, 12);
        ballistics.spawn(
          sub.id,
          'OBSIDIAN',
          _muzzle,
          _leadDir,
          _zeroVel,
          820,
          5,
          false
        );
      } else {
        sub.fireCooldown = 8.5;
        _muzzle.copy(sub.worldPos);
        _muzzle.y += 14;
        missiles.launch(
          sub.id,
          'OBSIDIAN',
          target.id,
          'RADAR',
          _muzzle,
          _toTarget,
          260,
          false
        );
      }
    }
  }
}
