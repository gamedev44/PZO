import * as THREE from 'three/webgpu';
import { sampleGroundYAt } from './playerGround.js';

const GEOMS = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  sphere: () => new THREE.SphereGeometry(0.55, 24, 16),
  cylinder: () => new THREE.CylinderGeometry(0.45, 0.45, 1.1, 24),
  cone: () => new THREE.ConeGeometry(0.55, 1.1, 24),
  torus: () => new THREE.TorusGeometry(0.45, 0.14, 16, 32),
  torusKnot: () => new THREE.TorusKnotGeometry(0.35, 0.12, 96, 12),
  plane: () => new THREE.PlaneGeometry(1.6, 1.6),
};

export const EDITOR_SHAPE_TYPES = Object.keys(GEOMS);

export function createEditorShapeMesh(shapeType, { color = 0x6ec8ff } = {}) {
  const geoFn = GEOMS[shapeType] ?? GEOMS.box;
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.45,
    metalness: 0.12,
    emissive: new THREE.Color(color).multiplyScalar(0.08),
  });
  const mesh = new THREE.Mesh(geoFn(), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.editorKind = 'primitive';
  mesh.userData.shapeType = shapeType;
  if (shapeType === 'plane') mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

const scratchDir = new THREE.Vector3();
const scratchPos = new THREE.Vector3();
const scratchDown = new THREE.Vector3(0, -1, 0);
const scratchRay = new THREE.Vector3();

export function spawnPointInView(camera, scene, raycaster, {
  distance = 4.2, skip = [], surfaces = [],
} = {}) {
  camera.getWorldDirection(scratchDir);
  scratchPos.copy(camera.position).addScaledVector(scratchDir, distance);
  scene?.updateMatrixWorld(true);

  const gy = sampleGroundYAt(scratchPos.x, scratchPos.z, surfaces, scene);
  if (gy != null) {
    scratchPos.y = gy;
    return scratchPos.clone();
  }

  scratchRay.copy(scratchPos);
  scratchRay.y += 40;
  raycaster.set(scratchRay, scratchDown);
  const skipSet = new Set(skip);
  const hits = raycaster.intersectObjects(scene.children, true);
  for (const hit of hits) {
    if (skipSet.has(hit.object) || hit.object.userData?.editorGizmo) continue;
    let p = hit.object;
    let blocked = false;
    while (p) {
      if (skipSet.has(p)) {
        blocked = true;
        break;
      }
      p = p.parent;
    }
    if (!blocked) {
      scratchPos.y = hit.point.y;
      break;
    }
  }
  return scratchPos.clone();
}