import * as THREE from 'three/webgpu';

const camRight = new THREE.Vector3();
const camUp = new THREE.Vector3();
const camForward = new THREE.Vector3();
const camRot = new THREE.Quaternion();
const camPos = new THREE.Vector3();
const offset = new THREE.Vector3();
const spherical = new THREE.Spherical();
const posBeforeSnap = new THREE.Vector3();
const snapWorldDelta = new THREE.Vector3();

const saved = {
  playerPos: new THREE.Vector3(),
  playerRot: new THREE.Euler(),
  cameraPos: new THREE.Vector3(),
  cameraQuat: new THREE.Quaternion(),
  cameraZoom: 1,
  orthoFrustum: { left: 0, right: 0, top: 0, bottom: 0 },
};

export function resolveScenePixelSize(px, camera, playerPos, rig) {
  if (px.enabled === false) return 1;
  const base = px.pixelSize ?? px.pixelSizeNear ?? 6;
  if (!px.dynamicPixelSize) return Math.max(1, Math.round(base));
  const near = px.pixelSizeNear ?? base;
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
  return Math.max(1, Math.round(THREE.MathUtils.lerp(near, farPx, t)));
}

export function pixelAlignFrustum(camera, aspectRatio, pixelsPerScreenWidth, pixelsPerScreenHeight) {
  if (!camera.isOrthographicCamera) return false;
  const worldScreenWidth = (camera.right - camera.left) / camera.zoom;
  const worldScreenHeight = (camera.top - camera.bottom) / camera.zoom;
  const pixelWidth = worldScreenWidth / pixelsPerScreenWidth;
  const pixelHeight = worldScreenHeight / pixelsPerScreenHeight;

  camera.getWorldPosition(camPos);
  camera.getWorldQuaternion(camRot);
  camRight.set(1, 0, 0).applyQuaternion(camRot);
  camUp.set(0, 1, 0).applyQuaternion(camRot);

  const camPosRight = camPos.dot(camRight);
  const camPosUp = camPos.dot(camUp);
  const camPosRightPx = camPosRight / pixelWidth;
  const camPosUpPx = camPosUp / pixelHeight;
  const fractX = camPosRightPx - Math.round(camPosRightPx);
  const fractY = camPosUpPx - Math.round(camPosUpPx);

  camera.left = -aspectRatio - fractX * pixelWidth;
  camera.right = aspectRatio - fractX * pixelWidth;
  camera.top = 1.0 - fractY * pixelHeight;
  camera.bottom = -1.0 - fractY * pixelHeight;
  camera.updateProjectionMatrix();
  return true;
}

/** Perspective / iso: snap camera position on screen pixel grid (Kody panning). */
export function pixelAlignCameraTranslation(camera, pixelWidth, pixelHeight) {
  camera.getWorldQuaternion(camRot);
  camRight.set(1, 0, 0).applyQuaternion(camRot);
  camUp.set(0, 1, 0).applyQuaternion(camRot);
  camForward.set(0, 0, -1).applyQuaternion(camRot);

  const pos = camera.position;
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

export function pixelAlignCamera(camera, target, rotationIncrementDegrees, zoomIncrement) {
  if (rotationIncrementDegrees > 0 && target) {
    const inc = THREE.MathUtils.degToRad(rotationIncrementDegrees);
    offset.subVectors(camera.position, target);
    spherical.setFromVector3(offset);
    spherical.theta = Math.round(spherical.theta / inc) * inc;
    spherical.phi = Math.round(spherical.phi / inc) * inc;
    spherical.makeSafe();
    offset.setFromSpherical(spherical);
    camera.position.copy(target).add(offset);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
  }
  if (zoomIncrement > 0 && camera.isOrthographicCamera) {
    camera.zoom = Math.max(zoomIncrement, Math.round(camera.zoom / zoomIncrement) * zoomIncrement);
    camera.updateProjectionMatrix();
  }
}

export function resetOrthographicFrustum(camera, aspectRatio) {
  if (!camera.isOrthographicCamera) return;
  camera.left = -aspectRatio;
  camera.right = aspectRatio;
  camera.top = 1;
  camera.bottom = -1;
  camera.updateProjectionMatrix();
}

function getWorldScreenWidth(camera) {
  if (camera.isPerspectiveCamera) {
    const dist = Math.max(0.1, camera.position.distanceTo(new THREE.Vector3(0, 0, 0)));
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    return 2 * Math.tan(vFov / 2) * dist * camera.aspect;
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

/** Snap on the ground plane (XZ) using camera-right / camera-forward — avoids Y jitter while walking. */
function pixelAlignObject(object, camera, pixelWidth, pixelHeight) {
  camera.getWorldQuaternion(camRot);
  camRight.set(1, 0, 0).applyQuaternion(camRot);
  camForward.set(0, 0, -1).applyQuaternion(camRot);
  camRight.y = 0;
  camForward.y = 0;
  if (camRight.lengthSq() < 1e-10) camRight.set(1, 0, 0);
  else camRight.normalize();
  if (camForward.lengthSq() < 1e-10) camForward.set(0, 0, -1);
  else camForward.normalize();

  const y = object.position.y;
  const pos = object.position;
  const alongR = pos.x * camRight.x + pos.z * camRight.z;
  const alongF = pos.x * camForward.x + pos.z * camForward.z;
  const snappedR = Math.round(alongR / pixelWidth) * pixelWidth;
  const snappedF = Math.round(alongF / pixelHeight) * pixelHeight;
  pos.x = camRight.x * snappedR + camForward.x * snappedF;
  pos.z = camRight.z * snappedR + camForward.z * snappedF;
  pos.y = y;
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

/**
 * Pre-render snap (restored after render) — matches three.js webgl_postprocessing_pixel flow.
 */
export function beginPixelFrameSnap(cfg, renderer, camera, {
  playerGroup, orbit, rig, pixelSize, isoFocus, playerMoving = false,
} = {}) {
  const px = cfg.pixelate;
  const snap = cfg.pixelSnap;
  if (!px?.enabled || !snap?.enabled) return { active: false };

  const size = renderer.getSize(new THREE.Vector2());
  const block = Math.max(1, pixelSize ?? px.pixelSize ?? 6);
  const pixelsW = Math.max(1, Math.floor(size.x / block));
  const pixelsH = Math.max(1, Math.floor(size.y / block));
  const aspect = size.x / size.y;

  saved.cameraPos.copy(camera.position);
  saved.cameraQuat.copy(camera.quaternion);
  saved.cameraZoom = camera.zoom;

  if (camera.isOrthographicCamera) {
    saved.orthoFrustum.left = camera.left;
    saved.orthoFrustum.right = camera.right;
    saved.orthoFrustum.top = camera.top;
    saved.orthoFrustum.bottom = camera.bottom;
  }

  const worldW = getWorldScreenWidth(camera);
  const worldH = getWorldScreenHeight(camera);
  const pixelW = worldW / pixelsW;
  const pixelH = worldH / pixelsH;

  const orbitTarget = rig?.mode === 'iso' && isoFocus ? isoFocus : orbit?.target;

  if (snap.cameraRotationSnap > 0 || snap.cameraZoomSnap > 0) {
    pixelAlignCamera(camera, orbitTarget, snap.cameraRotationSnap || 0, snap.cameraZoomSnap || 0);
  }

  const couplePanningToPlayer = snap.pixelAlignedPanning && snap.pixelAlignedObjects && playerGroup;

  if (snap.pixelAlignedPanning && !couplePanningToPlayer) {
    if (camera.isOrthographicCamera) {
      pixelAlignFrustum(camera, aspect, pixelsW, pixelsH);
    } else {
      pixelAlignCameraTranslation(camera, pixelW, pixelH);
    }
  }

  let objectSnapped = false;
  const snapPlayerObject = snap.pixelAlignedObjects && playerGroup
    && (snap.snapWhileMoving || !playerMoving);
  if (snapPlayerObject) {
    saved.playerPos.copy(playerGroup.position);
    saved.playerRot.copy(playerGroup.rotation);
    posBeforeSnap.copy(playerGroup.position);
    pixelAlignObject(playerGroup, camera, pixelW, pixelH);
    if (snap.rotationSnap > 0) snapObjectRotation(playerGroup, camera, snap.rotationSnap);
    if (couplePanningToPlayer) {
      snapWorldDelta.subVectors(playerGroup.position, posBeforeSnap);
      if (snapWorldDelta.lengthSq() > 1e-12) camera.position.add(snapWorldDelta);
    }
    objectSnapped = true;
  }

  return { active: true, objectSnapped, aspect };
}

export function endPixelFrameSnap(camera, playerGroup, state) {
  if (!state?.active) return;
  if (state.objectSnapped && playerGroup) {
    playerGroup.position.copy(saved.playerPos);
    playerGroup.rotation.copy(saved.playerRot);
  }
  camera.position.copy(saved.cameraPos);
  camera.quaternion.copy(saved.cameraQuat);
  camera.zoom = saved.cameraZoom;
  if (camera.isOrthographicCamera) {
    camera.left = saved.orthoFrustum.left;
    camera.right = saved.orthoFrustum.right;
    camera.top = saved.orthoFrustum.top;
    camera.bottom = saved.orthoFrustum.bottom;
  }
  camera.updateProjectionMatrix();
}

/** @deprecated use beginPixelFrameSnap */
export function beginPixelObjectSnap(cfg, renderer, camera, playerGroup, pixelSizeOverride) {
  const r = beginPixelFrameSnap(cfg, renderer, camera, { playerGroup, pixelSize: pixelSizeOverride });
  return r.active && r.objectSnapped;
}

/** @deprecated use endPixelFrameSnap */
export function endPixelObjectSnap(playerGroup, didSnap) {
  if (!didSnap || !playerGroup) return;
  playerGroup.position.copy(saved.playerPos);
  playerGroup.rotation.copy(saved.playerRot);
}