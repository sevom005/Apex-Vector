import * as THREE from 'three';

export function createAerofoilMesh(
  points: Array<[number, number]>,
  thickness: number,
  material: THREE.Material,
  bevelSize = 0.12
): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.45,
    bevelSize,
    bevelSegments: 2,
  });
  // Map shape (X, Y) + depth (Z) -> (X, Y=up, -Z=forward)
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createVerticalFinMesh(
  points: Array<[number, number]>, // [aft(+Z), up(+Y)]
  thickness: number,
  material: THREE.Material
): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.4,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thickness * 0.5);
  // Rotate -PI/2 around Y so shape X (+aft) -> +Z (aft), shape Y -> +Y (up), depth Z -> +X
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createMachVaporCone(): THREE.Mesh {
  const geo = new THREE.ConeGeometry(3.8, 5.4, 28, 1, true);
  // Tip forward (-Z), wide skirt aft (+Z)
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uOpacity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        // vUv.y: 0 at wide rear rim, 1 at sharp forward tip
        float axialFade = smoothstep(0.0, 0.48, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(vViewPos);
        float edge = 1.0 - abs(dot(N, V));
        float soft = pow(clamp(1.0 - edge * 0.65, 0.0, 1.0), 1.4);
        float alpha = axialFade * soft * uOpacity;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(0.92, 0.97, 1.0, alpha);
        #include <logdepthbuf_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0.1, 1.2);
  mesh.visible = false;
  return mesh;
}

export function buildAfterburnerAssembly(
  accentHex: string,
  rectangular: boolean,
  sharedDarkMat?: THREE.Material,
  sharedGlowMat?: THREE.Material,
  includeDiamond = true
): {
  pivot: THREE.Group;
  plume: THREE.Mesh;
  diamond: THREE.Mesh | null;
} {
  const pivot = new THREE.Group();

  // Outer nozzle collar
  const nozzleGeo = rectangular
    ? new THREE.BoxGeometry(1.05, 0.58, 1.1)
    : new THREE.CylinderGeometry(0.46, 0.54, 1.05, 14, 1, true);
  if (!rectangular) nozzleGeo.rotateX(Math.PI / 2);

  const nozzleMat =
    sharedDarkMat ??
    new THREE.MeshStandardMaterial({
      color: '#222832',
      metalness: 0.72,
      roughness: 0.36,
      side: THREE.DoubleSide,
    });
  const nozzleMesh = new THREE.Mesh(nozzleGeo, nozzleMat);
  nozzleMesh.position.z = 0.45;
  pivot.add(nozzleMesh);

  // Inner glowing turbine core disc
  const coreGeo = rectangular
    ? new THREE.PlaneGeometry(0.84, 0.38)
    : new THREE.CircleGeometry(0.39, 14);
  const coreMat =
    sharedGlowMat ??
    new THREE.MeshBasicMaterial({
      color: accentHex,
      side: THREE.DoubleSide,
    });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.position.z = 0.92;
  pivot.add(coreMesh);

  // Outer plasma flame cone extending aft (+Z)
  const plumeGeo = new THREE.ConeGeometry(0.44, 3.6, 12, 1, true);
  plumeGeo.rotateX(Math.PI / 2);
  plumeGeo.translate(0, 0, 1.8);
  const plumeMat = new THREE.MeshBasicMaterial({
    color: '#ff8e2b',
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const plume = new THREE.Mesh(plumeGeo, plumeMat);
  plume.position.z = 0.95;
  pivot.add(plume);

  // Inner bright blue/cyan shock-diamond cone
  let diamond: THREE.Mesh | null = null;
  if (includeDiamond) {
    const dGeo = new THREE.ConeGeometry(0.24, 2.2, 10);
    dGeo.rotateX(Math.PI / 2);
    dGeo.translate(0, 0, 1.1);
    const dMat = new THREE.MeshBasicMaterial({
      color: '#7be4ff',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    diamond = new THREE.Mesh(dGeo, dMat);
    diamond.position.z = 0.95;
    pivot.add(diamond);
  }

  return { pivot, plume, diamond };
}

export function createCanopyMesh(
  length: number,
  width: number,
  height: number,
  tintHex: string
): THREE.Mesh {
  const geo = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56);
  geo.scale(width, height, length);
  const mat = new THREE.MeshStandardMaterial({
    color: tintHex,
    metalness: 0.35,
    roughness: 0.08,
    envMapIntensity: 2.0,
    transparent: true,
    opacity: 0.86,
  });
  const mesh = new THREE.Mesh(geo, mat);
  return mesh;
}

export function createUnderwingMissile(
  bodyMat: THREE.Material,
  noseMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const bodyGeo = new THREE.CylinderGeometry(0.085, 0.085, 2.6, 8);
  bodyGeo.rotateX(Math.PI / 2);
  g.add(new THREE.Mesh(bodyGeo, bodyMat));

  const noseGeo = new THREE.ConeGeometry(0.085, 0.42, 8);
  noseGeo.rotateX(-Math.PI / 2);
  const nose = new THREE.Mesh(noseGeo, noseMat);
  nose.position.z = -1.5;
  g.add(nose);

  return g;
}

export function createHangarDeckShowcase(): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  group.name = 'HangarShowcaseDeck';

  const padGeo = new THREE.CylinderGeometry(12.0, 12.6, 0.8, 8);
  const padMat = new THREE.MeshStandardMaterial({
    color: '#222d3f',
    metalness: 0.44,
    roughness: 0.52,
  });
  const pad = new THREE.Mesh(padGeo, padMat);
  pad.position.y = -1.55;
  pad.receiveShadow = true;
  group.add(pad);

  const baseGeo = new THREE.CylinderGeometry(12.2, 6.2, 3.8, 8);
  const baseMat = new THREE.MeshStandardMaterial({
    color: '#171f2c',
    metalness: 0.5,
    roughness: 0.56,
  });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = -3.85;
  group.add(base);

  const ringGeo = new THREE.RingGeometry(9.8, 10.25, 8);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#2be4ff',
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = -1.13;
  group.add(ring);

  const stripGeo = new THREE.BoxGeometry(0.28, 0.04, 16.5);
  const stripMat = new THREE.MeshBasicMaterial({ color: '#3effb4' });
  for (const sx of [-4.2, 4.2]) {
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.position.set(sx, -1.13, 0);
    group.add(strip);
  }

  return {
    group,
    dispose(): void {
      padGeo.dispose();
      padMat.dispose();
      baseGeo.dispose();
      baseMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      stripGeo.dispose();
      stripMat.dispose();
    },
  };
}

export function createCockpitInteriorRig(): { root: THREE.Group; dispose: () => void } {
  const root = new THREE.Group();
  root.name = 'CockpitInteriorRig';

  const frameMat = new THREE.MeshStandardMaterial({
    color: '#1e2736',
    metalness: 0.45,
    roughness: 0.5,
  });
  const noseMat = new THREE.MeshStandardMaterial({
    color: '#52657d',
    metalness: 0.32,
    roughness: 0.54,
  });
  const accentMat = new THREE.MeshBasicMaterial({ color: '#2be4ff' });
  const hudGlassMat = new THREE.MeshBasicMaterial({
    color: '#2be4ff',
    transparent: true,
    opacity: 0.035,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // Forward nose cone tip visible low at center bottom
  const noseGeo = new THREE.ConeGeometry(0.66, 3.8, 8);
  noseGeo.rotateX(-Math.PI / 2);
  noseGeo.scale(1.1, 0.48, 1.0);
  const nose = new THREE.Mesh(noseGeo, noseMat);
  nose.position.set(0, 0.04, -6.5);
  root.add(nose);

  // Sleek low instrument glare shield cowl with visible top-mounted MFD telemetry strips
  const cowlGeo = new THREE.BoxGeometry(1.18, 0.16, 0.78);
  const cowl = new THREE.Mesh(cowlGeo, frameMat);
  cowl.position.set(0, 0.44, -4.65);
  cowl.rotation.x = 0.16;
  root.add(cowl);

  const barGeo = new THREE.BoxGeometry(0.76, 0.025, 0.045);
  const bar = new THREE.Mesh(barGeo, accentMat);
  bar.position.set(0, 0.572, -4.82);
  bar.rotation.x = 0.16;
  root.add(bar);

  const wingGaugeGeo = new THREE.BoxGeometry(0.22, 0.022, 0.045);
  const wingGaugeMat = new THREE.MeshBasicMaterial({ color: '#3effb4' });
  for (const sx of [-0.46, 0.46]) {
    const gMesh = new THREE.Mesh(wingGaugeGeo, wingGaugeMat);
    gMesh.position.set(sx, 0.572, -4.82);
    gMesh.rotation.x = 0.16;
    root.add(gMesh);
  }

  // Sleek peripheral canopy bow struts angled outward
  const strutGeo = new THREE.BoxGeometry(0.068, 1.25, 0.1);
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(strutGeo, frameMat);
    strut.position.set(side * 0.92, 1.26, -4.25);
    strut.rotation.z = side * 0.48;
    strut.rotation.x = -0.35;
    root.add(strut);
  }

  // Subtle translucent HUD combiner glass framing center reticle cleanly
  const glassGeo = new THREE.PlaneGeometry(0.68, 0.44);
  const glass = new THREE.Mesh(glassGeo, hudGlassMat);
  glass.position.set(0, 1.08, -4.45);
  glass.rotation.x = -0.45;
  root.add(glass);

  return {
    root,
    dispose(): void {
      noseGeo.dispose();
      cowlGeo.dispose();
      barGeo.dispose();
      wingGaugeGeo.dispose();
      strutGeo.dispose();
      glassGeo.dispose();
      frameMat.dispose();
      noseMat.dispose();
      accentMat.dispose();
      wingGaugeMat.dispose();
      hudGlassMat.dispose();
    },
  };
}
