import * as THREE from 'three';
import type { ParticleVFXSystem } from './ParticleVFX.ts';

const _v = new THREE.Vector3();

export function spawnProceduralExplosion(
  vfx: ParticleVFXSystem,
  pos: THREE.Vector3,
  scale = 1.0
): void {
  // 1. Central crisp plasma flash (brief so orange/crimson fireball structure stands out)
  vfx.spawnParticle({
    pos,
    vel: _v.set(0, 0, 0),
    color: '#ffe8a8',
    scaleStart: 9 * scale,
    scaleEnd: 22 * scale,
    maxAge: 0.14,
    isAdditive: true,
    drag: 0,
  });

  // 2. Expanding fireball core puffs
  const fireCount = Math.round(18 * Math.min(2.2, scale));
  for (let i = 0; i < fireCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const spd = (28 + Math.random() * 58) * scale;
    _v.set(
      Math.sin(phi) * Math.cos(theta) * spd,
      Math.cos(phi) * spd + 10,
      Math.sin(phi) * Math.sin(theta) * spd
    );
    vfx.spawnParticle({
      pos,
      vel: _v,
      color: i % 2 === 0 ? '#ff7b1c' : '#ff3222',
      scaleStart: 5.5 * scale,
      scaleEnd: 15 * scale,
      maxAge: 0.45 + Math.random() * 0.35,
      isAdditive: true,
      drag: 1.8,
    });
  }

  // 3. Radial shockwave ring streaks
  const ringCount = 24;
  for (let i = 0; i < ringCount; i++) {
    const ang = (i / ringCount) * Math.PI * 2;
    const spd = 115 * scale;
    _v.set(Math.cos(ang) * spd, (Math.random() - 0.5) * 14, Math.sin(ang) * spd);
    vfx.spawnParticle({
      pos,
      vel: _v,
      color: '#9fe7ff',
      scaleStart: 2.2 * scale,
      scaleEnd: 0.2,
      maxAge: 0.36,
      isAdditive: true,
      drag: 1.4,
      stretchByVel: true,
    });
  }

  // 4. Spinning hull debris chunks + gravity
  const debrisCount = Math.round(14 * Math.min(2, scale));
  for (let i = 0; i < debrisCount; i++) {
    _v.set(
      (Math.random() - 0.5) * 140 * scale,
      (Math.random() * 90 + 20) * scale,
      (Math.random() - 0.5) * 140 * scale
    );
    vfx.spawnParticle({
      pos,
      vel: _v,
      color: '#2d3440',
      scaleStart: 2.0 * scale,
      scaleEnd: 0.9 * scale,
      maxAge: 1.6 + Math.random() * 0.9,
      isAdditive: false,
      gravity: 28,
      drag: 0.4,
    });
  }

  // 5. Lingering dark smoke plume
  const smokeCount = Math.round(12 * Math.min(2, scale));
  for (let i = 0; i < smokeCount; i++) {
    _v.set(
      (Math.random() - 0.5) * 28 * scale,
      (12 + Math.random() * 26) * scale,
      (Math.random() - 0.5) * 28 * scale
    );
    vfx.spawnParticle({
      pos,
      vel: _v,
      color: '#343b45',
      scaleStart: 7 * scale,
      scaleEnd: 28 * scale,
      maxAge: 1.9 + Math.random() * 1.1,
      isAdditive: false,
      drag: 0.85,
    });
  }
}

export function spawnHitSparks(vfx: ParticleVFXSystem, pos: THREE.Vector3): void {
  for (let i = 0; i < 6; i++) {
    _v.set(
      (Math.random() - 0.5) * 75,
      (Math.random() - 0.5) * 75,
      (Math.random() - 0.5) * 75
    );
    vfx.spawnParticle({
      pos,
      vel: _v,
      color: '#ffd06b',
      scaleStart: 1.5,
      scaleEnd: 0.1,
      maxAge: 0.22,
      isAdditive: true,
      drag: 1.2,
      stretchByVel: true,
    });
  }
}
