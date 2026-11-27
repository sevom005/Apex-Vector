export interface SpireDef {
  x: number;
  z: number;
  radius: number;
  height: number;
  seed: number;
}

export const TERRAIN_SPIRES: readonly SpireDef[] = [
  { x: 1450, z: -1350, radius: 220, height: 690, seed: 1.1 },
  { x: -1580, z: -1280, radius: 240, height: 640, seed: 2.3 },
  { x: 1520, z: 1480, radius: 210, height: 610, seed: 3.7 },
  { x: -1460, z: 1560, radius: 250, height: 730, seed: 4.5 },
  { x: 740, z: -720, radius: 135, height: 520, seed: 5.2 },
  { x: -780, z: 690, radius: 145, height: 545, seed: 6.8 },
  { x: 3400, z: -2600, radius: 320, height: 660, seed: 7.4 },
  { x: -3550, z: -2400, radius: 340, height: 680, seed: 8.9 },
  { x: 3150, z: 3200, radius: 300, height: 620, seed: 9.6 },
  { x: -3250, z: 3150, radius: 350, height: 710, seed: 10.4 },
  { x: 0, z: -4250, radius: 280, height: 590, seed: 11.2 },
  { x: 0, z: 4350, radius: 290, height: 610, seed: 12.7 },
];

interface IslandDef {
  x: number;
  z: number;
  rx: number;
  rz: number;
  peak: number;
  angle: number;
}

const OUTER_ISLANDS: readonly IslandDef[] = [
  { x: 3500, z: -2700, rx: 1350, rz: 980, peak: 420, angle: 0.45 },
  { x: -3650, z: -2350, rx: 1450, rz: 1050, peak: 445, angle: -0.6 },
  { x: 3200, z: 3250, rx: 1280, rz: 1120, peak: 410, angle: 0.9 },
  { x: -3350, z: 3150, rx: 1420, rz: 1080, peak: 465, angle: -0.35 },
  { x: 0, z: -4350, rx: 1250, rz: 820, peak: 380, angle: 0.15 },
  { x: 0, z: 4450, rx: 1320, rz: 860, peak: 395, angle: -0.2 },
  { x: 4850, z: 260, rx: 1050, rz: 1450, peak: 365, angle: 0.25 },
  { x: -4900, z: -180, rx: 1080, rz: 1380, peak: 355, angle: -0.2 },
];

function fract(v: number): number {
  return v - Math.floor(v);
}

function hash2(ix: number, iz: number): number {
  return fract(Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123);
}

function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function ridgedFbm(x: number, z: number): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  for (let i = 0; i < 5; i++) {
    const n = valueNoise(x * freq, z * freq);
    const ridge = 1 - Math.abs(n * 2 - 1);
    sum += ridge * ridge * amp;
    freq *= 2.15;
    amp *= 0.5;
  }
  return sum;
}

export function evaluateSpireHeight(sp: SpireDef, x: number, z: number): number {
  const dx = x - sp.x;
  const dz = z - sp.z;
  const d = Math.hypot(dx, dz);
  if (d >= sp.radius * 1.45) return -32;
  const ang = Math.atan2(dz, dx);
  const basaltFluting = 0.78 + 0.22 * Math.cos(5 * ang + sp.seed + d * 0.012);
  const normD = d / (sp.radius * basaltFluting);
  if (normD >= 1.0) return -32;
  const profile = Math.pow(1 - normD, 1.32);
  const crag = 0.82 + 0.3 * ridgedFbm(x * 0.009 + sp.seed, z * 0.009);
  return -14 + (sp.height + 14) * profile * crag;
}

export function getBaseIslandHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const theta = Math.atan2(z, x);

  // Base deep ocean floor
  let h = -28;

  // 1. Central Canyon Ring (r ~ 1350..2250m) with 4 navigable canyon passes at 0, 90, 180, 270 deg
  const ringDist = Math.abs(r - 1780) / 580;
  if (ringDist < 1.35) {
    const ringFalloff = Math.max(0, 1 - ringDist * ringDist);
    const passMod = Math.pow(Math.abs(Math.sin(2 * theta)), 0.72);
    const detail = ridgedFbm(x * 0.0017 + 4.1, z * 0.0017 - 2.7);
    const crag = valueNoise(x * 0.006, z * 0.006) * 48;
    const canyonHeight = -18 + (122 + 325 * detail + crag) * ringFalloff * (0.14 + 0.86 * passMod);
    h = Math.max(h, canyonHeight);
  }

  // 2. Central Citadel Atoll (subtle reef & low island center, safe fly-through gap)
  if (r < 560) {
    const centerFalloff = Math.max(0, 1 - (r / 560) ** 2);
    const detail = ridgedFbm(x * 0.0032, z * 0.0032);
    h = Math.max(h, -18 + centerFalloff * (108 + 160 * detail));
  }

  // 3. Outer Volcanic Islands
  for (let i = 0; i < OUTER_ISLANDS.length; i++) {
    const isl = OUTER_ISLANDS[i];
    const dx = x - isl.x;
    const dz = z - isl.z;
    const c = Math.cos(isl.angle);
    const s = Math.sin(isl.angle);
    const lx = (dx * c - dz * s) / isl.rx;
    const lz = (dx * s + dz * c) / isl.rz;
    const d2 = lx * lx + lz * lz;
    if (d2 < 1.45) {
      const falloff = Math.max(0, 1 - d2);
      const ridge = ridgedFbm(x * 0.0015 + i * 3.1, z * 0.0015 - i * 1.9);
      const islandH = -18 + Math.pow(falloff, 0.85) * (140 + isl.peak * ridge);
      if (islandH > h) h = islandH;
    }
  }

  // Taper down outside combat arena perimeter
  if (r > 6400) {
    const fade = Math.max(0, 1 - (r - 6400) / 1200);
    h = -28 + (h + 28) * fade;
  }

  // Steepen shoreline band [-6..+5] slightly so coarse mesh triangles do not show wave-cut sawteeth
  if (h > -10 && h < 6) {
    const t = (h + 10) / 16;
    const s = t * t * (3 - 2 * t);
    h = -10 + s * 16;
  }

  return h;
}

export function getTerrainHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  let h = getBaseIslandHeight(x, z);

  // 4. Jagged Basalt Rock Spires
  for (let i = 0; i < TERRAIN_SPIRES.length; i++) {
    const spireH = evaluateSpireHeight(TERRAIN_SPIRES[i], x, z);
    if (spireH > h) h = spireH;
  }

  if (r > 6600) {
    const fade = Math.max(0, 1 - (r - 6600) / 1400);
    h = -28 + (h + 28) * fade;
  }

  return h;
}

export function getTerrainNormal(
  x: number,
  z: number,
  out: { x: number; y: number; z: number } = { x: 0, y: 1, z: 0 }
): { x: number; y: number; z: number } {
  const eps = 6.0;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);

  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  out.x = nx / len;
  out.y = ny / len;
  out.z = nz / len;
  return out;
}
