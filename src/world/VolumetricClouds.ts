import * as THREE from 'three';
import { CLOUD_BANKS } from './CloudField.ts';

const CLOUD_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

attribute vec4 aCloudParams; // xyz = worldCenter, w = size
attribute float aSeed;

varying vec2 vUv;
varying float vSeed;
varying float vSunDot;
varying float vDist;
varying float vRelY;

uniform vec3 uSunDir;

void main() {
  vUv = uv;
  vSeed = aSeed;

  vec3 center = aCloudParams.xyz;
  float size = aCloudParams.w;

  // Camera-facing billboard basis extracted from viewMatrix
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);

  vec3 worldPos = center + (camRight * position.x + camUp * position.y) * size;
  vec3 toCam = normalize(cameraPosition - center);
  vDist = length(cameraPosition - center);
  vSunDot = dot(-toCam, normalize(uSunDir));
  vRelY = position.y;

  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const CLOUD_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

varying vec2 vUv;
varying float vSeed;
varying float vSunDot;
varying float vDist;
varying float vRelY;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.2);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float r = length(c);
  if (r > 1.0) discard;

  float n = noise2(c * 2.6 + vec2(vSeed * 13.7, vSeed * 5.3)) * 0.55 +
            noise2(c * 5.2 - vec2(vSeed * 3.1, vSeed * 9.2)) * 0.30;
  float radial = smoothstep(1.0, 0.18, r + (n - 0.45) * 0.42);

  // Near-camera soft fade so flying straight through clouds is silky mist, not hard popping
  float nearFade = smoothstep(35.0, 180.0, vDist);
  float farFade = 1.0 - smoothstep(6200.0, 9500.0, vDist);
  float alpha = radial * 0.42 * nearFade * farFade;
  if (alpha < 0.01) discard;

  // Lit tops vs cool storm-blue underbellies + silver lining forward scatter
  float topShade = clamp(0.5 + vRelY * 0.75 + (n - 0.4) * 0.3, 0.0, 1.0);
  vec3 shadowCol = vec3(0.32, 0.44, 0.58);
  vec3 litCol = vec3(0.93, 0.96, 1.0);
  float silverLining = pow(max(vSunDot, 0.0), 5.0) * (1.0 - radial * 0.55) * 0.55;
  vec3 col = mix(shadowCol, litCol, topShade) + vec3(1.0, 0.92, 0.80) * silverLining;

  gl_FragColor = vec4(col, alpha);
  #include <logdepthbuf_fragment>
}
`;

export interface CloudsHandle {
  mesh: THREE.InstancedMesh;
  dispose: () => void;
}

export function createVolumetricClouds(puffCount: number, sunDir: THREE.Vector3): CloudsHandle {
  const geo = new THREE.PlaneGeometry(1, 1);

  const params = new Float32Array(puffCount * 4);
  const seeds = new Float32Array(puffCount);

  let s = 1337;
  const rand = (): number => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  for (let i = 0; i < puffCount; i++) {
    const bank = CLOUD_BANKS[i % CLOUD_BANKS.length];
    const u = (rand() * 2 - 1) * 0.82;
    const v = (rand() * 2 - 1) * 0.65;
    const w = (rand() * 2 - 1) * 0.82;

    params[i * 4] = bank.x + u * bank.rx * 0.78;
    params[i * 4 + 1] = bank.y + v * bank.ry * 0.65;
    params[i * 4 + 2] = bank.z + w * bank.rz * 0.78;
    params[i * 4 + 3] = 280 + rand() * 340;
    seeds[i] = rand() * 100;
  }

  geo.setAttribute('aCloudParams', new THREE.InstancedBufferAttribute(params, 4));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));

  const mat = new THREE.ShaderMaterial({
    vertexShader: CLOUD_VERT,
    fragmentShader: CLOUD_FRAG,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
    },
  });

  const mesh = new THREE.InstancedMesh(geo, mat, puffCount);
  mesh.name = 'VolumetricStormClouds';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;

  return {
    mesh,
    dispose(): void {
      geo.dispose();
      mat.dispose();
    },
  };
}
