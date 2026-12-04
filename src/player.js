import * as THREE from 'three/webgpu';
import { getPlayerCharacter } from './config.js';
import { measureFootOffset } from './playerGround.js';

function clipsForPreset(gltf, clips) {
  const anims = gltf.animations;
  if (!anims.length) return null;
  if (clips.mode === 'index') {
    return {
      Idle: anims[clips.Idle],
      Walk: anims[clips.Walk],
      Run: anims[clips.Run],
    };
  }
  const byName = (name) => anims.find((a) => a.name === name);
  const fallback = clips.fallback ? byName(clips.fallback) : null;
  const pick = (name) => byName(name) || fallback || anims[0];
  return { Idle: pick(clips.Idle), Walk: pick(clips.Walk), Run: pick(clips.Run) };
}

const UP = new THREE.Vector3(0, 1, 0);
const camRight = new THREE.Vector3();
const camUp = new THREE.Vector3();
const camFwd = new THREE.Vector3();
function worldLimit(cfg) {
  return cfg.world?.levelId === 'neighborhood' ? 55 : 24;
}

function unwrap(r) {
  return Math.atan2(Math.sin(r), Math.cos(r));
}

// Pushes the character circle out of every box and circle collider.
function resolve(pos, r, col, cfg) {
  for (let pass = 0; pass < 2; pass++) {
    for (const b of col.boxes) {
      const cx = THREE.MathUtils.clamp(pos.x, b.minX, b.maxX);
      const cz = THREE.MathUtils.clamp(pos.z, b.minZ, b.maxZ);
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        const k = (r - d) / d;
        pos.x += dx * k;
        pos.z += dz * k;
      } else {
        const left = pos.x - b.minX;
        const right = b.maxX - pos.x;
        const down = pos.z - b.minZ;
        const up = b.maxZ - pos.z;
        const m = Math.min(left, right, down, up);
        if (m === left) pos.x = b.minX - r;
        else if (m === right) pos.x = b.maxX + r;
        else if (m === down) pos.z = b.minZ - r;
        else pos.z = b.maxZ + r;
      }
    }
    for (const c of col.circles) {
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      const rr = r + c.r;
      const d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr || d2 < 1e-10) continue;
      const d = Math.sqrt(d2);
      const k = (rr - d) / d;
      pos.x += dx * k;
      pos.z += dz * k;
    }
  }
  const lim = worldLimit(cfg);
  pos.x = THREE.MathUtils.clamp(pos.x, -lim, lim);
  pos.z = THREE.MathUtils.clamp(pos.z, -lim, lim);
}

export function createPlayer(scene, gltf, cfg, colliders, spawn = null) {
  const preset = getPlayerCharacter();
  const model = gltf.scene;
  const group = new THREE.Group();
  group.add(model);
  model.rotation.y = preset.modelYaw;
  group.rotation.y = preset.groupYaw;
  if (preset.scale !== 1) model.scale.setScalar(preset.scale);
  if (spawn) group.position.set(spawn.x, spawn.y ?? 0, spawn.z);
  else group.position.set(-1.6, 0, 0);
  scene.add(group);

  model.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
    if (preset.materials !== 'soldier') return;
    if (object.name === 'vanguard_Mesh') {
      object.material.metalness = 1.0;
      object.material.roughness = 0.2;
      object.material.color.set(1, 1, 1);
      object.material.metalnessMap = object.material.map;
    } else {
      object.material.metalness = 1;
      object.material.roughness = 0;
      object.material.transparent = true;
      object.material.opacity = 0.8;
      object.material.color.set(1, 1, 1);
    }
  });

  const skeleton = new THREE.SkeletonHelper(model);
  skeleton.visible = cfg.player.skeleton;
  scene.add(skeleton);

  const mixer = new THREE.AnimationMixer(model);
  const resolved = clipsForPreset(gltf, preset.clips);
  const actions = {
    Idle: mixer.clipAction(resolved.Idle),
    Walk: mixer.clipAction(resolved.Walk),
    Run: mixer.clipAction(resolved.Run),
  };
  for (const name in actions) {
    actions[name].enabled = true;
    actions[name].setEffectiveTimeScale(1);
    if (name !== 'Idle') actions[name].setEffectiveWeight(0);
  }
  actions.Idle.play();

  const player = {
    group,
    model,
    skeleton,
    position: group.position,
    current: 'Idle',
    footOffset: cfg.player.footOffset ?? measureFootOffset(group),
  };

  const ease = new THREE.Vector3();
  const rot = new THREE.Quaternion();
  const before = new THREE.Vector3();
  const setWeight = (action, w) => {
    action.enabled = true;
    action.setEffectiveTimeScale(1);
    action.setEffectiveWeight(w);
  };

  // key: [forward/back, left/right, run]. mode: 'follow' (camera-relative) or 'iso' (grid-aligned).
  player.update = (dt, key, mode, camera, azimuth, walkMul = 1) => {
    const active = key[0] !== 0 || key[1] !== 0;
    const play = active ? (key[2] ? 'Run' : 'Walk') : 'Idle';

    if (player.current !== play) {
      const cur = actions[play];
      const old = actions[player.current];
      const fade = cfg.player.fadeDuration;
      player.current = play;
      if (cfg.player.syncTransitions) {
        cur.reset();
        cur.weight = 1.0;
        cur.stopFading();
        old.stopFading();
        if (play !== 'Idle') cur.time = old.time * (cur.getClip().duration / old.getClip().duration);
        old._scheduleFading(fade, old.getEffectiveWeight(), 0);
        cur._scheduleFading(fade, cur.getEffectiveWeight(), 1);
        cur.play();
      } else {
        setWeight(cur, 1.0);
        old.fadeOut(fade);
        cur.reset().fadeIn(fade).play();
      }
    }

    if (player.current !== 'Idle') {
      const speed = (player.current === 'Run' ? cfg.player.runVelocity : cfg.player.walkVelocity) * Math.max(0.2, walkMul);
      let faceAngle;
      if (mode === 'iso') {
        camera.matrixWorld.extractBasis(camRight, camUp, camFwd);
        camUp.set(camUp.x, 0, camUp.z);
        camRight.set(camRight.x, 0, camRight.z);
        if (camUp.lengthSq() < 1e-10) camUp.set(0, 0, -1);
        else camUp.normalize();
        if (camRight.lengthSq() < 1e-10) camRight.set(1, 0, 0);
        else camRight.normalize();
        ease.set(0, 0, 0);
        ease.addScaledVector(camUp, -key[0]);
        ease.addScaledVector(camRight, key[1]);
        ease.multiplyScalar(speed * dt);
        faceAngle = Math.atan2(ease.x, ease.z) + (cfg.player.isoFacingOffset ?? 0);
      } else {
        ease.set(key[1], 0, key[0]).multiplyScalar(speed * dt);
        faceAngle = unwrap(Math.atan2(ease.x, ease.z) + azimuth);
        ease.applyAxisAngle(UP, azimuth);
      }
      rot.setFromAxisAngle(UP, faceAngle);

      before.copy(player.position);
      player.position.add(ease);
      resolve(player.position, cfg.player.radius, colliders, cfg);

      if (mode === 'follow') {
        ease.copy(player.position).sub(before);
        camera.position.add(ease);
      }
      group.quaternion.rotateTowards(rot, cfg.player.rotateSpeed);
    }
    mixer.update(dt);
  };

  return player;
}
