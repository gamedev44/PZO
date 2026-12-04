/** Mesh names from leoawen/fluffytree-threejs `landscape-glb.glb`. */
export const FLUFFY_GRASS_MESH = 'Landscape005_1';
export const FLUFFY_CANOPY_PREFIXES = ['NOVA COPA', 'NOVA_COPA'];
export const FLUFFY_TRUNK_PREFIX = 'Tronco';
export const FLUFFY_GLB_URL = 'assets/models/gltf/fluffy/landscape-glb.glb';
export const FLUFFY_DEMO_HDRI_URL = 'assets/textures/equirectangular/golden_gate_hills_1k.hdr';

/** @param {import('three').GLTF} gltf */
export function extractFluffyGltfAssets(gltf) {
  let grassAlphaMap = null;
  let canopySampleMap = null;
  const meshNames = [];
  gltf?.scene?.traverse((o) => {
    if (!o.isMesh) return;
    meshNames.push(o.name);
    if (o.name === FLUFFY_GRASS_MESH && o.material) {
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      grassAlphaMap = m.map ?? m.alphaMap ?? grassAlphaMap;
    }
    if (!canopySampleMap && FLUFFY_CANOPY_PREFIXES.some((p) => o.name.startsWith(p)) && o.material) {
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      canopySampleMap = m.map ?? m.alphaMap ?? null;
    }
  });
  return { grassAlphaMap, canopySampleMap, meshNames };
}