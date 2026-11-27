import * as THREE from 'three';
import type { AircraftEntity, ControlInputs } from '../core/types.ts';

const _invQuat = new THREE.Quaternion();
const _localDir = new THREE.Vector3();
const _right = new THREE.Vector3();

export function steerTowardDirection(
  entity: AircraftEntity,
  desiredWorldDir: THREE.Vector3,
  desiredSpeed: number,
  allowDrift: boolean,
  evadingMissile: boolean
): ControlInputs {
  _invQuat.copy(entity.flight.quaternion).conjugate();
  _localDir.copy(desiredWorldDir).normalize().applyQuaternion(_invQuat);

  // localDir: -Z is forward, +X is right, +Y is up
  const forwardDot = -_localDir.z;
  const offBoresight = Math.acos(THREE.MathUtils.clamp(forwardDot, -1, 1));

  // Bank-to-turn: compute roll toward target plane, or level wings when aligned
  let roll = 0;
  let pitch = 0;
  let yaw = 0;

  if (evadingMissile) {
    // High-G defensive barrel roll break
    roll = 0.92;
    pitch = 0.95;
    yaw = -0.35;
  } else if (offBoresight > 0.12) {
    const lateralMag = Math.hypot(_localDir.x, _localDir.y);
    if (lateralMag > 0.04) {
      // Desired roll aligns local +Y with target lateral vector
      const targetBankError = Math.atan2(-_localDir.x, _localDir.y);
      roll = THREE.MathUtils.clamp(targetBankError * 1.65, -1, 1);
    }
    if (_localDir.y >= -0.05) {
      // Target is above aircraft dorsal plane: pull positive G into the turn
      pitch = THREE.MathUtils.clamp(_localDir.y * 1.45 + (offBoresight > 1.1 ? 0.45 : 0), 0, 1);
    } else {
      // Target is below dorsal plane (e.g. inverted during pull-up): roll upright & unload nose gently
      pitch = THREE.MathUtils.clamp(_localDir.y * 0.9, -0.8, 0);
    }
    yaw = THREE.MathUtils.clamp(-_localDir.x * 1.15, -0.75, 0.75);
  } else {
    // Fine gun/missile nose tracking
    pitch = THREE.MathUtils.clamp(_localDir.y * 3.8, -0.8, 0.8);
    yaw = THREE.MathUtils.clamp(-_localDir.x * 3.4, -0.7, 0.7);
    // Gentle horizon level
    _right.set(1, 0, 0).applyQuaternion(entity.flight.quaternion);
    roll = THREE.MathUtils.clamp(_right.y * 0.9, -0.5, 0.5);
  }

  const vectorDrift =
    allowDrift &&
    entity.flight.position.y > 420 &&
    offBoresight > 1.75 &&
    entity.flight.speed > 190;

  const speedErr = desiredSpeed - entity.flight.speed;
  const throttleUp = speedErr > 22 || evadingMissile;
  const throttleDown = speedErr < -45 && !evadingMissile;

  return {
    pitch,
    yaw,
    roll,
    throttleUp,
    throttleDown,
    vectorDrift,
    fireCannon: false,
    fireMissileJustPressed: false,
    deployFlareJustPressed: false,
    cycleMissileJustPressed: false,
    cycleTargetJustPressed: false,
    cycleCameraJustPressed: false,
    squadOrderJustPressed: null,
    mouseAimX: 0,
    mouseAimY: 0,
    mouseActive: false,
  };
}
