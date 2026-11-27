export interface CloudBank {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  density: number;
}

export const CLOUD_BANKS: readonly CloudBank[] = [
  { x: 0, y: 980, z: 0, rx: 820, ry: 220, rz: 740, density: 0.92 },
  { x: 1850, y: 840, z: -1650, rx: 950, ry: 250, rz: 820, density: 0.95 },
  { x: -1950, y: 1120, z: -1450, rx: 980, ry: 260, rz: 860, density: 0.94 },
  { x: 1750, y: 1180, z: 1900, rx: 880, ry: 230, rz: 920, density: 0.90 },
  { x: -1820, y: 860, z: 1780, rx: 910, ry: 240, rz: 790, density: 0.94 },
  { x: 0, y: 1320, z: -2900, rx: 1100, ry: 280, rz: 850, density: 0.92 },
  { x: 0, y: 1260, z: 2950, rx: 1050, ry: 270, rz: 880, density: 0.91 },
  { x: 3250, y: 960, z: 240, rx: 940, ry: 240, rz: 1020, density: 0.93 },
  { x: -3350, y: 1040, z: -260, rx: 960, ry: 250, rz: 980, density: 0.93 },
  { x: 3800, y: 1420, z: -3400, rx: 1080, ry: 260, rz: 920, density: 0.88 },
  { x: -3750, y: 1380, z: -3200, rx: 1040, ry: 270, rz: 940, density: 0.89 },
  { x: 3650, y: 1220, z: 3600, rx: 1020, ry: 260, rz: 950, density: 0.89 },
  { x: -3600, y: 1290, z: 3500, rx: 1060, ry: 260, rz: 960, density: 0.90 },
  { x: 1150, y: 690, z: -450, rx: 620, ry: 175, rz: 580, density: 0.85 },
  { x: -1100, y: 720, z: 480, rx: 640, ry: 185, rz: 600, density: 0.86 },
  { x: 0, y: 1620, z: 0, rx: 1150, ry: 240, rz: 1150, density: 0.80 },
];

export function getCloudDensity(x: number, y: number, z: number): number {
  let maxDensity = 0;
  for (let i = 0; i < CLOUD_BANKS.length; i++) {
    const b = CLOUD_BANKS[i];
    const dy = (y - b.y) / b.ry;
    if (Math.abs(dy) >= 1.15) continue;
    const dx = (x - b.x) / b.rx;
    const dz = (z - b.z) / b.rz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < 1.0) {
      // Smooth cubic falloff inside storm ellipsoid
      const t = 1 - d2;
      const val = t * t * b.density;
      if (val > maxDensity) maxDensity = val;
    }
  }
  return maxDensity;
}
