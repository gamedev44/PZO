import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js';

function clipsForPreset(gltf, clips) {
  const anims = gltf.animations;
  if (!anims.length) return null;
  if (clips.mode === 'index') {
    return { Idle: anims[clips.Idle], Walk: anims[clips.Walk], Run: anims[clips.Run] };
  }
  const byName = (name) => anims.find((a) => a.name === name);
  const fallback = clips.fallback ? byName(clips.fallback) : null;
  const pick = (name) => byName(name) || fallback || anims[0];
  return { Idle: pick(clips.Idle), Walk: pick(clips.Walk), Run: pick(clips.Run) };
}

const UP = new THREE.Vector3(0, 1, 0);
const WORLD_LIMIT = 55;

function resolve(pos, r) {
  pos.x = THREE.MathUtils.clamp(pos.x, -WORLD_LIMIT, WORLD_LIMIT);
  pos.z = THREE.MathUtils.clamp(pos.z, -WORLD_LIMIT, WORLD_LIMIT);
}

export function createNeighborhoodPlayer(scene, gltf, cfg, preset) {
  const model = gltf.scene;
  const group = new THREE.Group();
  group.add(model);
  model.rotation.y = preset.modelYaw;
  group.rotation.y = preset.groupYaw;
  if (preset.scale !== 1) model.scale.setScalar(preset.scale);
  group.position.set(-2, 0, 1);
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
  const actions = resolved
    ? {
        Idle: mixer.clipAction(resolved.Idle),
        Walk: mixer.clipAction(resolved.Walk),
        Run: mixer.clipAction(resolved.Run),
      }
    : null;
  if (actions) {
    for (const name in actions) {
      actions[name].enabled = true;
      actions[name].setEffectiveTimeScale(1);
      if (name !== 'Idle') actions[name].setEffectiveWeight(0);
    }
    actions.Idle.play();
  }

  const state = {
    group,
    model,
    skeleton,
    mixer,
    position: group.position,
    current: 'Idle',
    heading: preset.groupYaw,
  };

  const ease = new THREE.Vector3();
  const rot = new THREE.Quaternion();

  state.update = (dt, key, walkMul = 1) => {
    const active = key[0] !== 0 || key[1] !== 0;
    const play = active ? (key[2] ? 'Run' : 'Walk') : 'Idle';

    if (actions && state.current !== play) {
      const cur = actions[play];
      const old = actions[state.current];
      const fade = cfg.player.fadeDuration;
      state.current = play;
      cur.reset().fadeIn(fade).play();
      old.fadeOut(fade);
    }

    if (state.current !== 'Idle') {
      const speed = (state.current === 'Run' ? cfg.player.runVelocity : cfg.player.walkVelocity) * Math.max(0.2, walkMul);
      ease.set(key[1], 0, key[0]).multiplyScalar(speed * dt);
      const angle = Math.atan2(ease.x, ease.z);
      rot.setFromAxisAngle(UP, angle);
      state.position.add(ease);
      resolve(state.position, cfg.player.radius);
      group.quaternion.rotateTowards(rot, cfg.player.rotateSpeed);
    }
    state.heading = group.rotation.y;
    if (mixer) mixer.update(dt);
  };

  return state;
}