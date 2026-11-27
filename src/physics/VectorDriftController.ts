import * as THREE from 'three';
import type { FlightState, JetSpec } from '../core/types.ts';

export interface DriftFactors {
  pitchAuthMult: number;
  yawAuthMult: number;
  rollAuthMult: number;
  velAlignRate: number;
  turnDragScale: number;
}

const _fwd = new THREE.Vector3();
const _velDir = new THREE.Vector3();

export function computeVectorDriftFactors(
  flight: FlightState,
  spec: JetSpec,
  driftInput: boolean
): DriftFactors {
  const canDrift = driftInput && flight.speed > 52;
  flight.driftActive = canDrift;

  if (flight.speed > 5) {
    _fwd.set(0, 0, -1).applyQuaternion(flight.quaternion).normalize();
    _velDir.copy(flight.velocity).divideScalar(flight.speed);
    const dot = THREE.MathUtils.clamp(_fwd.dot(_velDir), -1, 1);
    flight.driftAngleDeg = THREE.MathUtils.radToDeg(Math.acos(dot));
  } else {
    flight.driftAngleDeg = 0;
  }

  if (canDrift) {
    return {
      pitchAuthMult: 1.95,
      yawAuthMult: 2.15,
      rollAuthMult: 1.25,
      velAlignRate: 0.55,
      turnDragScale: 0.32,
    };
  }

  return {
    pitchAuthMult: 1.0,
    yawAuthMult: 1.0,
    rollAuthMult: 1.0,
    velAlignRate: 4.4 * spec.driftRecovery,
    turnDragScale: 1.0,
  };
}
