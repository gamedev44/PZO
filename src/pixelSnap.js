import * as THREE from 'three/webgpu';

const camRight = new THREE.Vector3();
const camUp = new THREE.Vector3();
const camForward = new THREE.Vector3();
const camRot = new THREE.Quaternion();
const saved = { playerPos: new THREE.Vector3(), playerRot: new THREE.Euler() };

/** Scene pixel block size from zoom / camera distance (3 close → 4–6 far). */
export function resolveScenePixelSize(px, camera, playerPos, rig) {
  const near = px.pixelSizeNear ?? px.pixelSize ?? 3;
  const farMin = px.pixelSizeFarMin ?? 4;
  const farMax = px.pixelSizeFarMax ?? 6;
  let t = 0;
  if (rig?.mode === 'iso') {
    const dist = rig.getIsoDistance?.() ?? camera.position.distanceTo(playerPos);
    t = THREE.MathUtils.smoothstep(dist, px.zoomNear ?? 9, px.zoomFar ?? 19);
  } else {
    const dist = camera.position.distanceTo(playerPos);
    t = THREE.MathUtils.smoothstep(dist, px.followNear ?? 2.8, px.followFar ?? 8.5);
  }
  const farPx = THREE.MathUtils.lerp(farMin, farMax, t);
  return THREE.MathUtils.lerp(near, farPx, t);
}

/** Screen-grid snap for moving objects (pixelation example). Restores after render. */
export function beginPixelObjectSnap(cfg, renderer, camera, playerGroup, pixelSizeOverride) {
  const px = cfg.pixelate;
  const snap = cfg.pixelSnap;
  if (!px.enabled || !snap.enabled || !snap.pixelAlignedObjects || !playerGroup) {
    return false;
  }
  saved.playerPos.copy(playerGroup.position);
  saved.playerRot.copy(playerGroup.rotation);

  const size = renderer.getSize(new THREE.Vector2());
  const block = Math.max(1, pixelSizeOverride ?? px.pixelSizeNear ?? px.pixelSize);
  const pixelsW = Math.max(1, Math.floor(size.x / block));
  const pixelsH = Math.max(1, Math.floor(size.y / block));
  const worldW = getWorldScreenWidth(camera);
  const worldH = getWorldScreenHeight(camera);
  pixelAlignObject(playerGroup, camera, worldW / pixelsW, worldH / pixelsH);

  if (snap.rotationSnap > 0) snapObjectRotation(playerGroup, camera, snap.rotationSnap);
  return true;
}

export function endPixelObjectSnap(playerGroup, didSnap) {
  if (!didSnap || !playerGroup) return;
  playerGroup.position.copy(saved.playerPos);
  playerGroup.rotation.copy(saved.playerRot);
}

function getWorldScreenWidth(camera) {
  if (camera.isPerspectiveCamera) {
    const dist = Math.max(0.1, camera.position.length());
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const h = 2 * Math.tan(vFov / 2) * dist;
    return h * camera.aspect;
  }
  return (camera.right - camera.left) / camera.zoom;
}

function getWorldScreenHeight(camera) {
  if (camera.isPerspectiveCamera) {
    const dist = Math.max(0.1, camera.position.length());
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    return 2 * Math.tan(vFov / 2) * dist;
  }
  return (camera.top - camera.bottom) / camera.zoom;
}

function pixelAlignObject(object, camera, pixelWidth, pixelHeight) {
  camera.getWorldQuaternion(camRot);
  camRight.set(1, 0, 0).applyQuaternion(camRot);
  camUp.set(0, 1, 0).applyQuaternion(camRot);
  camForward.set(0, 0, -1).applyQuaternion(camRot);

  const pos = object.position;
  const posRight = pos.dot(camRight);
  const posUp = pos.dot(camUp);
  const posForward = pos.dot(camForward);

  const snappedRight = Math.round(posRight / pixelWidth) * pixelWidth;
  const snappedUp = Math.round(posUp / pixelHeight) * pixelHeight;

  pos.set(0, 0, 0);
  pos.addScaledVector(camRight, snappedRight);
  pos.addScaledVector(camUp, snappedUp);
  pos.addScaledVector(camForward, posForward);
}

function snapObjectRotation(object, camera, incrementDegrees) {
  const increment = THREE.MathUtils.degToRad(incrementDegrees);
  camera.getWorldQuaternion(camRot);
  const relative = camRot.clone().invert().multiply(object.quaternion);
  const euler = new THREE.Euler().setFromQuaternion(relative);
  euler.x = Math.round(euler.x / increment) * increment;
  euler.y = Math.round(euler.y / increment) * increment;
  euler.z = Math.round(euler.z / increment) * increment;
  relative.setFromEuler(euler);
  object.quaternion.copy(camRot.multiply(relative));
}