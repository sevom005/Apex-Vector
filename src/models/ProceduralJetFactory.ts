import * as THREE from 'three';
import type { JetId, Team } from '../core/types.ts';
import type { JetRig } from './ArticulatedControlSurfaces.ts';
import {
  buildAfterburnerAssembly,
  createAerofoilMesh,
  createCanopyMesh,
  createMachVaporCone,
  createUnderwingMissile,
  createVerticalFinMesh,
} from './JetPartBuilders.ts';
import { mergeStaticChildrenByMaterial } from './MeshMergeUtil.ts';
import { createAirframeTextures } from './ProceduralTextures.ts';

function buildJetMaterials(jetId: JetId, team: Team): {
  hullMat: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial;
  darkMat: THREE.MeshStandardMaterial;
  missileBodyMat: THREE.MeshStandardMaterial;
  glowMat: THREE.MeshBasicMaterial;
  accentHex: string;
  dispose: () => void;
} {
  const isEnemy = team === 'OBSIDIAN';
  const basePalette = isEnemy
    ? { base: '#343b4a', sec: '#4a5263', accent: '#ff3d5a' }
    : jetId === 'VX22'
      ? { base: '#5f738a', sec: '#7b92ad', accent: '#2be4ff' }
      : jetId === 'F99'
        ? { base: '#6b7e91', sec: '#89a0b8', accent: '#3effb4' }
        : { base: '#5c666e', sec: '#77838c', accent: '#ff9f2e' };

  const tex = createAirframeTextures(basePalette.base, basePalette.sec, basePalette.accent);
  const hullMat = new THREE.MeshStandardMaterial({
    map: tex.map,
    normalMap: tex.normalMap,
    roughnessMap: tex.roughnessMap,
    metalness: 0.28,
    roughness: 0.58,
    envMapIntensity: 0.72,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: basePalette.sec,
    metalness: 0.38,
    roughness: 0.48,
    envMapIntensity: 0.7,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: '#232b38',
    metalness: 0.55,
    roughness: 0.44,
  });
  const missileBodyMat = new THREE.MeshStandardMaterial({
    color: '#d2dce6',
    metalness: 0.42,
    roughness: 0.42,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: basePalette.accent });

  return {
    hullMat,
    trimMat,
    darkMat,
    missileBodyMat,
    glowMat,
    accentHex: basePalette.accent,
    dispose: () => {
      tex.dispose();
      hullMat.dispose();
      trimMat.dispose();
      darkMat.dispose();
      missileBodyMat.dispose();
      glowMat.dispose();
    },
  };
}

export function createProceduralJet(
  jetId: JetId,
  team: Team = 'VANGUARD',
  articulated = true
): JetRig {
  const root = new THREE.Group();
  root.name = `Jet_${jetId}_${team}`;
  const mats = buildJetMaterials(jetId, team);

  const rudders: THREE.Object3D[] = [];
  const nozzles: THREE.Object3D[] = [];
  const afterburnerCones: THREE.Mesh[] = [];
  const shockDiamonds: THREE.Mesh[] = [];

  // Sculpted fuselage spine (hexagonal/octagonal stealth hull instead of plain box)
  const noseLen = jetId === 'F99' ? 6.8 : jetId === 'VX22' ? 5.8 : 4.8;
  const noseGeo = new THREE.ConeGeometry(jetId === 'A40' ? 0.92 : 0.82, noseLen, 8);
  noseGeo.rotateX(-Math.PI / 2);
  noseGeo.scale(1.18, 0.65, 1.0);
  const nose = new THREE.Mesh(noseGeo, mats.hullMat);
  nose.position.set(0, 0.04, -5.9);
  root.add(nose);

  const bodyLen = jetId === 'F99' ? 11.4 : 10.4;
  const bodyGeo = new THREE.CylinderGeometry(
    jetId === 'A40' ? 1.15 : 0.92,
    jetId === 'A40' ? 1.25 : 1.04,
    bodyLen,
    8
  );
  bodyGeo.rotateX(Math.PI / 2);
  bodyGeo.scale(1.22, 0.68, 1.0);
  const body = new THREE.Mesh(bodyGeo, mats.hullMat);
  body.position.set(0, 0.05, 1.1);
  root.add(body);

  // Dorsal spine fairing & glowing squadron accent strip
  const spineGeo = new THREE.CylinderGeometry(0.32, 0.56, 7.6, 6);
  spineGeo.rotateX(Math.PI / 2);
  spineGeo.scale(1.0, 0.72, 1.0);
  const spine = new THREE.Mesh(spineGeo, mats.trimMat);
  spine.position.set(0, 0.54, 0.6);
  root.add(spine);

  const accentStrip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 4.6), mats.glowMat);
  accentStrip.position.set(0, 0.78, 1.2);
  root.add(accentStrip);

  // Sculpted stealth chine LERX strakes (shapeY > 0 -> -Z forward)
  const chinePts: Array<[number, number]> = [
    [0.55, 5.2],
    [1.65, 2.2],
    [1.45, -3.2],
    [0.65, -5.2],
  ];
  const chineR = createAerofoilMesh(chinePts, 0.24, mats.hullMat, 0.08);
  const chineL = chineR.clone();
  chineL.scale.x = -1;
  root.add(chineR, chineL);

  // Dual Air Intakes with glowing compressor accent strips
  const intakeOffsets = jetId === 'A40' ? [-1.55, 1.55] : [-1.05, 1.05];
  for (const ix of intakeOffsets) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.64, 5.4), mats.darkMat);
    intake.position.set(ix, -0.18, -0.35);
    root.add(intake);

    const glowStrip = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.22), mats.glowMat);
    glowStrip.position.set(ix, -0.18, -3.02);
    root.add(glowStrip);
  }

  // Reflective tinted cockpit bubble canopy + inner tactical HUD frame
  const canopy = createCanopyMesh(
    jetId === 'F99' ? 2.75 : 2.5,
    jetId === 'A40' ? 0.7 : 0.6,
    0.72,
    team === 'OBSIDIAN' ? '#8c2235' : '#2579a3'
  );
  canopy.position.set(0, 0.56, -3.3);
  root.add(canopy);

  const hudGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.3),
    new THREE.MeshBasicMaterial({ color: mats.accentHex, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
  );
  hudGlass.position.set(0, 0.76, -4.4);
  hudGlass.rotation.x = -0.45;
  root.add(hudGlass);

  let aileronLeft = new THREE.Object3D();
  let aileronRight = new THREE.Object3D();
  let elevatorLeft = new THREE.Object3D();
  let elevatorRight = new THREE.Object3D();
  let spanHalf = 6.8;
  let canardFactor = 1.0;

  if (jetId === 'VX22') {
    // VX-22 PHANTOM: True Forward-Swept Gull Wings (+Y in shape -> -Z forward!)
    spanHalf = 6.9;
    const wingPts: Array<[number, number]> = [
      [1.2, 1.4],   // root LE (z = -1.4)
      [6.9, 4.7],   // tip LE swept forward! (z = -4.7)
      [6.7, 2.5],   // tip TE (z = -2.5)
      [1.2, -2.1],  // root TE (z = +2.1)
    ];
    const wingR = createAerofoilMesh(wingPts, 0.18, mats.hullMat);
    const wingL = wingR.clone();
    wingL.scale.x = -1;
    root.add(wingR, wingL);

    // Wingtip accent rails
    for (const side of [-1, 1]) {
      const tipRail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 2.6), mats.glowMat);
      tipRail.position.set(side * 6.85, 0.02, -3.5);
      root.add(tipRail);
    }

    const ailGeo = new THREE.BoxGeometry(2.6, 0.1, 0.42);
    const ailPivotR = new THREE.Group();
    ailPivotR.position.set(4.35, 0, -0.66);
    ailPivotR.rotation.y = 0.68;
    aileronRight = new THREE.Mesh(ailGeo, mats.trimMat);
    ailPivotR.add(aileronRight);

    const ailPivotL = new THREE.Group();
    ailPivotL.position.set(-4.35, 0, -0.66);
    ailPivotL.rotation.y = -0.68;
    aileronLeft = new THREE.Mesh(ailGeo, mats.trimMat);
    ailPivotL.add(aileronLeft);
    root.add(ailPivotL, ailPivotR);

    // Rear swept-back tailplanes (z = +3.2..+5.9)
    const tailPts: Array<[number, number]> = [
      [1.1, -3.2],
      [3.5, -5.1],
      [3.3, -6.1],
      [1.1, -5.2],
    ];
    const tailR = createAerofoilMesh(tailPts, 0.12, mats.trimMat, 0.06);
    const tailL = tailR.clone();
    tailL.scale.x = -1;
    root.add(tailR, tailL);

    elevatorRight = new THREE.Object3D();
    elevatorRight.position.set(2.2, 0.05, 5.4);
    elevatorRight.add(new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.65), mats.hullMat));
    elevatorLeft = elevatorRight.clone();
    elevatorLeft.position.x = -2.2;
    root.add(elevatorLeft, elevatorRight);

    // Aft-swept canted twin V-tails (shapeX -> +Z aft!)
    const finPts: Array<[number, number]> = [
      [-0.8, 0],
      [1.9, 0],
      [2.85, 2.25],
      [1.45, 2.25],
    ];
    for (const side of [-1, 1]) {
      const fin = createVerticalFinMesh(finPts, 0.14, mats.hullMat);
      fin.position.set(side * 1.1, 0.45, 4.0);
      fin.rotation.z = -side * 0.42;
      root.add(fin);

      const rud = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.4, 0.62), mats.trimMat);
      rud.position.set(side * 1.48, 1.35, 5.95);
      rud.rotation.z = -side * 0.42;
      root.add(rud);
      rudders.push(rud);
    }
  } else if (jetId === 'F99') {
    // F-99 VALKYRIE: Classic Swept-Back Delta-Canard Interceptor (+Y -> -Z forward, -Y -> +Z aft)
    spanHalf = 6.2;
    canardFactor = -1.0;
    const deltaPts: Array<[number, number]> = [
      [1.0, 2.1],   // root LE forward (z = -2.1)
      [6.2, -3.5],  // tip LE swept AFT (z = +3.5)
      [6.0, -5.3],  // tip TE (z = +5.3)
      [1.0, -5.1],  // root TE (z = +5.1)
    ];
    const wingR = createAerofoilMesh(deltaPts, 0.16, mats.hullMat);
    const wingL = wingR.clone();
    wingL.scale.x = -1;
    root.add(wingR, wingL);

    for (const side of [-1, 1]) {
      const tipPod = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.3, 8), mats.darkMat);
      tipPod.rotation.x = Math.PI / 2;
      tipPod.position.set(side * 6.2, 0.02, 4.4);
      root.add(tipPod);
    }

    const ailGeo = new THREE.BoxGeometry(3.2, 0.08, 0.65);
    aileronRight = new THREE.Mesh(ailGeo, mats.trimMat);
    aileronRight.position.set(3.5, 0, 5.15);
    aileronLeft = new THREE.Mesh(ailGeo, mats.trimMat);
    aileronLeft.position.set(-3.5, 0, 5.15);
    root.add(aileronLeft, aileronRight);

    // Forward swept-back canards (z = -4.6 .. -2.7)
    const canardPts: Array<[number, number]> = [
      [0.85, 4.4],
      [2.85, 2.8],
      [2.65, 2.0],
      [0.85, 2.7],
    ];
    elevatorRight = new THREE.Object3D();
    elevatorRight.position.set(0, 0.18, 0);
    elevatorRight.add(createAerofoilMesh(canardPts, 0.1, mats.trimMat, 0.05));
    elevatorLeft = new THREE.Object3D();
    elevatorLeft.position.set(0, 0.18, 0);
    const canL = createAerofoilMesh(canardPts, 0.1, mats.trimMat, 0.05);
    canL.scale.x = -1;
    elevatorLeft.add(canL);
    root.add(elevatorLeft, elevatorRight);

    // Tall aft-swept twin vertical stabilizers
    const finPts: Array<[number, number]> = [
      [-1.0, 0],
      [1.9, 0],
      [2.8, 2.5],
      [1.45, 2.5],
    ];
    for (const side of [-1, 1]) {
      const fin = createVerticalFinMesh(finPts, 0.13, mats.hullMat);
      fin.position.set(side * 1.0, 0.42, 4.3);
      fin.rotation.z = -side * 0.24;
      root.add(fin);

      const rud = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, 0.62), mats.trimMat);
      rud.position.set(side * 1.28, 1.45, 6.2);
      rud.rotation.z = -side * 0.24;
      root.add(rud);
      rudders.push(rud);
    }
  } else {
    // A-40 BASTION: Twin-Boom Armored Heavy Strike Gunship
    spanHalf = 7.6;
    const wingPts: Array<[number, number]> = [
      [1.1, 1.6],   // root LE (z = -1.6)
      [7.6, 0.4],   // tip LE (z = -0.4)
      [7.4, -2.0],  // tip TE (z = +2.0)
      [1.1, -2.1],  // root TE (z = +2.1)
    ];
    const wingR = createAerofoilMesh(wingPts, 0.24, mats.hullMat);
    const wingL = wingR.clone();
    wingL.scale.x = -1;
    root.add(wingR, wingL);

    const ailGeo = new THREE.BoxGeometry(3.1, 0.1, 0.65);
    aileronRight = new THREE.Mesh(ailGeo, mats.trimMat);
    aileronRight.position.set(5.2, 0, 2.05);
    aileronLeft = new THREE.Mesh(ailGeo, mats.trimMat);
    aileronLeft.position.set(-5.2, 0, 2.05);
    root.add(aileronLeft, aileronRight);

    for (const side of [-1, 1]) {
      const boomGeo = new THREE.CylinderGeometry(0.52, 0.56, 8.2, 8);
      boomGeo.rotateX(Math.PI / 2);
      const boom = new THREE.Mesh(boomGeo, mats.hullMat);
      boom.position.set(side * 1.65, 0.08, 3.0);
      root.add(boom);

      const finPts: Array<[number, number]> = [
        [-0.9, 0],
        [1.4, 0],
        [2.05, 2.2],
        [0.85, 2.2],
      ];
      const fin = createVerticalFinMesh(finPts, 0.15, mats.hullMat);
      fin.position.set(side * 1.65, 0.45, 5.2);
      root.add(fin);

      const rud = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.6, 0.62), mats.trimMat);
      rud.position.set(side * 1.65, 1.45, 6.65);
      root.add(rud);
      rudders.push(rud);
    }

    elevatorRight = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.9), mats.trimMat);
    elevatorRight.position.set(0.8, 0.28, 6.7);
    elevatorLeft = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.9), mats.trimMat);
    elevatorLeft.position.set(-0.8, 0.28, 6.7);
    root.add(elevatorLeft, elevatorRight);

    // Heavy ventral GAU-12 6-barrel rotary cannon pod
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 3.8, 10), mats.darkMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(0, -0.66, -4.6);
    root.add(pod);

    for (let b = 0; b < 6; b++) {
      const ang = (b / 6) * Math.PI * 2;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 6), mats.trimMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(Math.cos(ang) * 0.16, -0.66 + Math.sin(ang) * 0.16, -6.9);
      root.add(barrel);
    }
  }

  // Underwing missiles on pylons (shared materials so static parts merge cleanly)
  const pylonOffsets = jetId === 'A40' ? [-4.8, -3.1, 3.1, 4.8] : [-3.5, 3.5];
  const pylonZ = jetId === 'F99' ? 2.8 : jetId === 'VX22' ? -0.8 : 0.6;
  const mslBodyMat = articulated ? mats.missileBodyMat : mats.trimMat;
  for (const px of pylonOffsets) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 1.4), mats.darkMat);
    pylon.position.set(px, -0.32, pylonZ);
    root.add(pylon);
    const msl = createUnderwingMissile(mslBodyMat, mats.darkMat);
    msl.position.set(px, -0.6, pylonZ - 0.2);
    root.add(msl);
  }

  // Twin Afterburner Nozzles (AI jets share dark/glow mats so static collars & cores merge!)
  const nozzleX = jetId === 'A40' ? 1.65 : 0.68;
  const nozzleZ = jetId === 'A40' ? 6.9 : 6.1;
  for (const side of [-1, 1]) {
    const ab = buildAfterburnerAssembly(
      mats.accentHex,
      jetId === 'VX22',
      mats.darkMat,
      mats.glowMat,
      articulated
    );
    ab.pivot.position.set(side * nozzleX, 0.05, nozzleZ);
    root.add(ab.pivot);
    nozzles.push(ab.pivot);
    afterburnerCones.push(ab.plume);
    if (ab.diamond) shockDiamonds.push(ab.diamond);
  }

  // Wingtip trail emitters, muzzle, cockpit camera anchor, soft Mach 1 vapor cone
  const wingtipZ = jetId === 'VX22' ? -3.4 : jetId === 'F99' ? 4.8 : 1.0;
  const wingtipLeft = new THREE.Object3D();
  wingtipLeft.position.set(-spanHalf, 0.05, wingtipZ);
  const wingtipRight = new THREE.Object3D();
  wingtipRight.position.set(spanHalf, 0.05, wingtipZ);

  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(0, -0.45, -7.2);

  const cockpitAnchor = new THREE.Object3D();
  cockpitAnchor.position.set(0, 1.05, -3.65);

  const vaporCone = createMachVaporCone();
  root.add(wingtipLeft, wingtipRight, muzzleAnchor, cockpitAnchor, vaporCone);

  // Merge static sub-meshes per material so jets render with minimal draw calls
  const dynamicSet = new Set<THREE.Object3D>(
    articulated
      ? [
          aileronLeft,
          aileronRight,
          elevatorLeft,
          elevatorRight,
          canopy,
          hudGlass,
          vaporCone,
          ...rudders,
          ...nozzles,
        ]
      : [canopy, vaporCone, ...afterburnerCones]
  );
  if (!articulated) {
    hudGlass.visible = false;
    // Merge left+right AI plumes into one shared plume mesh? Keeping plumes separate is 2;
    // sharing plumeMat across both AI cones saves shader switches, and turning off shadows cuts shadow pass!
    root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = false;
      }
    });
  }
  mergeStaticChildrenByMaterial(root, dynamicSet, articulated);

  return {
    root,
    aileronLeft,
    aileronRight,
    elevatorLeft,
    elevatorRight,
    rudders,
    nozzles,
    afterburnerCones,
    shockDiamonds,
    wingtipLeft,
    wingtipRight,
    muzzleAnchor,
    cockpitAnchor,
    vaporCone,
    canardFactor,
    dispose(): void {
      mats.dispose();
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    },
  };
}
