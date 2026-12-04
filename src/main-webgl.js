/**
 * WebGL fallback — webgl_postprocessing_pixel parity (full pixel dev controls, lite world).
 */
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { CONFIG, loadSavedConfig, saveConfig, resolveBuild } from './config.js';
import { buildNeighborhood } from './levels/buildNeighborhood.js';
import { createPlayer } from './player.js';
import { createCameraRig } from './camera.js';
import { createPipelineWebGL } from './fxWebGL.js';
import { beginPixelFrameSnap, endPixelFrameSnap, resolveScenePixelSize } from './pixelSnap.js';
import { ensureDevQuickStart, shouldSkipStartup } from './devQuickStart.js';
import { ensureWorldLevel } from './levels.js';
import { assetUrl } from './paths.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { getPlayerCharacter } from './config.js';

const $ = (id) => document.getElementById(id);

async function boot() {
  loadSavedConfig();
  ensureWorldLevel(CONFIG);
  if (!CONFIG.spawn?.ready && shouldSkipStartup(CONFIG)) ensureDevQuickStart(CONFIG);

  const { B } = resolveBuild();
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  $('app').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0f14);
  scene.fog = new THREE.Fog(0x0b0f14, 8, 72);

  const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.1, 150);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true;
  const rig = createCameraRig(camera, orbit, renderer.domElement, CONFIG);
  rig.set('iso');

  scene.add(new THREE.HemisphereLight(0xb8c8e8, 0x2a3020, 0.85));
  const sun = new THREE.DirectionalLight(0xfff4dd, 1.4);
  sun.position.set(6, 14, 4);
  sun.castShadow = true;
  scene.add(sun);

  const gltf = new GLTFLoader();
  const playerChar = getPlayerCharacter();
  const playerGltf = await gltf.loadAsync(assetUrl(playerChar.url));
  const world = buildNeighborhood(scene, { cfg: CONFIG, B, fluffy: null });
  const player = createPlayer(scene, playerGltf, CONFIG, world.colliders, { x: -2, z: 1 });

  const pipeline = createPipelineWebGL(renderer, scene, camera, CONFIG);
  const lookTarget = new THREE.Vector3();

  const gui = new GUI({ title: 'PZO · WebGL pixel', width: 320 });
  const on = (c, after) => c.onChange(() => { saveConfig(); after?.(); });
  const fpx = gui.addFolder('Pixelation');
  const syncPx = () => {
    const px = { ...CONFIG.pixelate, scenePixelSize: resolveScenePixelSize(CONFIG.pixelate, camera, player.position, rig) };
    pipeline.syncPixel(px);
  };
  on(fpx.add(CONFIG.pixelate, 'enabled').name('Pixelate on'), syncPx);
  on(fpx.add(CONFIG.pixelate, 'pixelSize', 1, 16, 1).name('Pixel size'), syncPx);
  on(fpx.add(CONFIG.pixelate, 'dynamicPixelSize').name('Zoom-based size'), syncPx);
  on(fpx.add(CONFIG.pixelate, 'normalEdgeStrength', 0, 2, 0.05).name('Normal edge'), syncPx);
  on(fpx.add(CONFIG.pixelate, 'depthEdgeStrength', 0, 1, 0.05).name('Depth edge'), syncPx);
  const fps = fpx.addFolder('Snapping');
  on(fps.add(CONFIG.pixelSnap, 'enabled').name('Enable snapping'));
  on(fps.add(CONFIG.pixelSnap, 'pixelAlignedPanning').name('Pixel-aligned panning'));
  on(fps.add(CONFIG.pixelSnap, 'pixelAlignedObjects').name('Pixel-aligned objects'));
  on(fps.add(CONFIG.pixelSnap, 'rotationSnap', 0, 90, 1).name('Object rot snap'));
  on(fps.add(CONFIG.pixelSnap, 'cameraRotationSnap', 0, 90, 1).name('Camera rot snap'));
  on(fps.add(CONFIG.pixelSnap, 'cameraZoomSnap', 0, 1, 0.05).name('Camera zoom snap'));

  const keys = [0, 0, 0];
  const held = new Set();
  addEventListener('keydown', (e) => held.add(e.code));
  addEventListener('keyup', (e) => held.delete(e.code));
  const readKeys = () => {
    const h = (...c) => c.some((x) => held.has(x));
    keys[0] = (h('KeyW', 'ArrowUp') ? -1 : 0) + (h('KeyS', 'ArrowDown') ? 1 : 0);
    keys[1] = (h('KeyD', 'ArrowRight') ? 1 : 0) + (h('KeyA', 'ArrowLeft') ? -1 : 0);
    keys[2] = h('ShiftLeft', 'ShiftRight') ? 1 : 0;
  };

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    pipeline.setScreenSize(window.innerWidth, window.innerHeight);
  });

  const timer = new THREE.Timer();
  timer.connect(document);

  renderer.setAnimationLoop(() => {
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.05);
    readKeys();
    player.update(dt, keys, rig.mode, camera, orbit.getAzimuthalAngle(), 1);
    rig.update(dt, player.position);

    const scenePixelSize = resolveScenePixelSize(CONFIG.pixelate, camera, player.position, rig);
    pipeline.syncPixel({ ...CONFIG.pixelate, scenePixelSize });

    lookTarget.set(player.position.x, player.position.y + 0.9, player.position.z);
    const snapState = beginPixelFrameSnap(CONFIG, renderer, camera, {
      playerGroup: player.group,
      orbit,
      rig,
      pixelSize: scenePixelSize,
      isoFocus: lookTarget,
    });
    pipeline.render();
    endPixelFrameSnap(camera, player.group, snapState);
  });
}

boot().catch(console.error);