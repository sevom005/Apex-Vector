import * as THREE from 'three';
import type { QualityConfig } from '../core/types.ts';
import { createArchipelagoTerrain, type TerrainHandle } from './ArchipelagoTerrain.ts';
import { createAtmosphereSkyDome, DEFAULT_SUN_DIRECTION, type SkyDomeHandle } from './AtmosphereSkyShader.ts';
import { setupLightingRig, type LightingRigHandle } from './LightingRig.ts';
import { createOceanSurface, type OceanHandle } from './OceanShader.ts';
import { createVolumetricClouds, type CloudsHandle } from './VolumetricClouds.ts';

export class WorldManager {
  private readonly scene: THREE.Scene;
  private sky: SkyDomeHandle;
  private ocean: OceanHandle;
  private terrain: TerrainHandle;
  private clouds: CloudsHandle;
  private lighting: LightingRigHandle;
  private currentPreset: string;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, quality: QualityConfig) {
    this.scene = scene;
    this.currentPreset = quality.preset;

    this.sky = createAtmosphereSkyDome(DEFAULT_SUN_DIRECTION);
    this.scene.add(this.sky.mesh);

    this.lighting = setupLightingRig(scene, renderer, this.sky.sunDirection, quality.shadowsEnabled);

    this.terrain = createArchipelagoTerrain(quality.terrainSegments);
    this.scene.add(this.terrain.mesh);

    this.ocean = createOceanSurface(quality.oceanSegments, this.sky.sunDirection);
    this.scene.add(this.ocean.mesh);

    this.clouds = createVolumetricClouds(quality.cloudPuffs, this.sky.sunDirection);
    this.scene.add(this.clouds.mesh);
  }

  applyQuality(quality: QualityConfig): void {
    if (quality.preset === this.currentPreset) return;
    this.currentPreset = quality.preset;

    this.scene.remove(this.terrain.mesh, this.ocean.mesh, this.clouds.mesh);
    this.terrain.dispose();
    this.ocean.dispose();
    this.clouds.dispose();

    this.lighting.sunLight.castShadow = quality.shadowsEnabled;

    this.terrain = createArchipelagoTerrain(quality.terrainSegments);
    this.ocean = createOceanSurface(quality.oceanSegments, this.sky.sunDirection);
    this.clouds = createVolumetricClouds(quality.cloudPuffs, this.sky.sunDirection);

    this.scene.add(this.terrain.mesh, this.ocean.mesh, this.clouds.mesh);
  }

  getSunDirection(): THREE.Vector3 {
    return this.sky.sunDirection;
  }

  update(timeSeconds: number, cameraPos: THREE.Vector3): void {
    this.sky.update(timeSeconds, cameraPos);
    this.ocean.update(timeSeconds);
  }

  dispose(): void {
    this.scene.remove(this.sky.mesh, this.terrain.mesh, this.ocean.mesh, this.clouds.mesh);
    this.sky.dispose();
    this.terrain.dispose();
    this.ocean.dispose();
    this.clouds.dispose();
    this.lighting.dispose();
  }
}
