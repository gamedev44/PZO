import * as THREE from 'three/webgpu';

/** One LightProbeGrid covering the whole level (Three.js recommended static GI). */
export const LEVEL_PROBE_LAYOUTS = {
  neighborhood: {
    position: new THREE.Vector3(-2, 4.2, 2),
    size: new THREE.Vector3(72, 11, 72),
    resolution: [5, 3, 5],
    bakeFar: 42,
  },
  greenhouse: {
    position: new THREE.Vector3(0, 2.5, 0),
    size: new THREE.Vector3(18, 6, 14),
    resolution: [4, 3, 4],
    bakeFar: 22,
  },
};

export function getLevelProbeLayout(levelId) {
  return LEVEL_PROBE_LAYOUTS[levelId] ?? LEVEL_PROBE_LAYOUTS.greenhouse;
}