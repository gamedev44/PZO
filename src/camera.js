import * as THREE from 'three/webgpu';

const DEG = Math.PI / 180;
const tmpTarget = new THREE.Vector3();
const tmpDesired = new THREE.Vector3();
const tmpWorld = new THREE.Vector3();

// Two camera modes share one set of keys (WASD / arrows):
//  follow: the walk example's orbit camera. Drag to orbit, camera-relative movement.
//  iso:    a fixed 45 degree isometric view (inspired by Project Zomboid). Movement follows the grid
//          axes so W/A/S/D run diagonally on screen, and the wheel zooms.
export function createCameraRig(camera, orbit, canvas, cfg) {
  let dist = THREE.MathUtils.clamp(
    cfg.camera.isoDistance ?? 18,
    cfg.camera.isoMin,
    cfg.camera.isoMax,
  );
  cfg.camera.isoDistance = dist;
  let focus = null;

  canvas.addEventListener('wheel', (e) => {
    if (cfg.camera.mode !== 'iso') return;
    e.preventDefault();
    dist = THREE.MathUtils.clamp(dist + e.deltaY * 0.01, cfg.camera.isoMin, cfg.camera.isoMax);
  }, { passive: false });

  const rig = {
    get mode() {
      return cfg.camera.mode;
    },
    set(mode) {
      cfg.camera.mode = mode;
      orbit.enabled = mode === 'follow';
      if (mode === 'iso') focus = null;
    },
    toggle() {
      rig.set(cfg.camera.mode === 'follow' ? 'iso' : 'follow');
    },
    getIsoDistance() {
      return dist;
    },
    update(dt, playerPos) {
      const k = 1 - Math.exp(-cfg.camera.smoothing * dt);
      if (cfg.camera.mode === 'follow') {
        orbit.target.set(playerPos.x, playerPos.y + 1, playerPos.z);
        camera.fov = THREE.MathUtils.lerp(camera.fov, cfg.camera.followFov, k);
        camera.updateProjectionMatrix();
        orbit.update();
        return;
      }
      tmpTarget.set(playerPos.x, playerPos.y + 0.9, playerPos.z);
      if (!focus) focus = new THREE.Vector3().copy(tmpTarget);
      focus.lerp(tmpTarget, k);

      const yaw = cfg.camera.isoYaw * DEG;
      const pitch = cfg.camera.isoPitch * DEG;
      const horizontal = Math.cos(pitch) * dist;
      const vertical = Math.sin(pitch) * dist;
      tmpDesired.set(Math.sin(yaw) * horizontal, vertical, Math.cos(yaw) * horizontal).add(focus);
      camera.position.lerp(tmpDesired, k);
      camera.fov = THREE.MathUtils.lerp(camera.fov, cfg.camera.isoFov, k);
      camera.updateProjectionMatrix();
      camera.lookAt(focus);
    },
    // Fades walls and glazing that sit between the isometric camera and the player.
    cutaway(dt, meshes, playerPos) {
      if (cfg.camera.mode !== 'iso' || !cfg.camera.cutaway) return;
      const k = 1 - Math.exp(-10 * dt);
      const iso = true;
      const dPlayer = playerPos.distanceTo(camera.position);
      for (const m of meshes) {
        let target = 1;
        if (iso) {
          m.getWorldPosition(tmpWorld);
          if (tmpWorld.distanceTo(camera.position) < dPlayer - 0.6) target = cfg.camera.cutawayOpacity;
        }
        m.material.opacity = THREE.MathUtils.lerp(m.material.opacity, target, k);
      }
    },
  };

  rig.set(cfg.camera.mode);
  return rig;
}
