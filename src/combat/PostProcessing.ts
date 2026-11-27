import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { QualityConfig } from '../core/types.ts';

export class PostProcessingPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly renderTarget: THREE.WebGLRenderTarget;
  private enabled = true;
  lastSceneDrawCalls = 0;
  lastSceneTriangles = 0;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    quality: QualityConfig
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    this.renderTarget = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
      type: THREE.HalfFloatType,
      samples: 0,
    });

    this.composer = new EffectComposer(renderer, this.renderTarget);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // HDR threshold >= 1.12 so sunlit aluminum fuselages do NOT blow out while emissive thrusters/explosions glow crisply
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      quality.bloomStrength * 0.72,
      0.38,
      1.12
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Measure exact scene draw calls right after scene RenderPass finishes (before Bloom/Output passes)
    const prevAfter = scene.onAfterRender;
    scene.onAfterRender = (r, s, c, g, m, grp) => {
      this.lastSceneDrawCalls = r.info.render.calls;
      this.lastSceneTriangles = r.info.render.triangles;
      prevAfter?.(r, s, c, g, m, grp);
    };

    this.applyQuality(quality);
  }

  applyQuality(quality: QualityConfig): void {
    this.enabled = quality.bloomEnabled;
    this.bloomPass.enabled = quality.bloomEnabled;
    this.bloomPass.strength = quality.bloomStrength * 0.72;
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
  }

  render(): void {
    if (this.enabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose(): void {
    this.bloomPass.dispose();
    this.renderTarget.dispose();
    this.composer.dispose();
  }
}
