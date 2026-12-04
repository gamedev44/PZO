import * as THREE from 'three/webgpu';

const raycaster = new THREE.Raycaster();
const origin = new THREE.Vector3();
const target = new THREE.Vector3();
const dir = new THREE.Vector3();
const ndc = new THREE.Vector3();
const ndcR = new THREE.Vector3();
const ndcU = new THREE.Vector3();
const offset = new THREE.Vector3();

/** Layer 1: player-only pass for the wall lens post effect. */
export function attachPlayerLensLayer(player) {
  player.group.traverse((o) => o.layers.enable(1));
}

export function createPlayerLensCamera(mainCamera) {
  const cam = mainCamera.clone();
  cam.layers.disableAll();
  cam.layers.enable(1);
  return cam;
}

export function createPlayerLensController(cfg, playerCamera, uniforms) {
  let strength = 0;

  return {
    playerCamera,
    update(dt, mainCamera, playerPos, occluders) {
      const c = cfg.playerIndicator;
      if (!uniforms) return;

      playerCamera.position.copy(mainCamera.position);
      playerCamera.quaternion.copy(mainCamera.quaternion);
      playerCamera.projectionMatrix.copy(mainCamera.projectionMatrix);
      playerCamera.projectionMatrixInverse.copy(mainCamera.projectionMatrixInverse);
      playerCamera.matrixWorld.copy(mainCamera.matrixWorld);
      playerCamera.matrixWorldInverse.copy(mainCamera.matrixWorldInverse);

      if (!c.enabled) {
        strength = THREE.MathUtils.lerp(strength, 0, 1 - Math.exp(-12 * dt));
        uniforms.strength.value = strength;
        return;
      }

      target.set(playerPos.x, playerPos.y + c.aimHeight, playerPos.z);
      origin.copy(mainCamera.position);
      dir.subVectors(target, origin);
      const dist = dir.length();
      let occluded = false;
      if (dist > 0.2) {
        dir.multiplyScalar(1 / dist);
        raycaster.set(origin, dir);
        raycaster.near = 0.15;
        raycaster.far = Math.max(raycaster.near, dist - c.clearance);
        occluded = raycaster.intersectObjects(occluders, false).length > 0;
      }

      ndc.copy(target).project(mainCamera);
      uniforms.center.value.set(ndc.x * 0.5 + 0.5, ndc.y * 0.5 + 0.5);

      const scale = Math.max(0.85, c.radiusScale ?? 1);
      const halfW = (c.bodyHalfW ?? 0.42) * c.lensWorldRadius;
      const halfH = (c.bodyHalfH ?? 0.78) * c.lensWorldRadius;

      offset.set(halfW, 0, 0);
      ndcR.copy(target).add(offset).project(mainCamera);
      const aspectX = Math.max(0.035, Math.abs(ndcR.x - ndc.x) * 0.5 * scale);

      offset.set(0, halfH, 0);
      ndcU.copy(target).add(offset).project(mainCamera);
      const aspectY = Math.max(0.05, Math.abs(ndcU.y - ndc.y) * 0.5 * scale);

      if (uniforms.aspect) uniforms.aspect.value.set(aspectX, aspectY);
      uniforms.radius.value = Math.max(aspectX, aspectY) * 1.04;
      uniforms.edge.value = c.edgeSoft;
      uniforms.dither.value = c.dither;
      if (uniforms.rimDark) uniforms.rimDark.value = c.rimDarken ?? 0.4;

      const k = 1 - Math.exp(-12 * dt);
      strength = THREE.MathUtils.lerp(strength, occluded ? 1 : 0, k);
      uniforms.strength.value = strength * c.opacity;
    },
  };
}