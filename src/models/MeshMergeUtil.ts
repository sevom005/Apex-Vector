import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function mergeStaticChildrenByMaterial(
  root: THREE.Group,
  excludeSet: Set<THREE.Object3D>,
  castShadow = true
): void {
  const buckets = new Map<THREE.Material, THREE.Mesh[]>();

  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (excludeSet.has(obj)) return;
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== root) {
      if (excludeSet.has(cur)) return;
      cur = cur.parent;
    }
    if (Array.isArray(obj.material)) return;
    const mat = obj.material;
    let arr = buckets.get(mat);
    if (!arr) {
      arr = [];
      buckets.set(mat, arr);
    }
    arr.push(obj);
  });

  for (const [mat, meshes] of buckets.entries()) {
    if (meshes.length <= 1) continue;
    const geos: THREE.BufferGeometry[] = [];

    for (const m of meshes) {
      const cloned = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      m.updateMatrix();
      // Compute transform relative to root
      const relMatrix = new THREE.Matrix4();
      const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
      relMatrix.multiplyMatrices(rootInv, m.matrixWorld);
      cloned.applyMatrix4(relMatrix);

      if (!cloned.attributes.normal) cloned.computeVertexNormals();
      if (!cloned.attributes.uv) {
        const count = cloned.attributes.position.count;
        cloned.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }
      // Strip optional mismatch attributes so mergeGeometries succeeds uniformly
      for (const attrName of Object.keys(cloned.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
          cloned.deleteAttribute(attrName);
        }
      }
      geos.push(cloned);
      m.parent?.remove(m);
      m.geometry.dispose();
    }

    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (merged) {
      const mergedMesh = new THREE.Mesh(merged, mat);
      mergedMesh.castShadow = castShadow;
      mergedMesh.receiveShadow = castShadow;
      root.add(mergedMesh);
    }
  }
}
