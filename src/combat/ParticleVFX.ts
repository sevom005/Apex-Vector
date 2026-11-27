import * as THREE from 'three';
import type { MissileEntity } from '../core/types.ts';
import type { BulletProjectile } from './Ballistics.ts';
import type { FlareDecoy } from './Countermeasures.ts';

interface ParticleItem {
  active: boolean;
  isAdditive: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scaleStart: number;
  scaleEnd: number;
  age: number;
  maxAge: number;
  gravity: number;
  drag: number;
  color: THREE.Color;
  stretchByVel: boolean;
  fixedStretchLen: number;
}

const GLOW_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vColor;
varying vec3 vNormalView;
varying vec3 vViewDir;

void main() {
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(1.0);
  #endif
  vec3 c0 = instanceMatrix[0].xyz;
  vec3 c1 = instanceMatrix[1].xyz;
  vec3 c2 = instanceMatrix[2].xyz;
  vec3 instNorm = normal.x * c0 / max(dot(c0, c0), 1e-6)
                + normal.y * c1 / max(dot(c1, c1), 1e-6)
                + normal.z * c2 / max(dot(c2, c2), 1e-6);
  vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vec4 mvPos = viewMatrix * worldPos;
  vNormalView = normalize(mat3(viewMatrix) * mat3(modelMatrix) * instNorm);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
  #include <logdepthbuf_vertex>
}
`;

const GLOW_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vColor;
varying vec3 vNormalView;
varying vec3 vViewDir;

void main() {
  float rim = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
  float core = pow(rim, 1.75);
  if (core < 0.015) discard;
  vec3 col = vColor * (0.45 + 0.95 * core);
  gl_FragColor = vec4(col, core * 0.92);
  #include <logdepthbuf_fragment>
}
`;

const SMOKE_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vColor;
varying float vDist;

void main() {
  vUv = uv;
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(0.85);
  #endif
  vec4 worldCenter = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float scaleX = length(vec3(instanceMatrix[0][0], instanceMatrix[0][1], instanceMatrix[0][2]));
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 wp = worldCenter.xyz + (camRight * position.x + camUp * position.y) * scaleX;
  vDist = length(cameraPosition - wp);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const SMOKE_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 vUv;
varying vec3 vColor;
varying float vDist;

void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float r = length(c);
  if (r > 1.0) discard;
  float soft = pow(1.0 - r, 2.0);
  float nearFade = smoothstep(14.0, 42.0, vDist);
  float alpha = soft * 0.44 * nearFade;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(vColor, alpha);
  #include <logdepthbuf_fragment>
}
`;

const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);
const _col = new THREE.Color();

export class ParticleVFXSystem {
  private readonly particles: ParticleItem[] = [];
  private maxParticles: number;
  private cursor = 0;

  private readonly glowMesh: THREE.InstancedMesh;
  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly missileMesh: THREE.InstancedMesh;

  private activeParticleCount = 0;

  constructor(scene: THREE.Scene, maxParticles: number) {
    this.maxParticles = maxParticles;
    for (let i = 0; i < 2000; i++) {
      this.particles.push({
        active: false,
        isAdditive: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        scaleStart: 1,
        scaleEnd: 0,
        age: 0,
        maxAge: 1,
        gravity: 0,
        drag: 0,
        color: new THREE.Color('#ffffff'),
        stretchByVel: false,
        fixedStretchLen: 0,
      });
    }

    const glowGeo = new THREE.SphereGeometry(0.55, 10, 8);
    const glowMat = new THREE.ShaderMaterial({
      vertexShader: GLOW_VERT,
      fragmentShader: GLOW_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.glowMesh = new THREE.InstancedMesh(glowGeo, glowMat, 2000);
    this.glowMesh.frustumCulled = false;
    this.glowMesh.count = 0;
    this.glowMesh.renderOrder = 6;

    const smokeGeo = new THREE.PlaneGeometry(1.8, 1.8);
    const smokeMat = new THREE.ShaderMaterial({
      vertexShader: SMOKE_VERT,
      fragmentShader: SMOKE_FRAG,
      transparent: true,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, 2000);
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.count = 0;
    this.smokeMesh.renderOrder = 4;

    const mslGeo = new THREE.CylinderGeometry(0.18, 0.22, 3.8, 6);
    mslGeo.rotateX(Math.PI / 2);
    const mslMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.missileMesh = new THREE.InstancedMesh(mslGeo, mslMat, 96);
    this.missileMesh.frustumCulled = false;
    this.missileMesh.count = 0;

    scene.add(this.glowMesh, this.smokeMesh, this.missileMesh);
  }

  setBudget(maxParticles: number): void {
    this.maxParticles = Math.min(2000, Math.max(200, maxParticles));
  }

  getActiveCount(): number {
    return this.activeParticleCount;
  }

  spawnParticle(opts: {
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    color: string;
    scaleStart: number;
    scaleEnd: number;
    maxAge: number;
    isAdditive?: boolean;
    gravity?: number;
    drag?: number;
    stretchByVel?: boolean;
    fixedStretchLen?: number;
  }): void {
    const budget = this.maxParticles;
    const p = this.particles[this.cursor % budget];
    this.cursor = (this.cursor + 1) % budget;

    p.active = true;
    p.isAdditive = opts.isAdditive ?? false;
    p.pos.copy(opts.pos);
    p.vel.copy(opts.vel);
    p.scaleStart = opts.scaleStart;
    p.scaleEnd = opts.scaleEnd;
    p.age = 0;
    p.maxAge = opts.maxAge;
    p.gravity = opts.gravity ?? 0;
    p.drag = opts.drag ?? 0.5;
    p.color.set(opts.color);
    p.stretchByVel = opts.stretchByVel ?? false;
    p.fixedStretchLen = opts.fixedStretchLen ?? 0;
  }

  stepAndSync(
    dt: number,
    bullets: readonly BulletProjectile[],
    missiles: readonly MissileEntity[],
    flares: readonly FlareDecoy[]
  ): void {
    let glowCount = 0;
    let smokeCount = 0;
    let mslCount = 0;

    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p.active) continue;

      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }

      const t = p.age / p.maxAge;
      p.vel.y -= p.gravity * dt;
      p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.pos.addScaledVector(p.vel, dt);

      const s = THREE.MathUtils.lerp(p.scaleStart, p.scaleEnd, t);
      const fade = 1 - t * t;

      if (p.stretchByVel && p.vel.lengthSq() > 0.01) {
        _dir.copy(p.vel).normalize();
        _quat.setFromUnitVectors(_zAxis, _dir);
        const zLen = p.fixedStretchLen > 0 ? p.fixedStretchLen : s * 3.8;
        _scale.set(s, s, zLen);
      } else {
        _quat.identity();
        _scale.setScalar(s);
      }
      _mat4.compose(p.pos, _quat, _scale);

      if (p.isAdditive) {
        if (glowCount < 2000) {
          this.glowMesh.setMatrixAt(glowCount, _mat4);
          _col.copy(p.color).multiplyScalar(fade);
          this.glowMesh.setColorAt(glowCount, _col);
          glowCount++;
        }
      } else {
        if (smokeCount < 2000) {
          this.smokeMesh.setMatrixAt(smokeCount, _mat4);
          _col.copy(p.color).multiplyScalar(0.6 + 0.4 * fade);
          this.smokeMesh.setColorAt(smokeCount, _col);
          smokeCount++;
        }
      }
    }

    for (let i = 0; i < bullets.length && glowCount < 2000; i++) {
      const b = bullets[i];
      if (!b.active) continue;
      _dir.copy(b.velocity).normalize();
      _quat.setFromUnitVectors(_zAxis, _dir);
      _scale.set(0.45, 0.45, 9.5);
      _mat4.compose(b.position, _quat, _scale);
      this.glowMesh.setMatrixAt(glowCount, _mat4);
      _col.set(b.team === 'VANGUARD' ? '#ffe585' : '#ff5268');
      this.glowMesh.setColorAt(glowCount, _col);
      glowCount++;
    }

    for (let i = 0; i < flares.length; i++) {
      const f = flares[i];
      if (!f.active) continue;
      if (glowCount < 2000) {
        _quat.identity();
        _scale.set(2.4, 2.4, 2.4);
        _mat4.compose(f.position, _quat, _scale);
        this.glowMesh.setMatrixAt(glowCount, _mat4);
        _col.set('#fff0b3');
        this.glowMesh.setColorAt(glowCount, _col);
        glowCount++;
      }
      if (smokeCount < 2000) {
        _quat.identity();
        _scale.setScalar(1.8 + f.age * 1.4);
        _mat4.compose(f.position, _quat, _scale);
        this.smokeMesh.setMatrixAt(smokeCount, _mat4);
        _col.set('#d7e2ec');
        this.smokeMesh.setColorAt(smokeCount, _col);
        smokeCount++;
      }
    }

    for (let i = 0; i < missiles.length; i++) {
      const m = missiles[i];
      if (!m.active) continue;

      if (mslCount < 96) {
        _scale.set(1, 1, 1);
        _mat4.compose(m.position, m.quaternion, _scale);
        this.missileMesh.setMatrixAt(mslCount, _mat4);
        _col.set(m.team === 'VANGUARD' ? '#4be8ff' : '#ff4d6d');
        this.missileMesh.setColorAt(mslCount, _col);
        mslCount++;
      }

      if (glowCount < 2000) {
        _dir.copy(m.velocity).normalize();
        _pos.copy(m.position).addScaledVector(_dir, -2.5);
        _quat.setFromUnitVectors(_zAxis, _dir);
        _scale.set(0.9, 0.9, 5.2);
        _mat4.compose(_pos, _quat, _scale);
        this.glowMesh.setMatrixAt(glowCount, _mat4);
        _col.set('#ffaa3b');
        this.glowMesh.setColorAt(glowCount, _col);
        glowCount++;
      }

      if (m.age > 0.08) {
        this.spawnParticle({
          pos: m.position,
          vel: _up,
          color: '#dde6f0',
          scaleStart: 0.75,
          scaleEnd: 3.6,
          maxAge: 0.85,
          isAdditive: false,
          drag: 1.5,
        });
      }
    }

    this.glowMesh.count = glowCount;
    this.glowMesh.instanceMatrix.needsUpdate = true;
    if (this.glowMesh.instanceColor) this.glowMesh.instanceColor.needsUpdate = true;

    this.smokeMesh.count = smokeCount;
    this.smokeMesh.instanceMatrix.needsUpdate = true;
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;

    this.missileMesh.count = mslCount;
    this.missileMesh.instanceMatrix.needsUpdate = true;
    if (this.missileMesh.instanceColor) this.missileMesh.instanceColor.needsUpdate = true;

    this.activeParticleCount = glowCount + smokeCount + mslCount;
  }

  clear(): void {
    for (let i = 0; i < this.particles.length; i++) {
      this.particles[i].active = false;
    }
    this.glowMesh.count = 0;
    this.smokeMesh.count = 0;
    this.missileMesh.count = 0;
    this.activeParticleCount = 0;
  }

  dispose(): void {
    this.glowMesh.geometry.dispose();
    (this.glowMesh.material as THREE.Material).dispose();
    this.smokeMesh.geometry.dispose();
    (this.smokeMesh.material as THREE.Material).dispose();
    this.missileMesh.geometry.dispose();
    (this.missileMesh.material as THREE.Material).dispose();
  }
}
