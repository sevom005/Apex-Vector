import * as THREE from 'three';
import { createAtmosphereSkyDome } from './AtmosphereSkyShader.ts';

export interface LightingRigHandle {
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight: THREE.DirectionalLight;
  envMap: THREE.Texture;
  dispose: () => void;
}

export function setupLightingRig(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  sunDirection: THREE.Vector3,
  shadowsEnabled: boolean
): LightingRigHandle {
  const sunLight = new THREE.DirectionalLight('#fff2dc', 2.35);
  sunLight.position.copy(sunDirection).multiplyScalar(3200);
  sunLight.castShadow = shadowsEnabled;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 200;
  sunLight.shadow.camera.far = 7000;
  const d = 1600;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0008;
  scene.add(sunLight);

  const hemiLight = new THREE.HemisphereLight('#92ceff', '#356a8c', 1.28);
  scene.add(hemiLight);

  const rimLight = new THREE.DirectionalLight('#60cbff', 0.92);
  rimLight.position.copy(sunDirection).multiplyScalar(-1500).setY(-220);
  scene.add(rimLight);

  scene.fog = new THREE.FogExp2('#88bed9', 0.000072);

  // Bake sky environment cube map for realistic metallic aircraft & canopy reflections
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = createAtmosphereSkyDome(sunDirection);
  envScene.add(envSky.mesh);
  const envRt = pmrem.fromScene(envScene, 0.02);
  scene.environment = envRt.texture;
  envSky.dispose();
  pmrem.dispose();

  return {
    sunLight,
    hemiLight,
    rimLight,
    envMap: envRt.texture,
    dispose(): void {
      envRt.dispose();
      scene.remove(sunLight, hemiLight, rimLight);
    },
  };
}
