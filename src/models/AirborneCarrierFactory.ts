import * as THREE from 'three';
import type { CarrierSubsystem, CarrierSubsystemType } from '../core/types.ts';
import { mergeStaticChildrenByMaterial } from './MeshMergeUtil.ts';
import { createCarrierDeckTexture, createCarrierHullTexture } from './ProceduralTextures.ts';

export interface CarrierVisualRig {
  root: THREE.Group;
  radarDish: THREE.Object3D;
  shieldDome: THREE.Mesh;
  thrusterRings: THREE.Mesh[];
  subsystemMeshes: Map<string, THREE.Object3D>;
  dispose: () => void;
}

export interface SubsystemTemplate {
  id: string;
  name: string;
  type: CarrierSubsystemType;
  localOffset: THREE.Vector3;
  radius: number;
  maxHp: number;
  ticketValue: number;
}

export const CARRIER_SUBSYSTEM_TEMPLATES: readonly SubsystemTemplate[] = [
  {
    id: 'CARRIER_RADAR',
    name: 'AEGIS RADAR ARRAY',
    type: 'RADAR_ARRAY',
    localOffset: new THREE.Vector3(24, 34, -22),
    radius: 18,
    maxHp: 220,
    ticketValue: 5,
  },
  {
    id: 'CARRIER_SHIELD_PORT',
    name: 'PORT SHIELD GEN',
    type: 'SHIELD_GEN',
    localOffset: new THREE.Vector3(-28, 12, 18),
    radius: 17,
    maxHp: 260,
    ticketValue: 5,
  },
  {
    id: 'CARRIER_SHIELD_STBD',
    name: 'STBD SHIELD GEN',
    type: 'SHIELD_GEN',
    localOffset: new THREE.Vector3(28, 12, 18),
    radius: 17,
    maxHp: 260,
    ticketValue: 5,
  },
  {
    id: 'CARRIER_FLAK_FWD',
    name: 'FWD AA FLAK',
    type: 'TURRET_FLAK',
    localOffset: new THREE.Vector3(-18, 13, -95),
    radius: 15,
    maxHp: 180,
    ticketValue: 4,
  },
  {
    id: 'CARRIER_FLAK_AFT',
    name: 'AFT AA FLAK',
    type: 'TURRET_FLAK',
    localOffset: new THREE.Vector3(18, 13, 108),
    radius: 15,
    maxHp: 180,
    ticketValue: 4,
  },
  {
    id: 'CARRIER_SAM_PORT',
    name: 'PORT SAM POD',
    type: 'TURRET_SAM',
    localOffset: new THREE.Vector3(-34, 11, -38),
    radius: 15,
    maxHp: 190,
    ticketValue: 4,
  },
  {
    id: 'CARRIER_SAM_STBD',
    name: 'STBD SAM POD',
    type: 'TURRET_SAM',
    localOffset: new THREE.Vector3(34, 11, 56),
    radius: 15,
    maxHp: 190,
    ticketValue: 4,
  },
  {
    id: 'CARRIER_CORE',
    name: 'REACTOR MAIN CORE',
    type: 'MAIN_CORE',
    localOffset: new THREE.Vector3(0, -14, 0),
    radius: 26,
    maxHp: 520,
    ticketValue: 15,
  },
];

export function createCarrierSubsystems(): CarrierSubsystem[] {
  return CARRIER_SUBSYSTEM_TEMPLATES.map((tpl) => ({
    id: tpl.id,
    name: tpl.name,
    type: tpl.type,
    localOffset: tpl.localOffset.clone(),
    worldPos: tpl.localOffset.clone(),
    radius: tpl.radius,
    hp: tpl.maxHp,
    maxHp: tpl.maxHp,
    alive: true,
    invulnerable: tpl.type === 'MAIN_CORE',
    fireCooldown: 1.5,
    ticketValue: tpl.ticketValue,
  }));
}

export function createAirborneCarrierVisual(): CarrierVisualRig {
  const root = new THREE.Group();
  root.name = 'ObsidianAirborneCarrier';

  const deckTex = createCarrierDeckTexture();
  deckTex.repeat.set(1, 5);
  const hullTex = createCarrierHullTexture();

  const hullMat = new THREE.MeshStandardMaterial({
    color: '#344156',
    map: hullTex,
    metalness: 0.45,
    roughness: 0.5,
    envMapIntensity: 0.9,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    map: deckTex,
    metalness: 0.35,
    roughness: 0.58,
  });
  const accentMat = new THREE.MeshBasicMaterial({ color: '#ff3d5a' });
  const coreGlowMat = new THREE.MeshBasicMaterial({ color: '#ff8e3c' });

  // Main 320m armored lower hull + tapered bow prow + twin sponsons
  const mainHull = new THREE.Mesh(new THREE.BoxGeometry(56, 18, 260), hullMat);
  mainHull.position.y = -3;
  mainHull.castShadow = true;
  mainHull.receiveShadow = true;
  root.add(mainHull);

  // Angled armored bow wedge prow
  const bowGeo = new THREE.CylinderGeometry(18, 36, 56, 4);
  bowGeo.rotateY(Math.PI / 4);
  bowGeo.rotateX(-Math.PI / 2);
  bowGeo.scale(1.15, 0.36, 1.0);
  const bowProw = new THREE.Mesh(bowGeo, hullMat);
  bowProw.position.set(0, -1, -150);
  root.add(bowProw);

  // Angled flight deck (320m long)
  const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(70, 4, 315), deckMat);
  mainDeck.position.set(0, 8, 0);
  mainDeck.castShadow = true;
  mainDeck.receiveShadow = true;
  root.add(mainDeck);

  // Angled waist deck extension
  const angleDeck = new THREE.Mesh(new THREE.BoxGeometry(36, 3.6, 175), deckMat);
  angleDeck.position.set(-28, 7.6, -18);
  angleDeck.rotation.y = 0.24;
  root.add(angleDeck);

  // Glowing catapult strips along deck edges
  for (const sx of [-34.5, 34.5]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.2, 310), accentMat);
    rail.position.set(sx, 8.6, 0);
    root.add(rail);
  }

  // Command Island Tower on starboard deck + comms mast
  const island = new THREE.Mesh(new THREE.BoxGeometry(18, 24, 52), hullMat);
  island.position.set(24, 21, -18);
  island.castShadow = true;
  root.add(island);

  const bridgeGlass = new THREE.Mesh(
    new THREE.BoxGeometry(19, 3.5, 18),
    new THREE.MeshBasicMaterial({ color: '#ff5268' })
  );
  bridgeGlass.position.set(24, 29, -32);
  root.add(bridgeGlass);

  // 4x Underside Grav-Thruster Rings
  const thrusterRings: THREE.Mesh[] = [];
  const ringOffsets: Array<[number, number]> = [
    [-30, -85],
    [30, -85],
    [-30, 85],
    [30, 85],
  ];
  // Merge Carrier static rings + subsystem base meshes with hullMat where safe, and keep castShadow only on main hull/deck
  const ringMat = new THREE.MeshBasicMaterial({ color: '#38d4ff' });
  for (const [rx, rz] of ringOffsets) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(16, 19, 8, 16), hullMat);
    pod.position.set(rx, -11, rz);
    root.add(pod);

    const glowRing = new THREE.Mesh(new THREE.TorusGeometry(13, 2.2, 8, 24), ringMat);
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.set(rx, -15.5, rz);
    root.add(glowRing);
    thrusterRings.push(glowRing);
  }

  // Subsystems
  const subsystemMeshes = new Map<string, THREE.Object3D>();
  let radarDish: THREE.Object3D = new THREE.Object3D();

  for (const tpl of CARRIER_SUBSYSTEM_TEMPLATES) {
    const group = new THREE.Group();
    group.position.copy(tpl.localOffset);

    if (tpl.type === 'RADAR_ARRAY') {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.5, 10, 8), hullMat);
      group.add(mast);
      const dish = new THREE.Mesh(new THREE.BoxGeometry(18, 4.5, 3), accentMat);
      dish.position.y = 6;
      group.add(dish);
      radarDish = dish;
    } else if (tpl.type === 'SHIELD_GEN') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(9, 12, 6, 8), hullMat);
      const dome = new THREE.Mesh(
        new THREE.IcosahedronGeometry(7.5, 1),
        new THREE.MeshBasicMaterial({ color: '#2be4ff', wireframe: true })
      );
      dome.position.y = 5;
      group.add(base, dome);
    } else if (tpl.type === 'TURRET_FLAK' || tpl.type === 'TURRET_SAM') {
      const turret = new THREE.Mesh(new THREE.CylinderGeometry(6, 7.5, 5, 8), hullMat);
      const barrels = new THREE.Mesh(
        new THREE.BoxGeometry(tpl.type === 'TURRET_SAM' ? 8 : 3, 3.5, 11),
        accentMat
      );
      barrels.position.y = 3.5;
      group.add(turret, barrels);
    } else if (tpl.type === 'MAIN_CORE') {
      const cradle = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 8, 8, 1, true), hullMat);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(12, 1), coreGlowMat);
      group.add(cradle, core);
    }

    root.add(group);
    subsystemMeshes.set(tpl.id, group);
  }

  // Sleek Fresnel Energy Shield Shell covering Carrier until both Shield Generators fall
  const shieldGeo = new THREE.SphereGeometry(1, 32, 18);
  shieldGeo.scale(68, 36, 182);
  const shieldMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalView), normalize(vViewDir))), 2.6);
        float ribZ = smoothstep(0.92, 0.992, abs(sin(vLocalPos.z * 0.14)));
        float ribX = smoothstep(0.94, 0.994, abs(sin(vLocalPos.x * 0.24)));
        float diagA = smoothstep(0.94, 0.995, abs(sin((vLocalPos.x * 0.18 + vLocalPos.z * 0.10))));
        float diagB = smoothstep(0.94, 0.995, abs(sin((vLocalPos.x * 0.18 - vLocalPos.z * 0.10))));
        float lattice = max(max(ribZ, ribX), max(diagA, diagB) * 0.75);
        float alpha = clamp(fresnel * 0.44 + lattice * (0.16 + fresnel * 0.34) + 0.02, 0.0, 0.56);
        gl_FragColor = vec4(0.24, 0.88, 1.0, alpha);
        #include <logdepthbuf_fragment>
      }
    `,
  });
  const shieldDome = new THREE.Mesh(shieldGeo, shieldMat);
  shieldDome.position.set(0, 4, 0);
  root.add(shieldDome);

  const exclude = new Set<THREE.Object3D>([
    shieldDome,
    ...subsystemMeshes.values(),
  ]);
  mergeStaticChildrenByMaterial(root, exclude, false);

  return {
    root,
    radarDish,
    shieldDome,
    thrusterRings,
    subsystemMeshes,
    dispose(): void {
      deckTex.dispose();
      hullTex.dispose();
      hullMat.dispose();
      deckMat.dispose();
      accentMat.dispose();
      coreGlowMat.dispose();
      root.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
    },
  };
}
