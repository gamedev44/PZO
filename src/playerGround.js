import * as THREE from 'three/webgpu';

const down = new THREE.Vector3(0, -1, 0);
const origin = new THREE.Vector3();
const raycaster = new THREE.Raycaster();
const _wp = new THREE.Vector3();
const _loc = new THREE.Vector3();

const _box = new THREE.Box3();

function isEditorObject(obj) {
  let p = obj;
  while (p) {
    if (p.name === 'EditorShapes' || p.userData?.editorKind === 'spawn' || p.userData?.editorGizmo) return true;
    p = p.parent;
  }
  return false;
}

/** World-space height so the lowest point of the rig sits on the ground (group origin at feet pivot). */
export function measureFootOffset(root) {
  _box.setFromObject(root);
  return Math.max(0, -_box.min.y + 0.002);
}

export function measureGroundContactOffset(object3d, scene) {
  scene?.updateMatrixWorld(true);
  _box.setFromObject(object3d);
  return Math.max(0, -_box.min.y + 0.001);
}

export function sampleGroundY(x, z, surfaces, scene = null) {
  return sampleGroundYAt(x, z, surfaces, scene);
}

export function sampleGroundYAt(x, z, surfaces, scene = null) {
  scene?.updateMatrixWorld(true);
  origin.set(x, 80, z);
  raycaster.set(origin, down);
  raycaster.far = 200;
  raycaster.near = 0.02;

  const list = surfaces?.filter(Boolean) ?? [];
  if (list.length) {
    const hits = raycaster.intersectObjects(list, true);
    if (hits.length) return hits[0].point.y;
  }

  if (!scene) return null;

  const hits = raycaster.intersectObjects(scene.children, true);
  for (const hit of hits) {
    if (isEditorObject(hit.object)) continue;
    const n = hit.face?.normal;
    if (hit.object.receiveShadow || hit.object.name?.includes('Ground') || hit.object.name?.includes('Floor')) {
      return hit.point.y;
    }
    if (n && Math.abs(n.y) > 0.55) return hit.point.y;
  }
  return null;
}

/** Editor spawn marker: world-space ray + bottom of mesh sits on walk surface. */
export function snapSpawnMarkerToGround(marker, surfaces, scene) {
  if (!marker) return false;
  scene?.updateMatrixWorld(true);
  marker.getWorldPosition(_wp);
  const gy = sampleGroundYAt(_wp.x, _wp.z, surfaces, scene);
  if (gy == null) return false;
  const lift = measureGroundContactOffset(marker, scene);
  const targetWorldY = gy + lift;
  if (marker.parent) {
    marker.parent.worldToLocal(_loc.set(_wp.x, targetWorldY, _wp.z));
    marker.position.y = _loc.y;
  } else {
    marker.position.y = targetWorldY;
  }
  return true;
}

export function applySurfaceSnap(pos, footOffset, surfaces, smooth = 0, dt = 0, scene = null) {
  const gy = sampleGroundYAt(pos.x, pos.z, surfaces, scene);
  if (gy == null) return false;
  const target = gy + footOffset;
  if (smooth > 0 && dt > 0) {
    const k = 1 - Math.exp(-smooth * dt);
    pos.y += (target - pos.y) * k;
  } else {
    pos.y = target;
  }
  return true;
}