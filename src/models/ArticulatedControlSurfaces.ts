import * as THREE from 'three';
import type { FlightState } from '../core/types.ts';

export interface JetRig {
  root: THREE.Group;
  aileronLeft: THREE.Object3D;
  aileronRight: THREE.Object3D;
  elevatorLeft: THREE.Object3D;
  elevatorRight: THREE.Object3D;
  rudders: THREE.Object3D[];
  nozzles: THREE.Object3D[];
  afterburnerCones: THREE.Mesh[];
  shockDiamonds: THREE.Mesh[];
  wingtipLeft: THREE.Object3D;
  wingtipRight: THREE.Object3D;
  muzzleAnchor: THREE.Object3D;
  cockpitAnchor: THREE.Object3D;
  vaporCone: THREE.Mesh;
  canardFactor: number;
  dispose: () => void;
}

export function updateJetRigArticulation(rig: JetRig, flight: FlightState, timeSeconds: number): void {
  const aileronAngle = THREE.MathUtils.clamp(flight.aileronDeflection, -1, 1) * 0.42;
  const elevAngle = THREE.MathUtils.clamp(flight.elevatorDeflection, -1, 1) * 0.45 * rig.canardFactor;
  const rudderAngle = THREE.MathUtils.clamp(flight.rudderDeflection, -1, 1) * 0.38;

  rig.aileronLeft.rotation.x = aileronAngle;
  rig.aileronRight.rotation.x = -aileronAngle;

  rig.elevatorLeft.rotation.x = elevAngle;
  rig.elevatorRight.rotation.x = elevAngle;

  for (let i = 0; i < rig.rudders.length; i++) {
    rig.rudders[i].rotation.y = rudderAngle;
  }

  // Vectoring nozzles gimbal visibly during pitch & post-stall drift
  const gimbalPitch = THREE.MathUtils.clamp(flight.gimbalPitch, -1, 1) * (flight.driftActive ? 0.52 : 0.22);
  const gimbalYaw = THREE.MathUtils.clamp(flight.gimbalYaw, -1, 1) * (flight.driftActive ? 0.36 : 0.14);
  for (let i = 0; i < rig.nozzles.length; i++) {
    rig.nozzles[i].rotation.x = gimbalPitch;
    rig.nozzles[i].rotation.y = gimbalYaw;
  }

  // Dynamic afterburner plume & shock-diamond scaling
  const flicker = 0.92 + 0.08 * Math.sin(timeSeconds * 48.0 + flight.speed * 0.1);
  const abBoost = flight.afterburnerActive ? 1.0 : 0.0;
  const plumeLength = (0.35 + flight.throttle * 0.65 + abBoost * 1.15 + (flight.driftActive ? 0.45 : 0)) * flicker;
  const plumeRadius = 0.68 + flight.throttle * 0.25 + abBoost * 0.38;

  for (let i = 0; i < rig.afterburnerCones.length; i++) {
    const cone = rig.afterburnerCones[i];
    cone.scale.set(plumeRadius, plumeRadius, Math.max(0.18, plumeLength));
    const mat = cone.material as THREE.MeshBasicMaterial;
    mat.opacity = flight.afterburnerActive ? 0.78 : 0.32 + flight.throttle * 0.25;
  }

  for (let i = 0; i < rig.shockDiamonds.length; i++) {
    const d = rig.shockDiamonds[i];
    d.visible = flight.afterburnerActive || flight.driftActive;
    d.scale.setScalar((0.75 + abBoost * 0.45) * flicker);
  }

  // Prandtl-Glauert Mach 1 vapor cone when crossing 0.95..1.08 Mach
  const machDiff = Math.abs(flight.mach - 1.0);
  if (machDiff < 0.08) {
    const intensity = 1 - machDiff / 0.08;
    rig.vaporCone.visible = true;
    const vMat = rig.vaporCone.material as THREE.ShaderMaterial;
    if (vMat.uniforms?.uOpacity) {
      vMat.uniforms.uOpacity.value = intensity * 0.42;
    }
    const s = 0.88 + intensity * 0.25;
    rig.vaporCone.scale.set(s, s, 1 + intensity * 0.2);
  } else {
    rig.vaporCone.visible = false;
  }
}

export function setHangarIdleArticulation(rig: JetRig, timeSeconds: number): void {
  const wave = Math.sin(timeSeconds * 1.4) * 0.08;
  rig.aileronLeft.rotation.x = wave;
  rig.aileronRight.rotation.x = -wave;
  rig.elevatorLeft.rotation.x = Math.sin(timeSeconds * 1.1) * 0.06 * rig.canardFactor;
  rig.elevatorRight.rotation.x = rig.elevatorLeft.rotation.x;

  // Idle turbine core glow only (no huge full-throttle orange flame cone while parked on deck)
  const pulse = 0.9 + 0.1 * Math.sin(timeSeconds * 8.0);
  for (let i = 0; i < rig.afterburnerCones.length; i++) {
    const cone = rig.afterburnerCones[i];
    cone.scale.set(0.45, 0.45, 0.22 * pulse);
    (cone.material as THREE.MeshBasicMaterial).opacity = 0.22;
  }
  for (let i = 0; i < rig.shockDiamonds.length; i++) {
    rig.shockDiamonds[i].visible = false;
  }
  rig.vaporCone.visible = false;
}
