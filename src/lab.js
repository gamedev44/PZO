import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const fmt = (bytes) => (bytes < 1024 ? `${bytes} bytes` : bytes < 1048576 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1048576).toFixed(2)} MB`);
const byteLength = (g) => {
  let total = g.index ? g.index.array.byteLength : 0;
  for (const name in g.attributes) total += g.attributes[name].array.byteLength;
  return total;
};

// Instancing lab: the webgl_instancing_performance comparison (INSTANCED, MERGED, NAIVE), in the
// courtyard east of the greenhouse. It clears only its own group, never the scene.
export function createLab(scene, geometry, cfg) {
  const group = new THREE.Group();
  group.position.set(11, 1.6, -2);
  scene.add(group);

  const material = new THREE.MeshNormalMaterial();
  geometry.computeVertexNormals();
  const info = { text: '' };
  const owned = [];
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const randomize = (matrix, spread) => {
    p.set((Math.random() * 2 - 1) * spread, (Math.random() * 2 - 1) * spread, (Math.random() * 2 - 1) * spread);
    q.random();
    s.setScalar(0.2 + Math.random() * 0.8);
    matrix.compose(p, q, s);
  };

  function rebuild() {
    group.clear();
    owned.splice(0).forEach((g) => g.dispose());
    const n = Math.max(1, Math.floor(cfg.lab.count));
    const spread = cfg.lab.spread;

    if (cfg.lab.method === 'MERGED') {
      const parts = [];
      for (let i = 0; i < n; i++) {
        randomize(m, spread);
        const g = geometry.clone();
        g.applyMatrix4(m);
        parts.push(g);
      }
      const merged = mergeGeometries(parts);
      parts.forEach((g) => g.dispose());
      owned.push(merged);
      group.add(new THREE.Mesh(merged, material));
      info.text = `1 draw call, ${fmt(byteLength(merged))}`;
    } else if (cfg.lab.method === 'NAIVE') {
      for (let i = 0; i < n; i++) {
        randomize(m, spread);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.applyMatrix4(m);
        group.add(mesh);
      }
      info.text = `${n} draw calls, ${fmt(byteLength(geometry) + n * 16)}`;
    } else {
      const mesh = new THREE.InstancedMesh(geometry, material, n);
      for (let i = 0; i < n; i++) {
        randomize(m, spread);
        mesh.setMatrixAt(i, m);
      }
      group.add(mesh);
      info.text = `1 draw call, ${fmt(byteLength(geometry) + n * 16)}`;
    }
  }

  rebuild();
  return {
    group,
    info,
    rebuild,
    update(dt) {
      group.visible = cfg.lab.enabled;
      group.rotation.y += dt * 0.12;
    },
  };
}
