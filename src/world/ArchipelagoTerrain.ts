import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  evaluateSpireHeight,
  getBaseIslandHeight,
  getTerrainNormal,
  TERRAIN_SPIRES,
} from './TerrainSampler.ts';

function createRockDetailTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 4200; i++) {
      const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      const y = (Math.sin(i * 78.233) * 19341.123) % 1;
      const px = Math.abs(x) * size;
      const py = Math.abs(y) * size;
      const shade = 92 + ((i * 37) % 72);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(px, py, 2 + (i % 4), 1 + (i % 3));
    }
    // Horizontal volcanic strata lines
    for (let y = 0; y < size; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? 'rgba(30,35,45,0.2)' : 'rgba(200,210,220,0.12)';
      ctx.fillRect(0, y, size, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(64, 64);
  tex.needsUpdate = true;
  return tex;
}

export interface TerrainHandle {
  mesh: THREE.Group;
  dispose: () => void;
}

function getBaseTerrainNormal(
  x: number,
  z: number,
  out: { x: number; y: number; z: number }
): void {
  const eps = 8.0;
  const hL = getBaseIslandHeight(x - eps, z);
  const hR = getBaseIslandHeight(x + eps, z);
  const hD = getBaseIslandHeight(x, z - eps);
  const hU = getBaseIslandHeight(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  out.x = nx / len;
  out.y = ny / len;
  out.z = nz / len;
}

function buildSculptedSpiresGeometry(): THREE.BufferGeometry | null {
  const spireGeos: THREE.BufferGeometry[] = [];
  const colCliff = new THREE.Color('#343c48');
  const colStrata = new THREE.Color('#5a544e');
  const colPeak = new THREE.Color('#97a2b0');
  const colTmp = new THREE.Color();
  const nTmp = { x: 0, y: 1, z: 0 };

  const radSegs = 32;
  const heightSegs = 14;

  for (const sp of TERRAIN_SPIRES) {
    // Polar radial skirt disc subdivided into concentric rings for crisp basalt fluting
    const geo = new THREE.PlaneGeometry(2, 2, radSegs, heightSegs);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    for (let j = 0; j <= heightSegs; j++) {
      const vFrac = j / heightSegs; // 0 = outer base, 1 = peak apex
      const rFrac = 1.0 - vFrac;
      for (let i = 0; i <= radSegs; i++) {
        const idx = j * (radSegs + 1) + i;
        const ang = (i / radSegs) * Math.PI * 2;
        const fluteMax = sp.radius * (0.78 + 0.22 * Math.cos(5 * ang + sp.seed + rFrac * sp.radius * 0.012));
        const r = Math.max(0.5, rFrac * fluteMax * 1.06);
        const wx = sp.x + Math.cos(ang) * r;
        const wz = sp.z + Math.sin(ang) * r;
        const wy = Math.max(-22, evaluateSpireHeight(sp, wx, wz));

        pos.setXYZ(idx, wx, wy, wz);
        uv.setXY(idx, (i / radSegs) * 2.0, wy * 0.008);

        const strata = 0.5 + 0.5 * Math.sin(wy * 0.16 + wx * 0.005);
        colTmp.copy(colCliff).lerp(colStrata, strata * 0.72);
        if (wy > 280) {
          colTmp.lerp(colPeak, Math.min(1, (wy - 280) / 340) * 0.85);
        }
        colors[idx * 3] = colTmp.r;
        colors[idx * 3 + 1] = colTmp.g;
        colors[idx * 3 + 2] = colTmp.b;
      }
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const nAttr = geo.attributes.normal as THREE.BufferAttribute;
    for (let k = 0; k < pos.count; k++) {
      getTerrainNormal(pos.getX(k), pos.getZ(k), nTmp);
      const nx = nAttr.getX(k) * 0.5 + nTmp.x * 0.5;
      const ny = Math.abs(nAttr.getY(k) * 0.5 + nTmp.y * 0.5);
      const nz = nAttr.getZ(k) * 0.5 + nTmp.z * 0.5;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nAttr.setXYZ(k, nx / nLen, ny / nLen, nz / nLen);
    }
    spireGeos.push(geo.index ? geo.toNonIndexed() : geo);
  }

  const merged = mergeGeometries(spireGeos, false);
  for (const g of spireGeos) g.dispose();
  return merged;
}

export function createArchipelagoTerrain(segments: number): TerrainHandle {
  const size = 11400;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const count = pos.count;
  const colors = new Float32Array(count * 3);

  const tmpN = { x: 0, y: 1, z: 0 };
  const colSand = new THREE.Color('#7d7b6b');
  const colShore = new THREE.Color('#3b484d');
  const colCliff = new THREE.Color('#323a46');
  const colStrata = new THREE.Color('#5a544e');
  const colGrass = new THREE.Color('#3b5944');
  const colPeak = new THREE.Color('#8e97a3');
  const colTmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getBaseIslandHeight(x, z);
    pos.setY(i, y);

    getBaseTerrainNormal(x, z, tmpN);
    norm.setXYZ(i, tmpN.x, tmpN.y, tmpN.z);

    const slope = 1 - tmpN.y;
    const strataWave = 0.5 + 0.5 * Math.sin(y * 0.18 + x * 0.005);

    if (y < -1) {
      colTmp.copy(colShore).lerp(colSand, 0.45);
    } else if (y < 18) {
      const t = Math.max(0, (y + 1) / 19);
      colTmp.copy(colSand).lerp(colCliff, t * 0.7);
    } else {
      colTmp.copy(colCliff).lerp(colStrata, strataWave * 0.72);
      if (slope < 0.34 && y < 310) {
        const mossBlend = (1 - slope / 0.34) * (1 - Math.max(0, (y - 170) / 140));
        colTmp.lerp(colGrass, mossBlend * 0.88);
      }
      if (y > 260) {
        const peakBlend = Math.min(1, (y - 260) / 340);
        colTmp.lerp(colPeak, peakBlend * 0.82);
      }
    }

    colors[i * 3] = colTmp.r;
    colors[i * 3 + 1] = colTmp.g;
    colors[i * 3 + 2] = colTmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeBoundingSphere();

  const detailTex = createRockDetailTexture();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.05,
    bumpMap: detailTex,
    bumpScale: 3.4,
  });

  const group = new THREE.Group();
  group.name = 'ArchipelagoTerrain';

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'ArchipelagoBaseIslands';
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  group.add(mesh);

  const spiresGeo = buildSculptedSpiresGeometry();
  if (spiresGeo) {
    const spiresMesh = new THREE.Mesh(spiresGeo, material);
    spiresMesh.name = 'BasaltSpires';
    spiresMesh.receiveShadow = true;
    spiresMesh.castShadow = false;
    group.add(spiresMesh);
  }

  return {
    mesh: group,
    dispose(): void {
      geo.dispose();
      spiresGeo?.dispose();
      detailTex.dispose();
      material.dispose();
    },
  };
}
