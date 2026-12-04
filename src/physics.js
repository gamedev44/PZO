import * as THREE from 'three/webgpu';
import { JoltPhysics } from 'three/addons/physics/JoltPhysics.js';

// Jolt loads its wasm from a CDN. If that fails, the showcase keeps running without physics.
export async function loadPhysics() {
  try {
    return await JoltPhysics();
  } catch (err) {
    console.warn('[PZO] Jolt physics unavailable, continuing without it.', err);
    return null;
  }
}

// Mirrors the physics_jolt_instancing example. Call before jolt.addScene(scene).
export function buildPhysicsDemo(scene, jolt, cfg, B) {
  // Invisible static floor. Its top sits exactly at y = 0, the walk floor.
  const floor = new THREE.Mesh(new THREE.BoxGeometry(60, 1, 60), new THREE.MeshBasicMaterial({ color: 0x666666 }));
  floor.position.y = -0.5;
  floor.userData.physics = { mass: 0 };
  floor.visible = false;
  scene.add(floor);

  // Spawn region over the specimen table and the planters.
  const REGION = { minX: -6.4, maxX: -1.4, minZ: -1.4, maxZ: 1.4 };
  const p = new THREE.Vector3();
  const spawn = (v) => v.set(
    THREE.MathUtils.lerp(REGION.minX, REGION.maxX, Math.random()),
    cfg.physics.spawnHeight + Math.random() * 0.8,
    THREE.MathUtils.lerp(REGION.minZ, REGION.maxZ, Math.random()),
  );

  const boxes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), new THREE.MeshLambertMaterial(), Math.max(1, B.boxes));
  const spheres = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.08, 3), new THREE.MeshLambertMaterial(), Math.max(1, B.spheres));
  for (const mesh of [boxes, spheres]) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.physics = { mass: 1 };
    scene.add(mesh);
  }

  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();
  for (const mesh of [boxes, spheres]) {
    for (let i = 0; i < mesh.count; i++) {
      m4.setPosition(spawn(p));
      mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, col.setHSL(0.06 + Math.random() * 0.3, 0.55, 0.55));
    }
  }

  let timer = 0;
  let enabled = true;
  return {
    boxes,
    spheres,
    setEnabled(v) {
      enabled = v;
      boxes.visible = v;
      spheres.visible = v;
    },
    update(dt) {
      if (!enabled) return;
      timer += dt;
      let n = 0;
      while (timer > cfg.physics.spawnInterval && n++ < 3) {
        timer -= cfg.physics.spawnInterval;
        jolt.setMeshPosition(boxes, spawn(p), Math.floor(Math.random() * boxes.count));
        jolt.setMeshPosition(spheres, spawn(p), Math.floor(Math.random() * spheres.count));
      }
      if (timer > cfg.physics.spawnInterval) timer = 0;
    },
  };
}
