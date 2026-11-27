import * as THREE from 'three';
import type { Team } from '../core/types.ts';

export interface FlareDecoy {
  active: boolean;
  ownerId: string;
  team: Team;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  age: number;
  maxAge: number;
}

const MAX_FLARES = 72;

export class CountermeasuresPool {
  readonly flares: FlareDecoy[] = [];
  private cursor = 0;

  constructor() {
    for (let i = 0; i < MAX_FLARES; i++) {
      this.flares.push({
        active: false,
        ownerId: '',
        team: 'VANGUARD',
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        age: 0,
        maxAge: 3.4,
      });
    }
  }

  deploySalvo(
    ownerId: string,
    team: Team,
    origin: THREE.Vector3,
    jetVel: THREE.Vector3,
    jetQuat: THREE.Quaternion
  ): void {
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(jetQuat);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(jetQuat);
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(jetQuat);

    const spreads = [-1, 0, 1];
    for (const s of spreads) {
      const f = this.flares[this.cursor];
      this.cursor = (this.cursor + 1) % MAX_FLARES;
      f.active = true;
      f.ownerId = ownerId;
      f.team = team;
      f.position.copy(origin).addScaledVector(back, 5);
      f.velocity
        .copy(jetVel)
        .multiplyScalar(0.35)
        .addScaledVector(right, s * 32)
        .addScaledVector(up, -14)
        .addScaledVector(back, 22);
      f.age = 0;
      f.maxAge = 3.2;
    }
  }

  step(dt: number): void {
    for (let i = 0; i < MAX_FLARES; i++) {
      const f = this.flares[i];
      if (!f.active) continue;
      f.age += dt;
      if (f.age >= f.maxAge || f.position.y <= 1) {
        f.active = false;
        continue;
      }
      f.velocity.multiplyScalar(Math.max(0, 1 - dt * 1.4));
      f.velocity.y -= 16 * dt;
      f.position.addScaledVector(f.velocity, dt);
    }
  }

  clear(): void {
    for (let i = 0; i < MAX_FLARES; i++) {
      this.flares[i].active = false;
    }
  }
}
