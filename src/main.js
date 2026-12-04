import * as THREE from 'three/webgpu';
import WebGPU from 'three/addons/capabilities/WebGPU.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import Stats from 'three/addons/libs/stats.module.js';
import { CONFIG, loadSavedConfig, saveConfig, resetConfig, resolveBuild, probeBakeConfig, getPlayerCharacter, PLAYER_CHARACTERS, filterGodrayWindows } from './config.js';
import { buildRoom } from './room.js';
import { buildLighting, buildGlowPatch, updateLighting, bakeProbes, disposeProbes, updateSun, enableLensLightLayers } from './lighting.js';
import { createPlayer } from './player.js';
import { createCameraRig } from './camera.js';
import { createShafts, createPipeline } from './fx.js';
import { loadPhysics, buildPhysicsDemo } from './physics.js';
import { createCrowd } from './crowd.js';
import { createLab } from './lab.js';
import { attachPlayerLensLayer, createPlayerLensCamera, createPlayerLensController } from './playerIndicator.js';
import { beginPixelObjectSnap, endPixelObjectSnap, resolveScenePixelSize } from './pixelSnap.js';
import {
  ensureHealthConfig, updateHealth, applyBandage, inflictWound, getWalkMultiplier, createHealthUI,
  BODY_PARTS, defaultHealthParts, partMeta,
} from './health.js';
import { createDamageZones } from './damageZones.js';
import { assetUrl, assetDir } from './paths.js';

const $ = (id) => document.getElementById(id);
const CROWD_CENTER = { x: 0, z: 10.5 };                     // courtyard in front of the doorway
const TONE = { ACES: THREE.ACESFilmicToneMapping, Neutral: THREE.NeutralToneMapping, AgX: THREE.AgXToneMapping, None: THREE.NoToneMapping };

function fail(title, nodes = []) {
  $('loading').classList.add('error');
  $('status').textContent = title;
  $('error-detail').replaceChildren(...nodes);
}

function hideLoading() {
  const el = $('loading');
  el.classList.add('done');
  setTimeout(() => el.remove(), 900);
}

async function loadAssets() {
  const gltf = new GLTFLoader();
  const tex = new THREE.TextureLoader();
  const playerChar = getPlayerCharacter();
  const [hdr, playerGltf, michelle, suzanne, diffuse, normal, jolt] = await Promise.all([
    new HDRLoader().setPath(assetDir('assets/textures/equirectangular')).loadAsync('lobe.hdr'),
    gltf.loadAsync(assetUrl(playerChar.url)),
    gltf.loadAsync(assetUrl('assets/models/gltf/Michelle.glb')),
    new THREE.BufferGeometryLoader().setPath(assetDir('assets/models/json')).loadAsync('suzanne_buffergeometry.json'),
    tex.loadAsync(assetUrl('assets/textures/floors/FloorsCheckerboard_S_Diffuse.jpg')),
    tex.loadAsync(assetUrl('assets/textures/floors/FloorsCheckerboard_S_Normal.jpg')),
    loadPhysics(),
  ]);
  return { hdr, playerGltf, playerChar, michelle, suzanne, diffuse, normal, jolt };
}

async function boot() {
  if (!WebGPU.isAvailable()) return fail('This showcase needs WebGPU.', [WebGPU.getErrorMessage()]);

  loadSavedConfig();
  ensureHealthConfig(CONFIG);
  const { name: quality, B, features } = resolveBuild();

  const maxDpr = Math.min(window.devicePixelRatio, B.pixelRatio);
  let renderScale = CONFIG.perf?.maxRenderScale ?? 1;
  const applyPixelRatio = () => {
    renderer.setPixelRatio(maxDpr * renderScale);
    pipeline?.setScreenSize(window.innerWidth, window.innerHeight);
  };

  const renderer = new THREE.WebGPURenderer({ antialias: B.aa });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  $('app').appendChild(renderer.domElement);
  $('status').textContent = 'Starting the GPU...';
  await renderer.init();

  $('status').textContent = 'Loading models, textures and HDR light...';
  let A;
  try {
    A = await loadAssets();
  } catch (err) {
    console.error(err);
    return fail('Asset files are missing.', [
      document.createTextNode('On GitHub Pages, the assets/ folder must be in the repo. Locally, run RUN.bat once (with internet), then reload.'),
    ]);
  }

  // Scene, environment, fog: the walk example's look, with the fog colour also as the background.
  const scene = new THREE.Scene();
  const fog = new THREE.Fog(CONFIG.fog.color, CONFIG.fog.near, CONFIG.fog.far);
  scene.fog = fog;
  scene.background = new THREE.Color(CONFIG.fog.color);
  A.hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = A.hdr;
  scene.environmentIntensity = CONFIG.env.intensity;

  const camera = new THREE.PerspectiveCamera(CONFIG.camera.followFov, window.innerWidth / window.innerHeight, 0.1, 150);
  camera.position.set(-1.6, 2.2, 3);             // looks into the sunlit greenhouse, toward the windows
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.target.set(-1.6, 1, 0);
  orbit.enableDamping = true;
  orbit.enablePan = false;
  orbit.minDistance = 1.5;
  orbit.maxDistance = 8;
  orbit.maxPolarAngle = Math.PI / 2 - 0.05;
  orbit.update();
  const rig = createCameraRig(camera, orbit, renderer.domElement, CONFIG);

  $('status').textContent = 'Building the greenhouse...';
  const world = buildRoom(scene, { diffuse: A.diffuse, normal: A.normal, cfg: CONFIG, B });
  const L = buildLighting(scene, B, CONFIG);
  enableLensLightLayers(scene, L);
  const glow = buildGlowPatch(scene, world, L, B);
  const player = createPlayer(scene, A.playerGltf, CONFIG, world.colliders);
  const playerLensCamera = features.wallLens ? createPlayerLensCamera(camera) : null;
  if (features.wallLens) attachPlayerLensLayer(player);
  const crowd = createCrowd(scene, A.michelle, CONFIG, B, CROWD_CENTER);
  const lab = createLab(scene, A.suzanne, CONFIG);
  const shafts = createShafts(scene, CONFIG, B);
  const pipeline = createPipeline(renderer, scene, camera, CONFIG, playerLensCamera ? { playerCamera: playerLensCamera } : null);
  applyPixelRatio();
  const playerLens = createPlayerLensController(CONFIG, playerLensCamera, pipeline.lensUniforms);
  const healthUi = createHealthUI(CONFIG, { onChange: saveConfig });
  healthUi.render();
  const hazardZones = createDamageZones(scene, CONFIG);
  hazardZones.setVisible(CONFIG.damageZones?.showMarkers !== false);
  const rendererSize = new THREE.Vector2();
  const physics = A.jolt ? buildPhysicsDemo(scene, A.jolt, CONFIG, B) : null;
  if (A.jolt) A.jolt.addScene(scene);   // after every physics mesh exists

  const bakeHide = () => [crowd.root, lab.group, shafts.group];
  let probeBakeBusy = false;
  let probeLiveAcc = 0;
  let pendingFullProbeBake = false;

  const runProbeBake = (fullQuality) => {
    if (probeBakeBusy || !CONFIG.probes.gi) return;
    probeBakeBusy = true;
    const bakeCfg = probeBakeConfig(CONFIG, fullQuality);
    const label = fullQuality ? 'Applying probe bake…' : 'Updating probe preview…';
    $('status').textContent = label;
    bakeProbes(L, renderer, scene, bakeCfg, bakeHide())
      .then(() => {
        CONFIG.probes.hasBake = true;
        saveConfig();
        enableLensLightLayers(scene, L);
        $('status').textContent = fullQuality ? 'Probe bake applied' : 'Probe preview updated';
      })
      .catch((err) => {
        console.error(err);
        $('status').textContent = 'Probe bake failed (see console)';
      })
      .finally(() => {
        probeBakeBusy = false;
      });
  };

  const applyProbeBake = () => {
    pendingFullProbeBake = true;
  };

  const clearProbeBake = () => {
    disposeProbes(L, scene);
    CONFIG.probes.hasBake = false;
    saveConfig();
    probeLiveAcc = 0;
    $('status').textContent = CONFIG.probes.livePreview
      ? 'Probe bake cleared — live preview will rebuild'
      : 'Probe bake cleared — direct + HDR only until you Apply bake';
  };

  if (CONFIG.probes.gi) {
    enableLensLightLayers(scene, L);
    $('status').textContent = CONFIG.probes.livePreview
      ? 'Live probe GI — moves/sun/lamps refresh on a timer'
      : 'Probe GI on — use Apply bake in dev panel';
    probeLiveAcc = CONFIG.probes.liveIntervalSec ?? 0.75;
  } else {
    disposeProbes(L, scene);
    $('status').textContent = 'Probe GI off (direct + env only)';
  }

  // ---- input -----------------------------------------------------------------
  const held = new Set();
  const keys = [0, 0, 0];
  const readKeys = () => {
    const h = (...codes) => codes.some((c) => held.has(c));
    keys[0] = (h('ArrowUp', 'KeyW', 'KeyZ') ? -1 : 0) + (h('ArrowDown', 'KeyS') ? 1 : 0);
    keys[1] = (h('ArrowRight', 'KeyD') ? 1 : 0) + (h('ArrowLeft', 'KeyA', 'KeyQ') ? -1 : 0);
    keys[2] = h('ShiftLeft', 'ShiftRight') ? 1 : 0;
  };
  const typing = (e) => /INPUT|SELECT|TEXTAREA/.test(e.target.tagName);
  let gui = null;
  const refreshGui = () => gui && gui.controllersRecursive().forEach((c) => c.updateDisplay());

  addEventListener('keydown', (e) => {
    if (typing(e)) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    held.add(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyC') { rig.toggle(); saveConfig(); refreshGui(); }
    if (e.code === 'KeyG') {
      CONFIG.godRays.enabled = !CONFIG.godRays.enabled;
      if (CONFIG.godRays.enabled && CONFIG.godRays.style === 'good' && (CONFIG.godRays.samples | 0) < 4) {
        CONFIG.godRays.samples = 20;
      }
      saveConfig();
      refreshGui();
    }
    if (e.code === 'KeyF') { CONFIG.fog.enabled = !CONFIG.fog.enabled; saveConfig(); refreshGui(); }
    if (e.code === 'KeyU') { CONFIG.hud = !CONFIG.hud; saveConfig(); refreshGui(); }
    if (e.code === 'KeyH') {
      if (CONFIG.health?.enabled) healthUi.toggle();
      else CONFIG.hud = !CONFIG.hud;
      saveConfig();
      refreshGui();
    }
    if (e.code === 'KeyB' && CONFIG.health?.enabled) {
      const r = applyBandage(CONFIG);
      healthUi.say(r.ok ? `Bandaged ${r.label}.` : r.reason);
      healthUi.render();
      saveConfig();
    }
    if (e.code === 'Escape') { saveConfig(); window.location.assign(new URL('index.html', window.location.href)); }
  });
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', () => held.clear());
  addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    applyPixelRatio();
  });

  // ---- per-frame state from CONFIG ----------------------------------------------
  const stats = new Stats();
  document.body.appendChild(stats.dom);
  function applyScene() {
    scene.fog = CONFIG.fog.enabled ? fog : null;
    fog.color.set(CONFIG.fog.color);
    fog.near = CONFIG.fog.near;
    fog.far = CONFIG.fog.far;
    scene.background.set(CONFIG.fog.color);
    scene.environment = CONFIG.env.enabled ? A.hdr : null;
    scene.environmentIntensity = CONFIG.env.intensity;
    renderer.toneMappingExposure = CONFIG.renderer.exposure;
    renderer.toneMapping = TONE[CONFIG.renderer.toneMapping] ?? THREE.ACESFilmicToneMapping;
    const shaftVfx = CONFIG.shafts.enabled && !(CONFIG.godRays.enabled && CONFIG.godRays.style === 'good');
    const anchorMode = CONFIG.shafts.renderMode === 'custom';
    shafts.group.visible = shaftVfx || (CONFIG.lamps.skylights && anchorMode);
    if (shafts.setBeamVisible) shafts.setBeamVisible(shaftVfx);
    if (shafts.setAnchorLightsVisible) {
      shafts.setAnchorLightsVisible(CONFIG.shafts.enabled && CONFIG.lamps.skylights);
    }
    glow.visible = CONFIG.glow.enabled;
    lab.group.visible = CONFIG.lab.enabled;
    crowd.root.visible = CONFIG.crowd.enabled;
    player.skeleton.visible = CONFIG.player.skeleton;
    world.roof.visible = rig.mode === 'follow';
    if (physics) physics.setEnabled(CONFIG.physics.enabled);
    stats.dom.style.display = CONFIG.stats ? '' : 'none';
    $('hud').classList.toggle('hidden', !CONFIG.hud);
    if (world.paint) world.paint(CONFIG);
  }

  const hudMode = $('hud-mode');
  const hudQuality = $('hud-quality');
  const hudNote = $('hud-note');
  let fpsEma = 60;
  let perfTimer = 0;
  const refreshHud = () => {
    hudMode.textContent = rig.mode === 'follow' ? 'Follow camera' : 'Isometric camera';
    const scalePct = Math.round(renderScale * 100);
    const adapt = CONFIG.perf?.adaptive ? ` · ${fpsEma | 0} fps · render ${scalePct}%` : '';
    hudQuality.textContent = `Quality: ${quality}${adapt}`;
    if (hudNote) hudNote.textContent = quality === 'high' ? ' (high look, perf-tuned)' : '';
  };
  refreshHud();

  // ---- dev panel (every CONFIG value) ----------------------------------------------
  const rebake = () => { applyProbeBake(); };
  let probeBakeInfo = null;
  gui = new GUI({ title: 'PZO · Dev panel', width: 330 });
  gui.close();
  const on = (ctrl, after) => ctrl.onChange(() => { saveConfig(); if (after) after(); });
  const reload = () => location.reload();
  const copyConfig = () => {
    const json = JSON.stringify(CONFIG, null, 2);
    console.log(json);
    navigator.clipboard?.writeText(json).catch(() => {});
  };

  const fq = gui.addFolder('Quality & budgets (reloads)');
  on(fq.add(CONFIG, 'quality', ['auto', 'potato', 'low', 'medium', 'high', 'ultra']).name('Quality preset'), reload);
  fq.add({ active: quality }, 'active').name('Active preset').disable();
  on(fq.add(CONFIG.build, 'pixelRatio', [0.75, 1, 1.25, 1.5, 2]).name('Pixel ratio'), reload);
  on(fq.add(CONFIG.build, 'aa').name('Antialiasing'), reload);
  on(fq.add(CONFIG.build, 'shadowMap', [512, 1024, 2048]).name('Shadow map size'), reload);
  on(fq.add(CONFIG.build, 'plants', 0, 3000, 10).name('Plants'), reload);
  on(fq.add(CONFIG.build, 'dust', 0, 5000, 10).name('Dust motes'), reload);
  on(fq.add(CONFIG.build, 'crowd', 1, 60, 1).name('Crowd size'), reload);
  on(fq.add(CONFIG.build, 'boxes', 0, 400, 1).name('Physics boxes'), reload);
  on(fq.add(CONFIG.build, 'spheres', 0, 400, 1).name('Physics spheres'), reload);
  on(fq.add(CONFIG.build, 'glow', 0, 200, 1).name('Glow ferns'), reload);
  fq.add({ reset: () => { resetConfig(); reload(); } }, 'reset').name('Reset everything');
  fq.add({ copy: copyConfig }, 'copy').name('Copy config JSON');

  const fr = gui.addFolder('Renderer & sun');
  on(fr.add(CONFIG.renderer, 'exposure', 0, 2, 0.01).name('Exposure'));
  on(fr.add(CONFIG.renderer, 'toneMapping', ['ACES', 'Neutral', 'AgX', 'None']).name('Tone mapping'));
  on(fr.add(CONFIG.renderer, 'shadows').name('Shadows on'));
  on(fr.add(CONFIG.sun, 'elevation', 15, 80, 1).name('Sun elevation'), () => updateSun(L, CONFIG));
  on(fr.add(CONFIG.sun, 'azimuth', -180, 180, 1).name('Sun azimuth'), () => updateSun(L, CONFIG));
  on(fr.add(CONFIG.sun, 'intensity', 0, 12, 0.1).name('Sun intensity'));
  on(fr.addColor(CONFIG.sun, 'color').name('Sun colour'));
  on(fr.add(CONFIG.sun, 'extent', 1, 8, 0.1).name('Shadow extent'));
  on(fr.add(CONFIG.env, 'enabled').name('HDR environment'));
  on(fr.add(CONFIG.env, 'intensity', 0, 4, 0.05).name('Environment intensity'));

  const ff = gui.addFolder('Fog & mist');
  on(ff.add(CONFIG.fog, 'enabled').name('Fog on (F)'));
  on(ff.addColor(CONFIG.fog, 'color').name('Fog colour'));
  on(ff.add(CONFIG.fog, 'near', 0, 60, 0.5).name('Near'));
  on(ff.add(CONFIG.fog, 'far', 5, 150, 0.5).name('Far'));

  const fl = gui.addFolder('Room & lamps');
  on(fl.addColor(CONFIG.room, 'floorColor').name('Floor colour'));
  on(fl.addColor(CONFIG.room, 'wallColor').name('Wall colour'));
  on(fl.addColor(CONFIG.room, 'leftWall').name('Left wall (bleed)'));
  on(fl.addColor(CONFIG.room, 'rightWall').name('Right wall (bleed)'));
  on(fl.add(CONFIG.lamps, 'bulb', 0, 10, 0.1).name('Floor bulb'));
  on(fl.add(CONFIG.lamps, 'ceiling', 0, 80, 0.5).name('Ceiling lamps'));
  on(fl.addColor(CONFIG.lamps, 'warm').name('Warm lamp colour'));
  on(fl.addColor(CONFIG.lamps, 'cool').name('Cool lamp colour'));
  on(fl.add(CONFIG.lamps, 'shadows').name('Lamp shadows'));
  on(fl.add(CONFIG.lamps, 'skylights').name('Roof spotlights (anchors)'));
  on(fl.add(CONFIG.lamps, 'skylightIntensity', 0, 14, 0.1).name('Anchor spot intensity'));

  const fp = gui.addFolder('Light probes (GI)');
  on(fp.add(CONFIG.probes, 'gi').name('Probe GI on'), () => {
    if (!CONFIG.probes.gi) clearProbeBake();
    else probeLiveAcc = 0;
  });
  on(fp.add(CONFIG.probes, 'livePreview').name('Live preview (auto rebake)'));
  on(fp.add(CONFIG.probes, 'liveIntervalSec', 0.25, 3, 0.05).name('Live interval (sec)'));
  on(fp.add(CONFIG.probes, 'liveCubemap', 6, 24, 1).name('Live cubemap size'));
  on(fp.add(CONFIG.probes, 'liveBounces', 0, 2, 1).name('Live bounces'));
  on(fp.add(CONFIG.probes, 'helper').name('Show probe grid'));
  on(fp.add(CONFIG.probes, 'intensity', 0, 4, 0.05).name('Probe intensity'));
  on(fp.add(CONFIG.probes, 'resolution', 2, 12, 1).name('Resolution (apply bake)'));
  on(fp.add(CONFIG.probes, 'bounces', 0, 6, 1).name('Bounces (apply bake)'));
  on(fp.add(CONFIG.probes, 'cubemap', 8, 64, 4).name('Cubemap (apply bake)'));
  fp.add({ applyProbeBake }, 'applyProbeBake').name('Apply bake (full quality)');
  fp.add({ clearProbeBake }, 'clearProbeBake').name('Clear bake');
  fp.add({ rebake: applyProbeBake }, 'rebake').name('Rebake (= apply)');
  probeBakeInfo = { text: CONFIG.probes.hasBake ? 'baked' : 'preview / none' };
  fp.add(probeBakeInfo, 'text').name('Bake state').listen().disable();

  const fc = gui.addFolder('Camera');
  on(fc.add(CONFIG.camera, 'mode', ['follow', 'iso']).name('Mode (C)'), () => rig.set(CONFIG.camera.mode));
  fc.add({ toggle: () => { rig.toggle(); saveConfig(); refreshGui(); } }, 'toggle').name('Switch camera');
  on(fc.add(CONFIG.camera, 'followFov', 20, 90, 1).name('Follow FOV'));
  on(fc.add(CONFIG.camera, 'isoFov', 15, 60, 1).name('Iso FOV'));
  on(fc.add(CONFIG.camera, 'isoPitch', 30, 80, 1).name('Iso pitch'));
  on(fc.add(CONFIG.camera, 'isoYaw', 0, 360, 1).name('Iso yaw (45 = grid)'));
  on(fc.add(CONFIG.camera, 'isoDistance', 4, 30, 0.5).name('Iso distance'));
  on(fc.add(CONFIG.camera, 'isoMin', 3, 20, 0.5).name('Zoom min'));
  on(fc.add(CONFIG.camera, 'isoMax', 8, 40, 0.5).name('Zoom max'));
  on(fc.add(CONFIG.camera, 'smoothing', 1, 20, 0.5).name('Smoothing'));
  on(fc.add(CONFIG.camera, 'cutaway').name('Wall cutaway'));
  on(fc.add(CONFIG.camera, 'cutawayOpacity', 0, 1, 0.01).name('Cutaway opacity'));

  const fpx = gui.addFolder('Pixelation (post)');
  on(fpx.add(CONFIG.pixelate, 'enabled').name('Pixelate on'), () => toggleSnapCtrls(CONFIG.pixelSnap.enabled));
  on(fpx.add(CONFIG.pixelate, 'pixelSizeNear', 1, 8, 1).name('Pixel size (close / zoom in)'));
  on(fpx.add(CONFIG.pixelate, 'lightPixelSize', 4, 6, 0.5).name('Pixel size (lights / beams)'));
  on(fpx.add(CONFIG.pixelate, 'normalEdgeStrength', 0, 2, 0.05).name('Normal edge'));
  on(fpx.add(CONFIG.pixelate, 'depthEdgeStrength', 0, 1, 0.05).name('Depth edge'));
  on(fpx.add(CONFIG.pixelate, 'edgeSkipLuma', 0.15, 0.85, 0.02).name('Skip edges on bright'));

  const fps = fpx.addFolder('Pixel snap (player)');
  const snapMaster = fps.add(CONFIG.pixelSnap, 'enabled').name('Enable snapping');
  const toggleSnapCtrls = (enabled) => fps.controllers.forEach((c) => { if (c !== snapMaster) c.enable(enabled && CONFIG.pixelate.enabled); });
  snapMaster.onChange((v) => toggleSnapCtrls(v));
  on(fps.add(CONFIG.pixelSnap, 'pixelAlignedObjects').name('Snap player to grid'));
  on(fps.add(CONFIG.pixelSnap, 'rotationSnap', 0, 90, 1).name('Rotation snap (deg, 0=off)'));
  toggleSnapCtrls(CONFIG.pixelSnap.enabled);

  const fpl = gui.addFolder('Character');
  on(fpl.add(CONFIG.player, 'character', Object.keys(PLAYER_CHARACTERS)).name('Model preset (reload)'), reload);
  fpl.add({ active: A.playerChar.label }, 'active').name('Active model').disable();
  on(fpl.add(CONFIG.player, 'walkVelocity', 0, 8, 0.1).name('Walk speed'));
  on(fpl.add(CONFIG.player, 'runVelocity', 0, 12, 0.1).name('Run speed'));
  on(fpl.add(CONFIG.player, 'rotateSpeed', 0.01, 0.3, 0.01).name('Turn speed'));
  on(fpl.add(CONFIG.player, 'fadeDuration', 0, 2, 0.05).name('Blend time'));
  on(fpl.add(CONFIG.player, 'syncTransitions').name('Synced blends'));
  on(fpl.add(CONFIG.player, 'radius', 0.1, 0.6, 0.01).name('Collision radius'));
  on(fpl.add(CONFIG.player, 'skeleton').name('Show skeleton'));

  const find = gui.addFolder('Wall lens (post, when occluded)');
  on(find.add(CONFIG.playerIndicator, 'enabled').name('Porthole on'));
  on(find.add(CONFIG.playerIndicator, 'lensWorldRadius', 0.25, 4, 0.02).name('Hole size (world)'));
  on(find.add(CONFIG.playerIndicator, 'radiusScale', 0.6, 4, 0.02).name('Screen scale'));
  on(find.add(CONFIG.playerIndicator, 'bodyHalfW', 0.2, 2.5, 0.02).name('Portal width (body)'));
  on(find.add(CONFIG.playerIndicator, 'bodyHalfH', 0.35, 3.5, 0.02).name('Portal height (body)'));
  on(find.add(CONFIG.playerIndicator, 'opacity', 0, 1, 0.02).name('Strength'));
  on(find.add(CONFIG.playerIndicator, 'edgeSoft', 0.005, 0.06, 0.001).name('Soft edge (UV)'));
  on(find.add(CONFIG.playerIndicator, 'dither', 0, 1, 0.02).name('Dither'));
  on(find.add(CONFIG.playerIndicator, 'rimDarken', 0, 1, 0.02).name('Wall dim around hole'));

  const fg = gui.addFolder('God rays (post)');
  on(fg.add(CONFIG.godRays, 'enabled').name('God rays on (G)'));
  on(fg.add(CONFIG.godRays, 'style', ['good', 'classic']).name('Style (good ≈ three-good-godrays)'));
  on(fg.add(CONFIG.godRays, 'windowRays').name('Rays from arched windows'));
  on(fg.add(CONFIG.godRays, 'sunRays').name('Rays from sun / sky'));
  on(fg.add(CONFIG.godRays, 'windowSet', ['front-right', 'front', 'back', 'all']).name('Which windows emit rays'));
  on(fg.add(CONFIG.godRays, 'intensity', 0, 3, 0.01).name('Intensity'));
  on(fg.add(CONFIG.godRays, 'density', 0.2, 1.2, 0.01).name('Density'));
  on(fg.add(CONFIG.godRays, 'reach', 0.1, 1.5, 0.01).name('Reach (screen units)'));
  on(fg.add(CONFIG.godRays, 'decay', 0.8, 1, 0.001).name('Decay'));
  on(fg.add(CONFIG.godRays, 'threshold', 0, 4, 0.01).name('Brightness threshold'));
  on(fg.add(CONFIG.godRays, 'samples', 4, 64, 1).name('Samples'));
  on(fg.add(CONFIG.godRays, 'levels', 2, 64, 1).name('Retro levels'));
  on(fg.add(CONFIG.godRays, 'dither', 0, 1, 0.01).name('Dither'));
  on(fg.addColor(CONFIG.godRays, 'color').name('Colour'));

  const fs = gui.addFolder('Light shafts & dust');
  on(fs.add(CONFIG.shafts, 'enabled').name('Shafts on'));
  fs.add({ mode: CONFIG.shafts.renderMode }, 'mode').name('Shaft render (reload)').disable();
  on(fs.add(CONFIG.shafts, 'intensity', 0, 2, 0.01).name('Intensity'));
  on(fs.add(CONFIG.shafts, 'isoBoost', 1, 2.5, 0.05).name('Iso visibility boost'));
  on(fs.add(CONFIG.shafts, 'ditherStrength', 0, 1, 0.01).name('Dither strength'));
  on(fs.add(CONFIG.shafts, 'axialFalloff', 0.8, 3, 0.05).name('Axial fade (source)'));
  on(fs.add(CONFIG.shafts, 'normalFalloff', 0.8, 3, 0.05).name('Normal / rim fade'));
  on(fs.add(CONFIG.shafts, 'dustSize', 0.005, 0.12, 0.001).name('Dust size'));
  on(fs.add(CONFIG.shafts, 'dustSpeed', 0, 1, 0.01).name('Dust speed'));
  on(fs.add(CONFIG.shafts, 'dustOpacity', 0, 1, 0.01).name('Dust opacity'));

  const fgl = gui.addFolder('Custom lighting zone (ferns)');
  on(fgl.add(CONFIG.glow, 'enabled').name('Zone on'));
  on(fgl.add(CONFIG.glow, 'intensity', 0, 8, 0.05).name('Spore intensity'));
  on(fgl.add(CONFIG.glow, 'radius', 0.3, 3, 0.05).name('Orbit radius'));
  on(fgl.add(CONFIG.glow, 'speed', 0, 3, 0.01).name('Orbit speed'));

  const fph = gui.addFolder('Physics (Jolt)');
  on(fph.add(CONFIG.physics, 'enabled').name('Physics on'));
  on(fph.add(CONFIG.physics, 'spawnInterval', 0.05, 2, 0.01).name('Respawn interval'));
  on(fph.add(CONFIG.physics, 'spawnHeight', 2.5, 4.6, 0.05).name('Spawn height'));

  const fcr = gui.addFolder('Crowd (GPU skinning)');
  on(fcr.add(CONFIG.crowd, 'enabled').name('Crowd on'));
  on(fcr.add(CONFIG.crowd, 'innerRadius', 0.4, 4, 0.05).name('Inner ring'), () => crowd.layout());
  on(fcr.add(CONFIG.crowd, 'outerRadius', 1, 6, 0.05).name('Outer ring'), () => crowd.layout());

  const flb = gui.addFolder('Instancing lab');
  on(flb.add(CONFIG.lab, 'enabled').name('Lab on'));
  on(flb.add(CONFIG.lab, 'method', ['INSTANCED', 'MERGED', 'NAIVE']).name('Method'), () => { lab.rebuild(); labInfo.updateDisplay(); });
  flb.add(CONFIG.lab, 'count', 1, 4000, 1).name('Count').onFinishChange(() => { saveConfig(); lab.rebuild(); labInfo.updateDisplay(); });
  flb.add(CONFIG.lab, 'spread', 0.2, 4, 0.05).name('Spread').onFinishChange(() => { saveConfig(); lab.rebuild(); labInfo.updateDisplay(); });
  const labInfo = flb.add(lab.info, 'text').name('Cost').disable();

  const fhp = gui.addFolder('Health (MVP)');
  on(fhp.add(CONFIG.health, 'enabled').name('Health sim on'));
  fhp.add(CONFIG.health.inventory, 'bandage', 0, 30, 1).name('Bandages').onChange(saveConfig);
  fhp.add({ scratchLeg: () => { inflictWound(CONFIG, 'l_leg', 'scratch'); healthUi.render(); saveConfig(); } }, 'scratchLeg').name('Test: scratch L leg');
  fhp.add({ bleedNeck: () => { inflictWound(CONFIG, 'neck', 'laceration', { bleeding: true }); healthUi.say('Neck laceration — treat fast.'); healthUi.render(); saveConfig(); } }, 'bleedNeck').name('Test: bleed neck');
  fhp.add({ biteArm: () => { inflictWound(CONFIG, 'r_arm', 'bite'); healthUi.render(); saveConfig(); } }, 'biteArm').name('Test: bite R arm');
  fhp.add({ fractureLeg: () => { inflictWound(CONFIG, 'r_leg', 'laceration', { fracture: true, bleeding: true }); healthUi.render(); saveConfig(); } }, 'fractureLeg').name('Test: fracture R leg');
  fhp.add({ healAll: () => { CONFIG.health.overall = 100; CONFIG.health.parts = defaultHealthParts(); healthUi.say('Cleared wounds.'); healthUi.render(); saveConfig(); } }, 'healAll').name('Reset all wounds');
  fhp.add({ openPanel: () => { CONFIG.health.panelOpen = true; healthUi.render(); } }, 'openPanel').name('Open health panel');
  if (CONFIG.damageZones) {
    on(fhp.add(CONFIG.damageZones, 'enabled').name('Hazard zones on'));
    on(fhp.add(CONFIG.damageZones, 'showMarkers').name('Show zone markers'), (v) => hazardZones.setVisible(v));
  }

  const fx = gui.addFolder('Display');
  on(fx.add(CONFIG, 'hud').name('Show HUD (U)'));
  on(fx.add(CONFIG, 'stats').name('Show FPS'));

  // ---- loop -------------------------------------------------------------------------
  const timer = new THREE.Timer();
  timer.connect(document);
  let ready = false;
  let hudTimer = 0;
  const gwProj = new THREE.Vector3();
  const excludeGod = new THREE.Vector3();

  function frame() {
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.05);
    const t = timer.getElapsed();
    readKeys();

    if (pendingFullProbeBake) {
      pendingFullProbeBake = false;
      runProbeBake(true);
    }
    if (CONFIG.probes.gi && CONFIG.probes.livePreview && !probeBakeBusy) {
      probeLiveAcc += dt;
      if (probeLiveAcc >= (CONFIG.probes.liveIntervalSec ?? 0.75)) {
        probeLiveAcc = 0;
        runProbeBake(false);
      }
    }
    if (probeBakeInfo) {
      probeBakeInfo.text = CONFIG.probes.hasBake
        ? (probeBakeBusy ? 'updating…' : CONFIG.probes.livePreview ? 'live + baked' : 'baked')
        : (probeBakeBusy ? 'preview…' : 'none');
    }
    applyScene();
    const walkMul = CONFIG.health?.enabled ? getWalkMultiplier(CONFIG) : 1;
    updateHealth(CONFIG, dt);
    healthUi.tickToast(dt);
    renderer.getSize(rendererSize);
    hazardZones.update(dt, player.position, CONFIG, camera, rendererSize, ({ zone, part }) => {
      healthUi.toast(`${zone.label} — ${partMeta(part).label}`);
      CONFIG.health.panelOpen = true;
      healthUi.render();
      saveConfig();
    });
    player.update(dt, keys, rig.mode, camera, orbit.getAzimuthalAngle(), walkMul);
    rig.update(dt, player.position);
    if (CONFIG.camera.cutaway && rig.mode === 'iso') rig.cutaway(dt, world.cutaway, player.position);
    if (pipeline.lensUniforms) playerLens.update(dt, camera, player.position, world.occluders);
    updateLighting(L, CONFIG, t);
    if (CONFIG.shafts.enabled || CONFIG.lamps.skylights) {
      shafts.update(dt, L.travel, CONFIG.shafts, rig.mode === 'iso');
    }
    const godrayFiltered = filterGodrayWindows(world.godrayWindows, CONFIG.godRays.windowSet);
    const godrayWinPts = [];
    for (const w of godrayFiltered) {
      gwProj.copy(w.position).project(camera);
      if (gwProj.z < 1) godrayWinPts.push(w.position);
    }
    if (CONFIG.godRays.enabled && CONFIG.godRays.windowRays && godrayWinPts.length === 0 && godrayFiltered.length) {
      for (const w of godrayFiltered) godrayWinPts.push(w.position);
    }
    excludeGod.set(player.position.x, player.position.y + 0.85, player.position.z);
    const scenePixelSize = resolveScenePixelSize(CONFIG.pixelate, camera, player.position, rig);
    pipeline.update(L.travel, CONFIG.godRays, { ...CONFIG.pixelate, scenePixelSize }, godrayWinPts, camera, excludeGod);
    if (CONFIG.lab.enabled) lab.update(dt);
    if (physics && CONFIG.physics.enabled) physics.update(dt);
    if (CONFIG.crowd.enabled) crowd.update(renderer, t);
    const snapped = CONFIG.pixelate.enabled
      ? beginPixelObjectSnap(CONFIG, renderer, camera, player.group, scenePixelSize)
      : false;
    pipeline.render();
    endPixelObjectSnap(player.group, snapped);
    if (CONFIG.stats) stats.update();

    const instFps = dt > 0 ? 1 / dt : fpsEma;
    fpsEma = fpsEma * 0.92 + instFps * 0.08;
    if (CONFIG.perf?.adaptive) {
      perfTimer += dt;
      if (perfTimer >= 0.45) {
        perfTimer = 0;
        const target = CONFIG.perf.targetFps || 150;
        const minS = CONFIG.perf.minRenderScale ?? 0.62;
        const maxS = CONFIG.perf.maxRenderScale ?? 1;
        if (fpsEma < target * 0.9 && renderScale > minS) {
          renderScale = Math.max(minS, renderScale - 0.06);
          applyPixelRatio();
        } else if (fpsEma > target * 1.08 && renderScale < maxS) {
          renderScale = Math.min(maxS, renderScale + 0.03);
          applyPixelRatio();
        }
      }
    }

    if (!ready) {
      ready = true;
      hideLoading();
    }
    hudTimer += dt;
    if (hudTimer > 0.25) {
      hudTimer = 0;
      refreshHud();
      if (CONFIG.health?.enabled) healthUi.render();
    }
  }
  renderer.setAnimationLoop(frame);

  // Everything is reachable from the console: window.SHOWCASE.CONFIG, .player, .lab, .rebake(), ...
  window.SHOWCASE = {
    CONFIG, renderer, scene, camera, orbit, world, lighting: L, player, crowd, lab, shafts, pipeline,
    physics, rig, glow, playerLens, quality, rebake, applyProbeBake, clearProbeBake, healthUi, hazardZones,
    applyBandage, inflictWound,
  };
}

boot().catch((err) => {
  console.error(err);
  fail('Something went wrong while starting.', [document.createTextNode(String((err && err.message) || err))]);
});
