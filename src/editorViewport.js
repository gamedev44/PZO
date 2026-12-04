import * as THREE from 'three/webgpu';

const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const move = new THREE.Vector3();
const euler = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Editor viewport — Shift+F1: true freecam (pos + YXZ look). MMB pan anytime in editor.
 */
export function createEditorViewport({ camera, renderer, orbit, rig }) {
  let active = false;
  let editorMove = false;
  let moveSpeed = 14;
  let yaw = 0;
  let pitch = 0;

  let mmbDown = false;
  let rmbDown = false;
  let lastPtrX = 0;
  let lastPtrY = 0;

  const canvas = renderer.domElement;
  let hudEl = null;

  function ensureHud() {
    if (hudEl) return hudEl;
    hudEl = document.createElement('div');
    hudEl.id = 'pzo-editor-fly-hud';
    hudEl.className = 'hidden';
    document.body.appendChild(hudEl);
    return hudEl;
  }

  function refreshHud() {
    const el = ensureHud();
    if (!active || !editorMove) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    el.innerHTML = `Freecam · ${moveSpeed.toFixed(0)} u/s<br>WASD move · RMB look · Q/E down/up · Shift fast · Wheel speed · Shift+F1 off`;
  }

  function readCameraAngles() {
    euler.setFromQuaternion(camera.quaternion, 'YXZ');
    yaw = euler.y;
    pitch = euler.x;
  }

  function writeCameraAngles() {
    camera.rotation.order = 'YXZ';
    camera.rotation.x = pitch;
    camera.rotation.y = yaw;
    camera.rotation.z = 0;
  }

  function syncOrbitTarget() {
    if (!orbit?.target) return;
    camera.getWorldDirection(forward);
    orbit.target.copy(camera.position).addScaledVector(forward, 12);
  }

  function panCameraScreen(dx, dy) {
    camera.updateMatrixWorld();
    right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    forward.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    const scale = Math.max(0.01, moveSpeed * 0.004);
    camera.position.addScaledVector(right, -dx * scale);
    camera.position.addScaledVector(forward, dy * scale);
    syncOrbitTarget();
  }

  function onPointerDown(e) {
    if (!active) return;
    if (e.button === 1) {
      e.preventDefault();
      mmbDown = true;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
    }
    if (e.button === 2 && editorMove) {
      e.preventDefault();
      rmbDown = true;
      readCameraAngles();
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
      canvas.setPointerCapture?.(e.pointerId);
    }
  }

  function onPointerUp(e) {
    if (e.button === 1) mmbDown = false;
    if (e.button === 2) {
      rmbDown = false;
      try {
        canvas.releasePointerCapture?.(e.pointerId);
      } catch {
        /* ok */
      }
    }
  }

  function onPointerMove(e) {
    if (!active) return;
    const dx = e.clientX - lastPtrX;
    const dy = e.clientY - lastPtrY;
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;

    if (editorMove && rmbDown) {
      yaw -= dx * 0.004;
      pitch -= dy * 0.004;
      writeCameraAngles();
      syncOrbitTarget();
      return;
    }
    if (mmbDown) panCameraScreen(dx, dy);
  }

  function onWheel(e) {
    if (!active || !editorMove) return;
    e.preventDefault();
    const f = e.deltaY > 0 ? 0.9 : 1.1;
    moveSpeed = THREE.MathUtils.clamp(moveSpeed * f, 2, 120);
    refreshHud();
  }

  function captureState() {
    readCameraAngles();
    return {
      position: camera.position.toArray(),
      rotation: [camera.rotation.x, camera.rotation.y, camera.rotation.z],
      yaw,
      pitch,
      editorMove,
      moveSpeed,
      orbitTarget: orbit?.target ? orbit.target.toArray() : null,
    };
  }

  function applyState(state) {
    if (!state) return;
    camera.position.fromArray(state.position);
    if (state.rotation) {
      camera.rotation.order = 'YXZ';
      camera.rotation.set(state.rotation[0], state.rotation[1], state.rotation[2]);
      readCameraAngles();
    } else {
      yaw = state.yaw ?? yaw;
      pitch = state.pitch ?? pitch;
      writeCameraAngles();
    }
    moveSpeed = state.moveSpeed ?? moveSpeed;
    editorMove = !!state.editorMove;
    if (state.orbitTarget && orbit?.target) orbit.target.fromArray(state.orbitTarget);
    syncOrbitTarget();
    refreshHud();
  }

  function setEditorActive(on) {
    if (active === on) return;
    active = on;
    if (on) {
      orbit.enabled = false;
      readCameraAngles();
      syncOrbitTarget();
    } else {
      editorMove = false;
      mmbDown = false;
      rmbDown = false;
      orbit.enabled = rig?.mode === 'follow';
      syncOrbitTarget();
      refreshHud();
    }
  }

  function toggleEditorMove() {
    if (!active) setEditorActive(true);
    editorMove = !editorMove;
    if (editorMove) {
      readCameraAngles();
      orbit.enabled = false;
      syncOrbitTarget();
    }
    refreshHud();
    return editorMove;
  }

  function isEditorMove() {
    return editorMove;
  }

  function blocksCameraRig() {
    return active;
  }

  function update(dt, keys, held) {
    if (!active || !editorMove) return;

    const fwd = keys[0];
    const str = keys[1];
    const boost = keys[2] ? 2.5 : 1;
    const vert = (held?.has('KeyE') ? 1 : 0) - (held?.has('KeyQ') ? 1 : 0);

    if (!fwd && !str && !vert) return;

    writeCameraAngles();
    camera.updateMatrixWorld();
    camera.getWorldDirection(forward);
    right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();

    move.set(0, 0, 0);
    move.addScaledVector(forward, -fwd);
    move.addScaledVector(right, str);
    if (vert) move.y += vert;

    if (move.lengthSq() === 0) return;
    move.normalize().multiplyScalar(moveSpeed * boost * dt);
    camera.position.add(move);
    syncOrbitTarget();
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerUp);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', (e) => {
    if (active && editorMove) e.preventDefault();
  });

  return {
    setEditorActive,
    toggleFlyMode: toggleEditorMove,
    toggleEditorMove,
    isFlyMode: isEditorMove,
    isEditorMove,
    blocksCameraRig,
    update,
    refreshHud,
    captureState,
    applyState,
  };
}