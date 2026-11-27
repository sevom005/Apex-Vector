import * as THREE from 'three';

export const DEFAULT_SUN_DIRECTION = new THREE.Vector3(0.56, 0.36, -0.74).normalize();

const SKY_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

varying vec3 vWorldDir;

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldDir = normalize(position);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
  #include <logdepthbuf_vertex>
}
`;

const SKY_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform vec3 uSunDir;
uniform float uTime;
varying vec3 vWorldDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise2(p);
    p = p * 2.07 + vec2(13.1, 7.7);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 dir = normalize(vWorldDir);
  float elev = clamp(dir.y, -0.25, 1.0);
  float up = clamp(dir.y, 0.0, 1.0);

  vec3 zenithCol = vec3(0.032, 0.105, 0.255);
  vec3 midSkyCol = vec3(0.145, 0.420, 0.675);
  vec3 horizonCol = vec3(0.580, 0.785, 0.905);
  vec3 nadirCol = vec3(0.025, 0.085, 0.165);

  vec3 sky = mix(horizonCol, midSkyCol, pow(up, 0.42));
  sky = mix(sky, zenithCol, pow(up, 1.15));

  if (elev < 0.0) {
    sky = mix(horizonCol, nadirCol, clamp(-elev * 5.0, 0.0, 1.0));
  }

  // Mie scattering & warm horizon glow toward sun
  float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
  float horizonFactor = pow(1.0 - abs(elev), 4.0);
  vec3 warmGlow = vec3(1.0, 0.73, 0.48);
  sky += warmGlow * pow(sunDot, 3.0) * (0.28 + 0.42 * horizonFactor);

  // Subtle high-altitude cirrus wisps
  if (dir.y > 0.03) {
    vec2 skyUv = dir.xz / (dir.y + 0.18) * 1.45 + vec2(uTime * 0.004, uTime * 0.002);
    float cirrus = fbm(skyUv * vec2(1.4, 2.8));
    float mask = smoothstep(0.54, 0.84, cirrus) * smoothstep(0.03, 0.24, dir.y) * (1.0 - smoothstep(0.55, 0.95, dir.y));
    vec3 cirrusCol = mix(vec3(0.84, 0.91, 0.98), vec3(1.0, 0.89, 0.74), pow(sunDot, 2.0));
    sky = mix(sky, cirrusCol, mask * 0.34);
  }

  // Sun corona & disc
  float corona = pow(sunDot, 36.0) * 0.65 + pow(sunDot, 190.0) * 1.45;
  float disc = smoothstep(0.99935, 0.99975, sunDot);
  sky += vec3(1.0, 0.93, 0.80) * corona + vec3(1.4, 1.32, 1.18) * disc;

  // Horizon haze band
  float hazeBand = exp(-abs(dir.y) * 18.0);
  vec3 hazeColor = mix(vec3(0.62, 0.81, 0.91), vec3(0.95, 0.82, 0.68), pow(sunDot, 2.0) * 0.65);
  sky = mix(sky, hazeColor, hazeBand * 0.45);

  gl_FragColor = vec4(sky, 1.0);
  #include <logdepthbuf_fragment>
}
`;

export interface SkyDomeHandle {
  mesh: THREE.Mesh;
  sunDirection: THREE.Vector3;
  update: (timeSeconds: number, followPos?: THREE.Vector3) => void;
  dispose: () => void;
}

export function createAtmosphereSkyDome(sunDir = DEFAULT_SUN_DIRECTION): SkyDomeHandle {
  const normalizedSun = sunDir.clone().normalize();
  const geometry = new THREE.SphereGeometry(22000, 48, 32);
  const material = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: normalizedSun },
      uTime: { value: 0 },
    },
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'AtmosphereSkyDome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

  return {
    mesh,
    sunDirection: normalizedSun,
    update(timeSeconds: number, followPos?: THREE.Vector3): void {
      material.uniforms.uTime.value = timeSeconds;
      if (followPos) {
        mesh.position.set(followPos.x, 0, followPos.z);
      }
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
