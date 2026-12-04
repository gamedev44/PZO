import * as THREE from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const W = 320;
const H = 200;

/** PZ doll slot — WebGL only (second WebGPU renderer white-screens the whole game). */
export async function createHealthDollPreview(canvas, sourceGroup) {
  if (!canvas || !sourceGroup) return null;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: false,
    antialias: true,
    powerPreference: 'low-power',
  });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(W, H, false);
  renderer.setClearColor(0x1c1c1c, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(21, W / H, 0.08, 24);
  camera.position.set(0, 0.88, 3.35);
  camera.lookAt(0, 0.78, 0);

  let clone = null;

  function frameClone(source) {
    if (!source) return;
    if (clone) {
      scene.remove(clone);
      clone.traverse((o) => {
      o.geometry?.dispose?.();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) m.dispose?.();
      }
      });
    }
    try {
      clone = cloneSkinned(source);
    } catch {
      clone = source.clone(true);
    }
    clone.traverse((o) => {
      if (!o.isMesh) return;
      o.material = new THREE.MeshBasicMaterial({
        color: 0x0c0c0c,
        wireframe: true,
        wireframeLinewidth: 1,
      });
      if (o.isSkinnedMesh) o.skeleton?.update?.();
    });
    const box = new THREE.Box3().setFromObject(clone);
    if (box.isEmpty()) {
      scene.remove(clone);
      clone = null;
      return;
    }
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    clone.position.sub(center);
    clone.position.y += size.y * 0.48;
    scene.add(clone);
  }

  frameClone(sourceGroup);

  return {
    rebuild(source) {
      frameClone(source || sourceGroup);
    },
    render() {
      if (!clone) return;
      clone.traverse((o) => {
        if (o.isSkinnedMesh) o.skeleton?.update?.();
      });
      renderer.render(scene, camera);
    },
    dispose() {
      renderer.dispose();
    },
  };
}