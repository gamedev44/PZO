import * as THREE from 'three/webgpu';
import { applySurfaceSnap } from './playerGround.js';

export const SPAWN_EDITOR_ID = 'editor_spawn_point';

export function ensureWorldSpawnEditor(cfg) {
  if (!cfg.world) cfg.world = {};
  if (!cfg.world.spawnEditor) {
    cfg.world.spawnEditor = { enabled: false, levelId: cfg.world.levelId, x: 0, y: 0, z: 0, facing: 0 };
  }
}

export function createSpawnMarker() {
  const group = new THREE.Group();
  const diskMat = new THREE.MeshStandardMaterial({
    color: 0x2ee86a,
    emissive: 0x0d6b2a,
    emissiveIntensity: 0.55,
    roughness: 0.35,
    metalness: 0.2,
  });
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xb8ffe0,
    emissive: 0x2ee86a,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.85,
    roughness: 0.2,
  });
  const disk = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.1, 32), diskMat);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.06, 12, 32), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.06;
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.55, 14), diskMat.clone());
  arrow.rotation.x = Math.PI / 2;
  arrow.position.set(0, 0.12, 0.55);
  group.add(disk, ring, arrow);
  group.userData.editorKind = 'spawn';
  group.userData.markerMaterials = [diskMat, ringMat, arrow.material];
  return group;
}

export function setSpawnMarkerActiveVisual(group, active) {
  const mats = group?.userData?.markerMaterials;
  if (!mats) return;
  const color = active ? 0x2ee86a : 0x6b7280;
  const emissive = active ? 0x0d6b2a : 0x222222;
  for (const m of mats) {
    m.color.setHex(color);
    m.emissive.setHex(emissive);
    m.emissiveIntensity = active ? 0.55 : 0.1;
  }
}

export function writeSpawnToConfig(cfg, levelId, { enabled, position, rotationY }) {
  ensureWorldSpawnEditor(cfg);
  cfg.world.spawnEditor = {
    enabled: !!enabled,
    levelId,
    x: position.x,
    y: position.y,
    z: position.z,
    facing: rotationY ?? 0,
  };
}

export function resolveGameplaySpawn(cfg, fallback = null) {
  ensureWorldSpawnEditor(cfg);
  const ov = cfg.world.spawnEditor;
  if (ov?.enabled && ov.levelId === cfg.world?.levelId) {
    return { x: ov.x, y: ov.y ?? 0, z: ov.z, facing: ov.facing ?? 0 };
  }
  return fallback;
}

export function applySpawnToPlayer(player, spawn, { surfaces, footOffset, scene } = {}) {
  if (!player || !spawn) return;
  player.position.set(spawn.x, spawn.y ?? 0, spawn.z);
  if (surfaces?.length) {
    applySurfaceSnap(
      player.position,
      footOffset ?? player.footOffset ?? 0,
      surfaces,
      0,
      0,
      scene,
    );
  }
  if (spawn.facing != null) player.group.rotation.y = spawn.facing;
}