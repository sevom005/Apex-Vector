import * as THREE from 'three';
import { WORLD_CONSTANTS } from '../core/JetSpecs.ts';
import type { AircraftEntity } from '../core/types.ts';
import { getTerrainHeight, TERRAIN_SPIRES } from '../world/TerrainSampler.ts';

export interface AvoidanceResult {
  urgent: boolean;
  urgency: number;
  steerDir: THREE.Vector3;
}

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _probe = new THREE.Vector3();
const _steer = new THREE.Vector3();
const _diff = new THREE.Vector3();

export function computeAvoidanceSteering(
  entity: AircraftEntity,
  allAircraft: readonly AircraftEntity[],
  carrierPos: THREE.Vector3 | null
): AvoidanceResult {
  const pos = entity.flight.position;
  const speed = Math.max(140, entity.flight.speed);
  _fwd.set(0, 0, -1).applyQuaternion(entity.flight.quaternion).normalize();
  _right.set(1, 0, 0).applyQuaternion(entity.flight.quaternion).normalize();

  _steer.set(0, 0, 0);
  let maxUrgency = 0;

  // 1. Multi-whisker forward terrain & ocean floor lookahead (sink-rate compensated)
  const sinkExtra = Math.max(0, -entity.flight.velocity.y) * 1.15;
  const lookDistances = [180, 440, 820, 1280];
  const lateralOffsets = [0, -0.36, 0.36];

  for (let dIdx = 0; dIdx < lookDistances.length; dIdx++) {
    const dist = lookDistances[dIdx] * (speed / 280);
    for (let lIdx = 0; lIdx < lateralOffsets.length; lIdx++) {
      const lat = lateralOffsets[lIdx];
      _probe
        .copy(pos)
        .addScaledVector(_fwd, dist)
        .addScaledVector(_right, lat * dist * 0.55);

      const terrainH = Math.max(0, getTerrainHeight(_probe.x, _probe.z));
      const safeFloor = terrainH + 175 + sinkExtra * 0.65;
      const deficit = safeFloor - _probe.y;
      if (deficit > 0) {
        const weight = THREE.MathUtils.clamp((deficit / 150) * (1.35 - dIdx * 0.18), 0.18, 1.8);
        maxUrgency = Math.max(maxUrgency, weight);
        _steer.y += weight * 2.1;
        if (lat !== 0) {
          _steer.addScaledVector(_right, -Math.sign(lat) * weight * 1.1);
        }
      }
    }
  }

  // Immediate altitude safety floor
  const underH = Math.max(0, getTerrainHeight(pos.x, pos.z));
  const immediateFloor = underH + 165 + sinkExtra * 0.5;
  if (pos.y < immediateFloor) {
    const urg = THREE.MathUtils.clamp((immediateFloor - pos.y) / 75, 0.45, 2.0);
    maxUrgency = Math.max(maxUrgency, urg);
    _steer.y += urg * 3.0;
  }

  // 2. Spire radial clearance
  for (let i = 0; i < TERRAIN_SPIRES.length; i++) {
    const sp = TERRAIN_SPIRES[i];
    if (pos.y > sp.height + 140) continue;
    const dx = pos.x - sp.x;
    const dz = pos.z - sp.z;
    const d = Math.hypot(dx, dz);
    const safeR = sp.radius + 235;
    if (d < safeR && d > 1) {
      const w = (1 - d / safeR) * 1.45;
      maxUrgency = Math.max(maxUrgency, w);
      _steer.x += (dx / d) * w * 1.7;
      _steer.z += (dz / d) * w * 1.7;
      _steer.y += w * 0.85;
    }
  }

  // 3. Carrier hull collision avoidance (tight envelope so strikers can still complete attack runs!)
  if (carrierPos) {
    for (const look of [0, 90]) {
      const px = pos.x + _fwd.x * look;
      const py = pos.y + _fwd.y * look;
      const pz = pos.z + _fwd.z * look;
      const dx = px - carrierPos.x;
      const dy = py - carrierPos.y;
      const dz = pz - carrierPos.z;
      const cDist = Math.hypot(dx, dy * 2.4, dz);
      const safeCarrierR = 165;
      if (cDist < safeCarrierR && cDist > 1) {
        const w = (1 - cDist / safeCarrierR) * (look === 0 ? 1.8 : 1.15);
        maxUrgency = Math.max(maxUrgency, w);
        _steer.x += (dx / cDist) * w * 1.5;
        _steer.y += (dy >= -8 ? 1.6 : -0.9) * w;
        _steer.z += (dz / cDist) * w * 1.5;
      }
    }
  }

  // 4. Arena perimeter & ceiling bounds
  const r = Math.hypot(pos.x, pos.z);
  if (r > WORLD_CONSTANTS.SOFT_BOUNDARY_RADIUS - 400) {
    const w = THREE.MathUtils.clamp((r - (WORLD_CONSTANTS.SOFT_BOUNDARY_RADIUS - 400)) / 900, 0.2, 1.4);
    maxUrgency = Math.max(maxUrgency, w);
    _steer.x += (-pos.x / Math.max(1, r)) * w * 2.0;
    _steer.z += (-pos.z / Math.max(1, r)) * w * 2.0;
    _steer.y += ((760 - pos.y) / 600) * w;
  }
  if (pos.y > WORLD_CONSTANTS.SOFT_CEILING - 250) {
    const w = (pos.y - (WORLD_CONSTANTS.SOFT_CEILING - 250)) / 500;
    maxUrgency = Math.max(maxUrgency, w * 0.7);
    _steer.y -= w * 1.5;
  }

  // 5. Boids aircraft-to-aircraft separation
  for (let i = 0; i < allAircraft.length; i++) {
    const other = allAircraft[i];
    if (!other.alive || other.id === entity.id) continue;
    _diff.subVectors(pos, other.flight.position);
    const dSq = _diff.lengthSq();
    if (dSq < 95 * 95 && dSq > 0.1) {
      const d = Math.sqrt(dSq);
      const sep = (1 - d / 95) * 0.7;
      _steer.addScaledVector(_diff, sep / d);
    }
  }

  if (_steer.lengthSq() > 1e-4) {
    _steer.normalize();
  } else {
    _steer.copy(_fwd);
  }

  return {
    urgent: maxUrgency > 0.16,
    urgency: Math.min(1, maxUrgency),
    steerDir: _steer.clone(),
  };
}
