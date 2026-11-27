import * as THREE from 'three';
import { WORLD_CONSTANTS } from '../core/JetSpecs.ts';
import { getTerrainHeight } from './TerrainSampler.ts';

const OCEAN_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

uniform float uTime;
varying vec3 vWorldPos;
varying float vWaveHeight;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float distFade = 1.0 - smoothstep(1800.0, 7500.0, length(wp.xz));
  float swell1 = sin(wp.x * 0.022 + uTime * 1.15) * cos(wp.z * 0.018 + uTime * 0.85);
  float swell2 = sin((wp.x + wp.z) * 0.041 - uTime * 1.45);
  float h = (swell1 * 1.15 + swell2 * 0.55) * distFade;
  wp.y += h;
  vWorldPos = wp.xyz;
  vWaveHeight = h;
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}
`;

const OCEAN_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform float uTime;
uniform vec3 uSunDir;
uniform sampler2D uHeightMap;
uniform float uWorldSize;

varying vec3 vWorldPos;
varying float vWaveHeight;

vec3 computeWaveNormal(vec2 p, float dist) {
  float fade1 = 1.0 - smoothstep(1800.0, 7200.0, dist);
  float fade2 = 1.0 - smoothstep(1000.0, 4200.0, dist);
  float fade3 = 1.0 - smoothstep(450.0, 2000.0, dist);
  float fade4 = 1.0 - smoothstep(180.0, 900.0, dist);

  vec2 d1 = vec2(0.848, 0.530);
  vec2 d2 = vec2(-0.545, 0.838);
  vec2 d3 = vec2(0.309, -0.951);
  vec2 d4 = vec2(-0.927, -0.375);

  // Subtle balanced multi-directional ocean swells (zero zebra striping or moire)
  vec2 grad = vec2(0.0);
  grad += d1 * (cos(dot(p, d1) * 0.036 + uTime * 1.15) * 0.018 * fade1);
  grad += d2 * (cos(dot(p, d2) * 0.089 + uTime * 1.75) * 0.024 * fade2);
  grad += d3 * (cos(dot(p, d3) * 0.215 + uTime * 2.35) * 0.022 * fade3);
  grad += d4 * (cos(dot(p, d4) * 0.460 + uTime * 3.05) * 0.016 * fade4);

  return normalize(vec3(-grad.x, 1.0, -grad.y));
}

void main() {
  vec2 mapUv = (vWorldPos.xz / uWorldSize) + 0.5;
  float encodedH = texture2D(uHeightMap, clamp(mapUv, 0.001, 0.999)).r;
  float terrainH = encodedH * 70.0 - 35.0;
  float waterDepth = max(0.0, -terrainH);

  vec3 viewVec = cameraPosition - vWorldPos;
  float dist = length(viewVec);
  vec3 V = viewVec / max(dist, 0.001);
  vec3 L = normalize(uSunDir);
  vec3 N = computeWaveNormal(vWorldPos.xz, dist);

  // Fresnel sky reflection
  float ndotv = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = 0.03 + 0.97 * pow(1.0 - ndotv, 4.5);

  vec3 deepWater = vec3(0.015, 0.095, 0.195);
  vec3 shallowWater = vec3(0.055, 0.365, 0.435);
  float shallowFactor = 1.0 - smoothstep(0.5, 24.0, waterDepth);
  vec3 waterBody = mix(deepWater, shallowWater, shallowFactor);

  vec3 R = reflect(-V, N);
  float skyElev = clamp(R.y, 0.0, 1.0);
  vec3 skyRefl = mix(vec3(0.58, 0.785, 0.905), vec3(0.07, 0.24, 0.48), pow(skyElev, 0.55));
  float sunGlint = pow(max(dot(R, L), 0.0), 220.0) * 2.8 + pow(max(dot(R, L), 0.0), 28.0) * 0.34;

  vec3 color = mix(waterBody, skyRefl, fresnel * 0.85);
  color += vec3(1.0, 0.92, 0.78) * sunGlint;

  // Animated shoreline breaker foam (distance-faded to prevent distant quantization banding)
  float shoreFade = 1.0 - smoothstep(1800.0, 5200.0, dist);
  if (waterDepth < 8.5 && shoreFade > 0.01) {
    float shorePulse = sin(waterDepth * 2.1 - uTime * 3.2 + sin(vWorldPos.x * 0.025) * 1.6);
    float shoreFoam = (1.0 - smoothstep(0.2, 6.2, waterDepth)) * smoothstep(-0.15, 0.65, shorePulse);
    float innerEdge = 1.0 - smoothstep(0.0, 1.8, waterDepth);
    color = mix(color, vec3(0.86, 0.94, 0.98), clamp((shoreFoam * 0.65 + innerEdge * 0.75) * shoreFade, 0.0, 1.0));
  }

  // Horizon aerial perspective fade reaching 1.0 smoothly before ocean perimeter while keeping deep ocean below rich
  float fogFactor = smoothstep(3200.0, 9600.0, dist);
  fogFactor = pow(fogFactor, 0.9);
  vec3 hazeCol = mix(vec3(0.580, 0.785, 0.905), vec3(0.95, 0.82, 0.68), pow(max(dot(-V, L), 0.0), 3.0) * 0.42);
  color = mix(color, hazeCol, clamp(fogFactor, 0.0, 1.0));

  gl_FragColor = vec4(color, 1.0);
  #include <logdepthbuf_fragment>
}
`;

let cachedHeightBytes: Uint8Array | null = null;

function bakeHeightDataTexture(): THREE.DataTexture {
  const res = 1024;
  if (!cachedHeightBytes) {
    const data = new Uint8Array(res * res * 4);
    const worldSize = WORLD_CONSTANTS.OCEAN_SIZE;
    for (let iy = 0; iy < res; iy++) {
      const vz = ((iy + 0.5) / res - 0.5) * worldSize;
      for (let ix = 0; ix < res; ix++) {
        const vx = ((ix + 0.5) / res - 0.5) * worldSize;
        const h = getTerrainHeight(vx, vz);
        // Map [-35, +35] -> [0, 255] for smooth shallow shoreline depth resolution
        const norm = Math.max(0, Math.min(1, (h + 35) / 70));
        const byteVal = Math.round(norm * 255);
        const idx = (iy * res + ix) * 4;
        data[idx] = byteVal;
        data[idx + 1] = byteVal;
        data[idx + 2] = byteVal;
        data[idx + 3] = 255;
      }
    }
    cachedHeightBytes = data;
  }
  const tex = new THREE.DataTexture(cachedHeightBytes, res, res, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export interface OceanHandle {
  mesh: THREE.Mesh;
  update: (timeSeconds: number) => void;
  dispose: () => void;
}

export function createOceanSurface(segments: number, sunDir: THREE.Vector3): OceanHandle {
  const size = WORLD_CONSTANTS.OCEAN_SIZE;
  const geo = new THREE.PlaneGeometry(size + 8000, size + 8000, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const heightTex = bakeHeightDataTexture();
  const mat = new THREE.ShaderMaterial({
    vertexShader: OCEAN_VERT,
    fragmentShader: OCEAN_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone().normalize() },
      uHeightMap: { value: heightTex },
      uWorldSize: { value: size },
    },
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'OceanSurface';
  mesh.position.y = 0;
  mesh.receiveShadow = false;

  return {
    mesh,
    update(timeSeconds: number): void {
      mat.uniforms.uTime.value = timeSeconds;
    },
    dispose(): void {
      geo.dispose();
      heightTex.dispose();
      mat.dispose();
    },
  };
}
