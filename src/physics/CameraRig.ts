import * as THREE from 'three';
import type { CameraMode, FlightState } from '../core/types.ts';
import { getTerrainHeight } from '../world/TerrainSampler.ts';

const CAMERA_MODES: CameraMode[] = ['CHASE', 'COCKPIT', 'ORBIT'];

export class CameraRig {
  private mode: CameraMode = 'CHASE';
  private readonly camera: THREE.PerspectiveCamera;
  private readonly smoothedPos = new THREE.Vector3();
  private readonly smoothedTarget = new THREE.Vector3();
  private readonly smoothedUp = new THREE.Vector3(0, 1, 0);
  private orbitAngle = 0.65;
  private orbitElevation = 0.28;
  private shakeTrauma = 0;
  private currentFov = 64;
  private initialized = false;

  private readonly _fwd = new THREE.Vector3();
  private readonly _up = new THREE.Vector3();
  private readonly _desiredPos = new THREE.Vector3();
  private readonly _desiredTarget = new THREE.Vector3();
  private readonly _velDir = new THREE.Vector3();
  private readonly _worldUp = new THREE.Vector3(0, 1, 0);
  private readonly _chaseAxis = new THREE.Vector3();
  private readonly _desiredUp = new THREE.Vector3();

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  getMode(): CameraMode {
    return this.mode;
  }

  setMode(mode: CameraMode): void {
    this.mode = mode;
    this.initialized = false;
  }

  cycleMode(): CameraMode {
    const idx = CAMERA_MODES.indexOf(this.mode);
    const next = CAMERA_MODES[(idx + 1) % CAMERA_MODES.length];
    this.setMode(next);
    return next;
  }

  addShake(amount: number): void {
    this.shakeTrauma = Math.min(1.0, this.shakeTrauma + amount);
  }

  snapTo(flight: FlightState): void {
    this._fwd.set(0, 0, -1).applyQuaternion(flight.quaternion).normalize();
    this._up.set(0, 1, 0).applyQuaternion(flight.quaternion).normalize();
    this.smoothedPos.copy(flight.position).addScaledVector(this._fwd, -20).addScaledVector(this._up, 5.2);
    this.smoothedTarget.copy(flight.position).addScaledVector(this._fwd, 45);
    this.smoothedUp.copy(this._up);
    this.initialized = true;
  }

  updateHangarOrbit(center: THREE.Vector3, dt: number, radius = 19): void {
    this.orbitAngle += dt * 0.36;
    const x = center.x + Math.sin(this.orbitAngle) * radius;
    const z = center.z + Math.cos(this.orbitAngle) * radius;
    const y = center.y + 4.4 + Math.sin(this.orbitAngle * 0.7) * 1.1;
    this.camera.position.set(x, y, z);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(center.x, center.y + 0.4, center.z);
    if (Math.abs(this.camera.fov - 52) > 0.1) {
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
    }
  }

  updateDebriefOrbit(dt: number): void {
    this.orbitAngle += dt * 0.18;
    const radius = 2600;
    const x = Math.sin(this.orbitAngle) * radius;
    const z = Math.cos(this.orbitAngle) * radius;
    this.camera.position.set(x, 1180, z);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(0, 420, 0);
    if (Math.abs(this.camera.fov - 58) > 0.1) {
      this.camera.fov = 58;
      this.camera.updateProjectionMatrix();
    }
  }

  updateCombat(flight: FlightState, dt: number): void {
    if (!this.initialized) {
      this.snapTo(flight);
    }

    this._fwd.set(0, 0, -1).applyQuaternion(flight.quaternion).normalize();
    this._up.set(0, 1, 0).applyQuaternion(flight.quaternion).normalize();

    if (this.mode === 'COCKPIT') {
      // Positioned cleanly in cockpit canopy eye point looking out over nose HUD
      this._desiredPos.copy(flight.position).addScaledVector(this._fwd, 3.6).addScaledVector(this._up, 1.15);
      this._desiredTarget.copy(flight.position).addScaledVector(this._fwd, 120).addScaledVector(this._up, 0.9);
      this.camera.position.copy(this._desiredPos);
      this.camera.up.copy(this._up);
      this.camera.lookAt(this._desiredTarget);

      const targetFov = flight.afterburnerActive ? 74 : 66;
      this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 6);
    } else if (this.mode === 'ORBIT') {
      this.orbitAngle += dt * 0.45;
      const dist = 24;
      const ox = flight.position.x + Math.sin(this.orbitAngle) * dist;
      const oz = flight.position.z + Math.cos(this.orbitAngle) * dist;
      const minY = Math.max(3.5, getTerrainHeight(ox, oz) + 4.0);
      const oy = Math.max(minY, flight.position.y + 5.5 + Math.sin(this.orbitElevation) * 2);
      this.camera.position.set(ox, oy, oz);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(flight.position);
      this.currentFov += (62 - this.currentFov) * Math.min(1, dt * 6);
    } else {
      // CHASE mode: blend forward vector & velocity vector during Vector-Drift for dramatic Cobra framing
      if (flight.speed > 20) {
        this._velDir.copy(flight.velocity).divideScalar(flight.speed);
      } else {
        this._velDir.copy(this._fwd);
      }
      if (flight.driftActive) {
        this._chaseAxis.copy(this._fwd).lerp(this._velDir, 0.35).normalize();
      } else {
        this._chaseAxis.copy(this._fwd);
      }

      const gPullback = Math.max(0, (flight.gForce - 1) * 0.55);
      const abPullback = flight.afterburnerActive ? 2.4 : 0;
      const followDist = 19.2 + gPullback + abPullback;
      const followUp = 4.6 + (flight.driftActive ? 1.2 : 0);

      this._desiredPos
        .copy(flight.position)
        .addScaledVector(this._chaseAxis, -followDist)
        .addScaledVector(this._up, followUp * 0.72);
      this._desiredPos.y += followUp * 0.28;

      this._desiredTarget.copy(flight.position).addScaledVector(this._fwd, 55);

      const posLerp = Math.min(1, dt * (flight.driftActive ? 8.5 : 13.5));
      const lookLerp = Math.min(1, dt * 16.0);
      this.smoothedPos.lerp(this._desiredPos, posLerp);
      this.smoothedTarget.lerp(this._desiredTarget, lookLerp);

      // Keep chase camera safely above ocean waves & terrain slopes
      const camGround = Math.max(0, getTerrainHeight(this.smoothedPos.x, this.smoothedPos.z));
      if (this.smoothedPos.y < camGround + 3.8) {
        this.smoothedPos.y = camGround + 3.8;
      }

      // Gentle roll follow blended with world up
      this._desiredUp.copy(this._up).lerp(this._worldUp, 0.35).normalize();
      this.smoothedUp.lerp(this._desiredUp, Math.min(1, dt * 7.0)).normalize();

      this.camera.position.copy(this.smoothedPos);
      this.camera.up.copy(this.smoothedUp);
      this.camera.lookAt(this.smoothedTarget);

      // Speed-warped dynamic FOV (64 deg -> 84 deg on Mach afterburner)
      const speedNorm = THREE.MathUtils.clamp((flight.speed - 140) / 360, 0, 1);
      const targetFov = 63 + speedNorm * 17 + (flight.afterburnerActive ? 4.5 : 0);
      this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * 5.5);
    }

    // Apply decaying trauma camera shake
    if (this.shakeTrauma > 0.005) {
      const mag = this.shakeTrauma * this.shakeTrauma * 0.65;
      this.camera.position.x += (Math.random() * 2 - 1) * mag;
      this.camera.position.y += (Math.random() * 2 - 1) * mag;
      this.camera.position.z += (Math.random() * 2 - 1) * mag;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.2);
    }

    if (Math.abs(this.camera.fov - this.currentFov) > 0.05) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }
  }
}
