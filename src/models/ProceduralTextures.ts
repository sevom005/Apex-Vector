import * as THREE from 'three';

export interface AirframeTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  return [canvas, ctx];
}

export function createAirframeTextures(
  baseColor: string,
  secondaryColor: string,
  accentColor: string
): AirframeTextureSet {
  const size = 512;
  const [albedoCanvas, aCtx] = makeCanvas(size);
  const [roughCanvas, rCtx] = makeCanvas(size);
  const [, hCtx] = makeCanvas(size);

  // Base composite hull fill
  aCtx.fillStyle = baseColor;
  aCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#9e9e9e'; // ~0.62 roughness
  rCtx.fillRect(0, 0, size, size);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  // Subtle chamfered stealth panel blocks (avoids graph-paper grid tiling on wings)
  const panels = [
    [0, 0, 256, 256],
    [256, 0, 256, 170],
    [256, 170, 256, 342],
    [0, 256, 190, 256],
    [190, 256, 322, 256],
  ];
  for (let i = 0; i < panels.length; i++) {
    const [x, y, w, h] = panels[i];
    if (i % 2 === 1) {
      aCtx.fillStyle = secondaryColor;
      aCtx.globalAlpha = 0.36;
      aCtx.fillRect(x + 3, y + 3, w - 6, h - 6);
      aCtx.globalAlpha = 1;
      rCtx.fillStyle = '#848484';
      rCtx.fillRect(x + 3, y + 3, w - 6, h - 6);
    }
    aCtx.strokeStyle = 'rgba(8, 14, 24, 0.22)';
    aCtx.lineWidth = 1.5;
    aCtx.strokeRect(x + 1, y + 1, w - 2, h - 2);

    hCtx.strokeStyle = '#525252';
    hCtx.lineWidth = 2;
    hCtx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  }

  // Sparse composite access hatch seams (non-grid)
  aCtx.strokeStyle = 'rgba(10, 16, 26, 0.14)';
  aCtx.lineWidth = 1;
  hCtx.strokeStyle = '#646464';
  hCtx.lineWidth = 1;
  for (const gx of [128, 384]) {
    aCtx.beginPath();
    aCtx.moveTo(gx, 24);
    aCtx.lineTo(gx, size - 24);
    aCtx.stroke();

    hCtx.beginPath();
    hCtx.moveTo(gx, 24);
    hCtx.lineTo(gx, size - 24);
    hCtx.stroke();
  }

  // Airflow weathering streaks
  for (let i = 0; i < 110; i++) {
    const sx = (i * 73) % size;
    const sy = (i * 137) % size;
    aCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.035)';
    aCtx.fillRect(sx, sy, 2, 34 + (i % 45));
  }

  // Subtle tactical micro-stencil mark
  aCtx.fillStyle = accentColor;
  aCtx.globalAlpha = 0.22;
  aCtx.fillRect(28, 428, 64, 5);
  aCtx.globalAlpha = 1.0;

  // Convert height canvas to tangent-space normal map
  const [normCanvas, nCtx] = makeCanvas(size);
  const hData = hCtx.getImageData(0, 0, size, size).data;
  const nImg = nCtx.createImageData(size, size);
  const strength = 2.4;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;

      const hL = hData[(y * size + xm) * 4] / 255;
      const hR = hData[(y * size + xp) * 4] / 255;
      const hU = hData[(ym * size + x) * 4] / 255;
      const hD = hData[(yp * size + x) * 4] / 255;

      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz) || 1;

      const idx = (y * size + x) * 4;
      nImg.data[idx] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(0.22, 0.22);

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(0.22, 0.22);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(0.22, 0.22);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose(): void {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

export function createCarrierDeckTexture(): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size);

  ctx.fillStyle = '#151922';
  ctx.fillRect(0, 0, size, size);

  // Armored deck plating grid
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  for (let i = 0; i < size; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Runway centerline dashes
  ctx.fillStyle = '#d9e3ef';
  for (let y = 16; y < size; y += 48) {
    ctx.fillRect(size * 0.5 - 5, y, 10, 26);
  }

  // Warning border stripes
  ctx.fillStyle = '#ff9f2e';
  ctx.fillRect(14, 0, 7, size);
  ctx.fillRect(size - 21, 0, 7, size);

  // Crimson Obsidian deck stripes
  ctx.fillStyle = '#ff3d5a';
  ctx.fillRect(42, 0, 4, size);
  ctx.fillRect(size - 46, 0, 4, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createCarrierHullTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  ctx.fillStyle = '#2d3748';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 32) {
    for (let x = 0; x < size; x += 64) {
      ctx.fillStyle = ((x + y) / 32) % 2 === 0 ? '#364256' : '#283141';
      ctx.fillRect(x + 2, y + 2, 60, 28);
    }
  }
  ctx.strokeStyle = 'rgba(10,16,24,0.45)';
  ctx.lineWidth = 1.5;
  for (let y = 0; y < size; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}
