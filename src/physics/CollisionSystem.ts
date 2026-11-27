import * as THREE from 'three';
import { WORLD_CONSTANTS } from '../core/JetSpecs.ts';
import type { AircraftEntity } from '../core/types.ts';
import { getTerrainHeight, getTerrainNormal } from '../world/TerrainSampler.ts';

export interface CollisionOutcome {
  hitTerrain: boolean;
  hitWater: boolean;
  hitCarrier: boolean;
  outOfBounds: boolean;
  damageTaken: number;
}

const _localPos = new THREE.Vector3();
const _invQuat = new THREE.Quaternion();
const _toCenter = new THREE.Vector3();
const _curDir = new THREE.Vector3();
const _pushDir = new THREE.Vector3();
const _targetQuat = new THREE.Quaternion();
const _fwdRef = new THREE.Vector3(0, 0, -1);
const _nrm = { x: 0, y: 1, z: 0 };
const _normalVec = new THREE.Vector3();

export function resolveAircraftEnvironmentCollisions(
  entity: AircraftEntity,
  carrierPos: THREE.Vector3 | null,
  carrierQuat: THREE.Quaternion | null,
  dt: number
): CollisionOutcome {
  const result: CollisionOutcome = {
    hitTerrain: false,
    hitWater: false,
    hitCarrier: false,
    outOfBounds: false,
    damageTaken: 0,
  };
  if (!entity.alive) return result;

  const flight = entity.flight;
  const pos = flight.position;
  const vel = flight.velocity;

  // 1. Ocean Surface Impact
  if (pos.y < 3.5) {
    result.hitWater = true;
    const sinkRate = Math.max(0, -vel.y);
    const dmg = sinkRate > 35 ? entity.maxHp : 45;
    result.damageTaken += dmg;
    pos.y = 5.5;
    if (vel.y < 0) vel.y = Math.max(18, -vel.y * 0.45);
  }

  // 2. Terrain / Island / Basalt Spire Impact
  const terrainY = getTerrainHeight(pos.x, pos.z);
  const minClearance = 3.8;
  if (terrainY > -5 && pos.y < terrainY + minClearance) {
    result.hitTerrain = true;
    getTerrainNormal(pos.x, pos.z, _nrm);
    _normalVec.set(_nrm.x, _nrm.y, _nrm.z).normalize();

    const impactSpeed = Math.max(0, -vel.dot(_normalVec));
    const dmg = impactSpeed > 55 ? entity.maxHp : 42;
    result.damageTaken += dmg;

    pos.y = terrainY + minClearance + 2.5;
    const dot = vel.dot(_normalVec);
    if (dot < 0) {
      vel.addScaledVector(_normalVec, -dot * 1.45);
      vel.y = Math.max(vel.y, 26);
    }
  }

  // 3. Airborne Carrier Superstructure Box Collision
  if (carrierPos && carrierQuat) {
    _invQuat.copy(carrierQuat).conjugate();
    _localPos.copy(pos).sub(carrierPos).applyQuaternion(_invQuat);
    const halfX = 40;
    const halfY = 20;
    const halfZ = 164;
    if (
      Math.abs(_localPos.x) < halfX &&
      Math.abs(_localPos.y) < halfY &&
      Math.abs(_localPos.z) < halfZ
    ) {
      result.hitCarrier = true;
      result.damageTaken += 38;
      const penX = halfX - Math.abs(_localPos.x);
      const penY = halfY - Math.abs(_localPos.y);
      const penZ = halfZ - Math.abs(_localPos.z);

      // Eject cleanly outside box along shallowest axis (preferring vertical separation near deck)
      if (penY <= penX && penY <= penZ) {
        const sign = _localPos.y >= 0 ? 1 : -1;
        _localPos.y = sign * (halfY + 4.5);
        _pushDir.set(0, sign, 0).applyQuaternion(carrierQuat);
      } else if (penX <= penZ) {
        const sign = _localPos.x >= 0 ? 1 : -1;
        _localPos.x = sign * (halfX + 4.5);
        _pushDir.set(sign, 0, 0).applyQuaternion(carrierQuat);
      } else {
        const sign = _localPos.z >= 0 ? 1 : -1;
        _localPos.z = sign * (halfZ + 4.5);
        _pushDir.set(0, 0, sign).applyQuaternion(carrierQuat);
      }
      pos.copy(_localPos).applyQuaternion(carrierQuat).add(carrierPos);
      const inward = vel.dot(_pushDir);
      if (inward < 0) {
        vel.addScaledVector(_pushDir, -inward * 1.45);
      }
      vel.addScaledVector(_pushDir, 42);
    }
  }

  // 4. Soft Arena Turn-Back Boundary
  const distFromOrigin = Math.hypot(pos.x, pos.z);
  if (distFromOrigin > WORLD_CONSTANTS.SOFT_BOUNDARY_RADIUS) {
    result.outOfBounds = true;
    if (distFromOrigin > WORLD_CONSTANTS.ARENA_RADIUS) {
      _toCenter.set(-pos.x, 750 - pos.y, -pos.z).normalize();
      const currentSpeed = Math.max(120, vel.length());
      _curDir.copy(vel).normalize().lerp(_toCenter, Math.min(1, dt * 1.8)).normalize();
      vel.copy(_curDir).multiplyScalar(currentSpeed);

      // Gently turn nose toward center so player/AI stays smoothly inside arena
      _targetQuat.setFromUnitVectors(_fwdRef, _curDir);
      flight.quaternion.slerp(_targetQuat, Math.min(1, dt * 1.6));
      if (distFromOrigin > WORLD_CONSTANTS.ARENA_RADIUS + 400) {
        const scale = (WORLD_CONSTANTS.ARENA_RADIUS + 400) / distFromOrigin;
        pos.x *= scale;
        pos.z *= scale;
      }
    }
  }

  return result;
}
