import * as THREE from 'three/webgpu';

const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _hit = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _toPt = new THREE.Vector3();
const _frustum = new THREE.Frustum();
const _proj = new THREE.Matrix4();

const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function intersectGround(ndcX, ndcY, camera, out, yPlane = 0) {
  if (yPlane !== 0) GROUND.constant = -yPlane;
  else GROUND.constant = 0;
  _ndc.set(ndcX, ndcY);
  _ray.setFromCamera(_ndc, camera);
  return _ray.ray.intersectPlane(GROUND, out) ? out : null;
}

function inView(pt, frustum, forward, camPos, maxDist, minDot) {
  _toPt.subVectors(pt, camPos);
  const dist = _toPt.length();
  if (dist > maxDist || dist < 0.05) return false;
  _toPt.multiplyScalar(1 / dist);
  if (_toPt.dot(forward) < minDot) return false;
  return frustum.containsPoint(pt);
}

/**
 * Fit a probe AABB to what the active camera can see on the ground slab (view-frustum culling).
 */
export function computeFrustumProbeVolume(camera, anchor, cfg) {
  const probes = cfg?.probes ?? cfg ?? {};
  const volY = probes.volumeY ?? 4;
  const baseY = (anchor.y ?? 0) + (probes.followY ?? 2.2) - volY * 0.5;
  const topY = baseY + volY;
  const maxDist = probes.viewDepthMax ?? 24;
  const minFoot = probes.minVolume ?? 3.5;
  const maxW = probes.maxVolumeX ?? 14;
  const maxD = probes.maxVolumeZ ?? 14;
  const minDot = probes.frustumBehindCull ?? 0.12;
  const grid = Math.max(0.25, probes.frustumQuantize ?? 0.5);

  camera.updateMatrixWorld(true);
  camera.getWorldPosition(_camPos);
  camera.getWorldDirection(_forward);

  _proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _frustum.setFromProjectionMatrix(_proj);

  const steps = Math.max(2, probes.frustumSamples ?? 3);
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  let hits = 0;

  for (let i = 0; i <= steps; i++) {
    for (let j = 0; j <= steps; j++) {
      const ndcX = -1 + (2 * i) / steps;
      const ndcY = -1 + (2 * j) / steps;
      for (const yPlane of [baseY, (baseY + topY) * 0.5, topY]) {
        const p = intersectGround(ndcX, ndcY, camera, _hit, yPlane);
        if (!p) continue;
        if (!inView(p, _frustum, _forward, _camPos, maxDist, minDot)) continue;
        minX = Math.min(minX, p.x);
        minZ = Math.min(minZ, p.z);
        maxX = Math.max(maxX, p.x);
        maxZ = Math.max(maxZ, p.z);
        hits++;
      }
    }
  }

  const ax = anchor.x ?? 0;
  const az = anchor.z ?? 0;
  if (hits < 3) {
    minX = ax - minFoot * 0.5;
    maxX = ax + minFoot * 0.5;
    minZ = az - minFoot * 0.5;
    maxZ = az + minFoot * 0.5;
  } else {
    minX = Math.min(minX, ax - minFoot * 0.35);
    maxX = Math.max(maxX, ax + minFoot * 0.35);
    minZ = Math.min(minZ, az - minFoot * 0.35);
    maxZ = Math.max(maxZ, az + minFoot * 0.35);
  }

  let w = Math.max(minFoot, maxX - minX);
  let d = Math.max(minFoot, maxZ - minZ);
  w = Math.min(w, maxW);
  d = Math.min(d, maxD);

  const cx = THREE.MathUtils.clamp((minX + maxX) * 0.5, ax - maxW * 0.35, ax + maxW * 0.35);
  const cz = THREE.MathUtils.clamp((minZ + maxZ) * 0.5, az - maxD * 0.35, az + maxD * 0.35);

  const q = (v) => Math.round(v / grid) * grid;
  const sizeX = q(w);
  const sizeZ = q(d);
  const sizeY = volY;
  const centerY = baseY + sizeY * 0.5;

  let bakeFar = probes.bakeFar ?? 12;
  const corner = Math.max(sizeX, sizeZ, sizeY) * 0.55;
  bakeFar = Math.min(bakeFar, corner + 4, maxDist * 0.65);

  return {
    center: new THREE.Vector3(q(cx), centerY, q(cz)),
    size: [Math.max(minFoot, sizeX), sizeY, Math.max(minFoot, sizeZ)],
    bakeFar,
    hits,
  };
}

export function volumeSignature(vol) {
  const s = vol.size;
  const c = vol.center;
  return `${c.x.toFixed(2)}|${c.y.toFixed(2)}|${c.z.toFixed(2)}|${s[0].toFixed(2)}|${s[1]}|${s[2].toFixed(2)}`;
}