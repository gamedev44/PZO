import * as THREE from 'three/webgpu';
import WebGPU from 'three/addons/capabilities/WebGPU.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import Stats from 'three/addons/libs/stats.module.js';
import { CONFIG, loadSavedConfig, saveConfig, resetConfig, resolveBuild, probeBakeConfig, getPlayerCharacter, PLAYER_CHARACTERS, filterGodrayWindows } from './config.js';
import {
  writeSavestate, loadSavestate, downloadSavestateJson, importSavestateFromText, getSavestateStatus,
} from './savestate.js';
import { buildRoom } from './room.js';
import { buildNeighborhood } from './levels/buildNeighborhood.js';
import { NEIGHBORHOOD_POIS, drawNeighborhoodMap } from './mapProfiles/neighborhood.js';
import { mountNeighborhoodHud } from './levels/neighborhoodLevel.js';
import {
  buildLighting, buildGlowPatch, updateLighting, disposeProbes, updateSun,
  enableLensLightLayers, mountSporesOnStreetLamps,
} from './lighting.js';
import { getLevelProbeLayout } from './probeGlobal.js';
import { createProbeVolumeBaker } from './probeVolumeBake.js';
import { createPlayer } from './player.js';
import { applySurfaceSnap } from './playerGround.js';
import { createCameraRig } from './camera.js';
import { createShafts, createPipeline } from './fx.js';
import { loadPhysics, buildPhysicsDemo } from './physics.js';
import { createCrowd } from './crowd.js';
import { createLab } from './lab.js';
import { attachPlayerLensLayer, createPlayerLensCamera, createPlayerLensController } from './playerIndicator.js';
import { beginPixelFrameSnap, endPixelFrameSnap, resolveScenePixelSize } from './pixelSnap.js';
import {
  ensureHealthConfig, updateHealth, applyBandage, inflictWound, getWalkMultiplier, createHealthUI,
  BODY_PARTS, defaultHealthParts, partMeta,
} from './health.js';
import { createDamageZones } from './damageZones.js';
import { tickCharacterSystems } from './characterSheet.js';
import { ensureMetaConfig, createDeathUI } from './metaProgression.js';
import { ensureWorldLevel } from './levels.js';
import { createTacticalMinimap, ensureTacticalHud, getViewHeadingOnGround } from './tacticalMinimap.js';
import { greenhousePoisFromConfig, drawGreenhouseMap } from './mapProfiles/greenhouse.js';
import { createHealthDollPreview } from './healthPreview.js';
import { assetUrl, assetDir } from './paths.js';
import {
  createFluffyTreeKit, setTreePalette, applyTreePaletteToScene, applyTreeScalesToScene,
} from './fluffyTree.js';
import { createSceneEditor } from './sceneEditor.js';
import { resolveGameplaySpawn, applySpawnToPlayer } from './sceneEditorSpawn.js';
import { createProbeStreamer } from './probeStreaming.js';
import { createGrassField } from './foliageGrass.js';
import { createFoliagePainter } from './foliagePainter.js';
import { bindFoliageDevPanel } from './foliageDevPanel.js';
import { extractFluffyGltfAssets } from './fluffyAssets.js';
import { ensureDevQuickStart, shouldSkipStartup } from './devQuickStart.js';

const $ = (id) => document.getElementById(id);
const CROWD_CENTER = { x: 0, z: 10.5 };                     // courtyard in front of the doorway
const TONE = { ACES: THREE.ACESFilmicToneMapping, Neutral: THREE.NeutralToneMapping, AgX: THREE.AgXToneMapping, None: THREE.NoToneMapping };

function fail(title, nodes = []) {
  $('loading').classList.add('error');
  $('status').textContent = title;
  $('error-detail').replaceChildren(...nodes);
}

function setLoadProgress(pct, label) {
  const n = Math.min(100, Math.max(0, pct));
  const fill = document.getElementById('loading-progress-fill');
  const track = document.querySelector('.load-progress__track');
  const pctEl = document.getElementById('loading-progress-pct');
  const scale = (n / 100).toFixed(4);
  if (track) track.style.setProperty('--load-pct', scale);
  if (fill) fill.setAttribute('aria-valuenow', String(Math.round(n)));
  if (pctEl) pctEl.textContent = `${Math.round(n)}%`;
  if (label) {
    const st = $('status');
    if (st) st.textContent = label;
  }
}

function hideLoading() {
  setLoadProgress(100, 'Ready');
  const el = $('loading');
  el.classList.remove('is-baking');
  el.setAttribute('aria-busy', 'false');
  el.classList.add('done');
  setTimeout(() => el.remove(), 900);
}

async function loadAssets() {
  const gltf = new GLTFLoader();
  const tex = new THREE.TextureLoader();
  const playerChar = getPlayerCharacter();
  const [hdr, playerGltf, michelle, suzanne, diffuse, normal, fluffyGltf, jolt] = await Promise.all([
    new HDRLoader().setPath(assetDir('assets/textures/equirectangular')).loadAsync('lobe.hdr'),
    gltf.loadAsync(assetUrl(playerChar.url)),
    gltf.loadAsync(assetUrl('assets/models/gltf/Michelle.glb')),
    new THREE.BufferGeometryLoader().setPath(assetDir('assets/models/json')).loadAsync('suzanne_buffergeometry.json'),
    tex.loadAsync(assetUrl('assets/textures/floors/FloorsCheckerboard_S_Diffuse.jpg')),
    tex.loadAsync(assetUrl('assets/textures/floors/FloorsCheckerboard_S_Normal.jpg')),
    gltf.loadAsync(assetUrl('assets/models/gltf/fluffy/landscape-glb.glb')).catch(() => null),
    loadPhysics(),
  ]);
  return { hdr, playerGltf, playerChar, michelle, suzanne, diffuse, normal, jolt, fluffyGltf };
}

async function boot() {
  loadSavedConfig();
  ensureWorldLevel(CONFIG);
  if (!CONFIG.spawn?.ready) {
    if (shouldSkipStartup(CONFIG)) {
      ensureDevQuickStart(CONFIG);
    } else {
      const next = CONFIG.spawn?.worldContinues ? './spawn.html?continue=1' : './spawn.html';
      window.location.replace(new URL(next, window.location.href).href);
      return;
    }
  }

  const wantWebGL = CONFIG.renderer?.api === 'webgl';
  const webgpuOk = WebGPU.isAvailable();
  if (wantWebGL || (!webgpuOk && CONFIG.renderer?.allowWebGLFallback)) {
    window.location.replace(new URL('./game-webgl.html', window.location.href).href);
    return;
  }
  if (!webgpuOk) return fail('This showcase needs WebGPU (or enable WebGL fallback in CONFIG).', [WebGPU.getErrorMessage()]);
  const isNeighborhood = CONFIG.world.levelId === 'neighborhood';
  ensureMetaConfig(CONFIG);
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
  setLoadProgress(8, 'Starting WebGPU renderer…');
  await renderer.init();

  setLoadProgress(22, 'Loading models, textures, and HDR…');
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
  if (isNeighborhood) {
    scene.background = new THREE.Color(0x0b0f14);
    fog.color.set(0x0b0f14);
    fog.near = 8;
    fog.far = 72;
    if (CONFIG.camera.mode === 'follow') CONFIG.camera.mode = 'iso';
  } else {
    scene.background = new THREE.Color(CONFIG.fog.color);
  }
  scene.fog = fog;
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

  setLoadProgress(42, isNeighborhood ? 'Building suburban neighborhood…' : 'Building the greenhouse…');
  if (isNeighborhood) mountNeighborhoodHud(CONFIG.character);
  const fluffyTrees = isNeighborhood && A.fluffyGltf ? createFluffyTreeKit(A.fluffyGltf) : null;
  const world = isNeighborhood
    ? buildNeighborhood(scene, { cfg: CONFIG, B, fluffy: fluffyTrees })
    : buildRoom(scene, { diffuse: A.diffuse, normal: A.normal, cfg: CONFIG, B });
  const grassField = createGrassField(scene, CONFIG);
  const fluffyExtract = A.fluffyGltf ? extractFluffyGltfAssets(A.fluffyGltf) : null;
  if (CONFIG.foliage?.grass?.useGlbBladeTexture && fluffyExtract?.grassAlphaMap) {
    grassField.setAlphaMap(fluffyExtract.grassAlphaMap);
  }
  if (CONFIG.foliage) grassField.applyFromConfig(CONFIG.foliage);
  if (fluffyExtract?.meshNames?.length) {
    console.info('[foliage] landscape-glb meshes:', fluffyExtract.meshNames.join(', '));
  }
  const applyTreeScales = () => {
    const t = CONFIG.foliage?.trees;
    if (t) applyTreeScalesToScene(scene, t);
  };
  const applyTreeColors = () => {
    const t = CONFIG.foliage?.trees;
    if (!t) return;
    if (fluffyTrees) {
      fluffyTrees.setPalette(t);
      fluffyTrees.applyPaletteToScene(scene);
    } else {
      setTreePalette(t);
      applyTreePaletteToScene(scene, t);
    }
    applyTreeScales();
  };
  applyTreeColors();
  const L = buildLighting(scene, B, CONFIG);
  L.glowCenter = world.glowCenter;
  if (isNeighborhood) {
    mountSporesOnStreetLamps(L, scene, world.streetLampMounts);
    L.bulb.intensity = 0;
    L.warm.intensity = 0;
    L.cool.intensity = 0;
  }
  enableLensLightLayers(scene, L);
  const glow = buildGlowPatch(scene, world, L, B);
  const defaultSpawn = isNeighborhood ? { x: -2, z: 1 } : null;
  const resolvedSpawn = resolveGameplaySpawn(CONFIG, defaultSpawn);
  const walkSurfaces = () => (world.walkSurfaces?.length ? world.walkSurfaces : [world.ground]).filter(Boolean);
  const player = createPlayer(scene, A.playerGltf, CONFIG, world.colliders, resolvedSpawn
    ? { x: resolvedSpawn.x, y: resolvedSpawn.y ?? 0, z: resolvedSpawn.z }
    : null);
  if (resolvedSpawn?.facing != null) player.group.rotation.y = resolvedSpawn.facing;
  if (CONFIG.player.surfaceSnap) {
    const foot = CONFIG.player.footOffset ?? player.footOffset;
    applySurfaceSnap(player.position, foot, walkSurfaces(), 0, 0, scene);
  }
  if (isNeighborhood) rig.set('iso');
  const playerLensCamera = features.wallLens ? createPlayerLensCamera(camera) : null;
  if (features.wallLens) attachPlayerLensLayer(player);
  const crowdCenter = isNeighborhood ? { x: -2, z: 1 } : CROWD_CENTER;
  const crowd = createCrowd(scene, A.michelle, CONFIG, B, crowdCenter);
  const lab = createLab(scene, A.suzanne, CONFIG);
  const shafts = createShafts(scene, CONFIG, B);
  const pipeline = createPipeline(renderer, scene, camera, CONFIG, playerLensCamera ? { playerCamera: playerLensCamera } : null);
  applyPixelRatio();
  const playerLens = createPlayerLensController(CONFIG, playerLensCamera, pipeline.lensUniforms);
  const dollCanvas = document.getElementById('health-doll-3d');
  let dollPreview = null;
  if (dollCanvas) {
    try {
      dollPreview = await createHealthDollPreview(dollCanvas, player.group);
    } catch (err) {
      console.warn('Health doll preview disabled:', err);
    }
  }
  const healthUi = createHealthUI(CONFIG, { onChange: saveConfig, dollPreview });
  healthUi.render();
  const deathUi = createDeathUI(CONFIG, {
    save: saveConfig,
    onContinueWorld: () => {
      window.location.assign(new URL('./spawn.html?continue=1', window.location.href).href);
    },
    onMainMenu: () => {
      window.location.assign(new URL('./index.html', window.location.href).href);
    },
  });
  deathUi.bind();
  const sceneEditor = createSceneEditor({
    scene,
    camera,
    renderer,
    orbit,
    rig,
    getLevelId: () => CONFIG.world?.levelId ?? 'greenhouse',
    config: CONFIG,
    saveConfig,
    getPlayer: () => player,
    getWalkSurfaces: walkSurfaces,
  });
  if (world.editables?.length) sceneEditor.registerMany(world.editables);
  const foliagePainter = createFoliagePainter({
    renderer,
    camera,
    scene,
    grass: grassField,
    getGroundMeshes: walkSurfaces,
    getLevelId: () => CONFIG.world?.levelId ?? (isNeighborhood ? 'neighborhood' : 'greenhouse'),
    config: CONFIG,
    onPaletteChange: applyTreeColors,
    saveConfig,
  });
  foliagePainter.loadFromStorage();
  if (isNeighborhood && grassField.blades.length === 0) {
    const sc = CONFIG.foliage?.scatter ?? {};
    const p = CONFIG.foliage?.painter;
    const hw = sc.rectHalfW ?? 24;
    const hd = sc.rectHalfD ?? 20;
    const n = sc.count ?? 2400;
    grassField.scatterRect(-6, 3, hw, hd, n, p);
    grassField.scatterRect(14, -8, hw * 0.75, hd * 0.8, Math.round(n * 0.6), p);
  }

  const hazardZones = createDamageZones(scene, CONFIG);
  hazardZones.setVisible(CONFIG.damageZones?.showMarkers !== false);
  if (shafts.editables?.length) sceneEditor.registerMany(shafts.editables);
  if (hazardZones.editables?.length) sceneEditor.registerMany(hazardZones.editables);
  sceneEditor.setPersistHooks({
    onScenePersist() {
      shafts.syncAnchorsToConfig?.();
      saveConfig();
    },
  });
  sceneEditor.loadFromStorage();
  sceneEditor.applyActiveSpawnToPlayer();
  const tacticalHud = ensureTacticalHud(CONFIG);
  const playerHeadingEuler = new THREE.Euler();
  let tacticalMinimap = null;
  if (tacticalHud.enabled !== false) {
    tacticalMinimap = createTacticalMinimap({
      settings: tacticalHud,
      zoneCaption: isNeighborhood ? 'KNOX SUBURB' : 'GLASSHOUSE',
      pois: isNeighborhood ? NEIGHBORHOOD_POIS : greenhousePoisFromConfig(CONFIG),
      getPlayer: () => {
        playerHeadingEuler.setFromQuaternion(player.group.quaternion, 'YXZ');
        return {
          x: player.position.x,
          z: player.position.z,
          heading: playerHeadingEuler.y,
          viewHeading: getViewHeadingOnGround(camera),
          mode: rig.mode,
        };
      },
      drawMapLayer: (ctx) => (isNeighborhood ? drawNeighborhoodMap(ctx, world.roadAngle) : drawGreenhouseMap(ctx)),
      onPing: (wx, wz) => {
        player.position.set(wx, 0, wz);
        if (CONFIG.player.surfaceSnap) {
          const foot = CONFIG.player.footOffset > 0 ? CONFIG.player.footOffset : player.footOffset;
          applySurfaceSnap(player.position, foot, walkSurfaces(), 0, 0, scene);
        }
      },
    });
  }
  const rendererSize = new THREE.Vector2();
  const physics = A.jolt ? buildPhysicsDemo(scene, A.jolt, CONFIG, B) : null;
  if (A.jolt) A.jolt.addScene(scene);   // after every physics mesh exists

  const bakeHide = () => [crowd.root, lab.group, shafts.group];
  let probeBakeBusy = false;
  let probeLiveAcc = 0;
  let pendingFullProbeBake = false;
  let giBootDone = true;
  let probeVolumeBaker = null;
  if (CONFIG.probes.gi && !CONFIG.probes.streaming && CONFIG.probes.preBakeOnLoad !== false) {
    pendingFullProbeBake = true;
  }

  let probeStreamer = null;
  if (CONFIG.probes.gi && CONFIG.probes.streaming) {
    probeStreamer = createProbeStreamer({
      L,
      scene,
      renderer,
      getCfg: () => CONFIG,
      getPlayerPos: () => player.position,
      getCamera: () => camera,
      getLevelId: () => CONFIG.world?.levelId ?? 'greenhouse',
      bakeHide,
      enableLensLayers: () => enableLensLightLayers(scene, L),
    });
    L.probes.streamer = probeStreamer;
  }

  const startProbeVolumeBake = (fullQuality = true) => {
    if (probeStreamer) {
      probeStreamer.rebakeAll(fullQuality);
      CONFIG.probes.hasBake = true;
      saveConfig();
      return;
    }
    if (!CONFIG.probes.gi) return;
    if (probeBakeBusy || probeVolumeBaker?.active) {
      if (fullQuality) pendingFullProbeBake = true;
      return;
    }
    probeVolumeBaker?.cancel();
    const bakeCfg = probeBakeConfig(CONFIG, fullQuality);
    const levelId = CONFIG.world?.levelId ?? (isNeighborhood ? 'neighborhood' : 'greenhouse');
    const layout = getLevelProbeLayout(levelId);
    $('loading')?.classList.add('is-baking');
    $('status').textContent = fullQuality ? 'Baking probe volume…' : 'Updating probe preview…';
    probeBakeBusy = true;
    probeVolumeBaker = createProbeVolumeBaker({
      L,
      renderer,
      scene,
      cfg: bakeCfg,
      layout,
      hideMeshes: bakeHide(),
      onProgress(t) {
        const pct = 72 + t * 22;
        if (!$('loading')?.classList.contains('done')) {
          setLoadProgress(pct, `Baking probe volume… ${Math.round(pct)}%`);
        }
      },
      onComplete() {
        CONFIG.probes.hasBake = true;
        saveConfig();
        enableLensLightLayers(scene, L);
        probeBakeBusy = false;
        $('loading')?.classList.remove('is-baking');
        $('status').textContent = 'Probe volume ready';
        if (!$('loading')?.classList.contains('done')) setLoadProgress(96, 'Probe volume ready');
      },
      onError() {
        probeBakeBusy = false;
        $('loading')?.classList.remove('is-baking');
        $('status').textContent = 'Probe bake failed — direct lighting only';
      },
    });
    probeVolumeBaker.start();
  };

  const runProbeBake = (fullQuality) => startProbeVolumeBake(fullQuality);

  const applyProbeBake = () => {
    pendingFullProbeBake = true;
  };

  const clearProbeBake = () => {
    if (probeStreamer) {
      probeStreamer.dispose();
      L.probes.streamer = null;
      probeStreamer = null;
    } else disposeProbes(L, scene);
    CONFIG.probes.hasBake = false;
    saveConfig();
    probeLiveAcc = 0;
    $('status').textContent = CONFIG.probes.livePreview
      ? 'Probe bake cleared — live preview will rebuild'
      : 'Probe bake cleared — direct + HDR only until you Apply bake';
  };

  if (CONFIG.probes.gi) {
    enableLensLightLayers(scene, L);
    $('status').textContent = CONFIG.probes.streaming
      ? 'Probe GI — streaming tiles (dev)'
      : CONFIG.probes.preBakeOnLoad
        ? 'Probe GI — baking global grid…'
        : CONFIG.probes.livePreview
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
    if (sceneEditor.handleKey(e, typing(e))) return;
    if (foliagePainter.handleKey(e, typing(e))) return;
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
    if (e.code === 'Escape') { saveConfig(); window.location.assign(new URL('index.html', window.location.href).href); }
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
    fog.near = CONFIG.fog.near;
    fog.far = CONFIG.fog.far;
    if (isNeighborhood) {
      const nbBg = 0x0b0f14;
      scene.background.set(nbBg);
      fog.color.set(nbBg);
    } else {
      fog.color.set(CONFIG.fog.color);
      scene.background.set(CONFIG.fog.color);
    }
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

  const savestateInfo = { latest: '—', slots: 0 };
  const refreshSavestateInfo = () => {
    const s = getSavestateStatus();
    savestateInfo.latest = s.hasLatest
      ? `${s.label ?? 'Save'} · ${new Date(s.savedAt).toLocaleString()}`
      : 'No snapshot yet';
    savestateInfo.slots = s.slots.length;
  };
  refreshSavestateInfo();

  const fsave = gui.addFolder('Savestate (local JSON)');
  const namedSlot = { id: 'my-tune-1' };
  fsave.add({
    saveAll: () => {
      const r = writeSavestate({ label: 'All settings', slotId: 'latest' });
      refreshSavestateInfo();
      $('status').textContent = r.ok ? 'Saved all settings (config + grass paint + layout)' : `Save failed: ${r.error}`;
    },
  }, 'saveAll').name('Save all settings now');
  fsave.add({
    loadLatest: () => {
      const r = loadSavestate('latest', { reloadPage: true });
      if (!r.ok) $('status').textContent = r.error ?? 'Nothing to load';
    },
  }, 'loadLatest').name('Load latest (reload page)');
  fsave.add({
    download: () => {
      downloadSavestateJson('PZO export');
      $('status').textContent = 'Savestate JSON downloaded';
    },
  }, 'download').name('Download .json backup');
  fsave.add({
    importFile: () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        const r = importSavestateFromText(await file.text(), { reloadPage: true });
        if (!r.ok) $('status').textContent = `Import failed: ${r.error}`;
      };
      input.click();
    },
  }, 'importFile').name('Import .json (reload)');
  fsave.add(namedSlot, 'id').name('Named slot id');
  fsave.add({
    saveNamed: () => {
      const r = writeSavestate({ label: namedSlot.id, slotId: namedSlot.id });
      refreshSavestateInfo();
      $('status').textContent = r.ok ? `Saved slot “${namedSlot.id}”` : r.error;
    },
  }, 'saveNamed').name('Save to named slot');
  fsave.add({
    loadNamed: () => {
      const r = loadSavestate(namedSlot.id, { reloadPage: true });
      if (!r.ok) $('status').textContent = r.error ?? 'Slot missing';
    },
  }, 'loadNamed').name('Load named slot (reload)');
  fsave.add(savestateInfo, 'latest').name('Latest snapshot').listen().disable();
  fsave.add(savestateInfo, 'slots').name('Named slots kept').listen().disable();
  fsave.open();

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
  on(fp.add(CONFIG.probes, 'livePreview').name('Live preview (legacy static grid only)'));
  on(fp.add(CONFIG.probes, 'liveIntervalSec', 0.25, 3, 0.05).name('Live interval (sec)'));
  on(fp.add(CONFIG.probes, 'liveCubemap', 6, 24, 1).name('Live cubemap size'));
  on(fp.add(CONFIG.probes, 'liveBounces', 0, 2, 1).name('Live bounces'));
  on(fp.add(CONFIG.probes, 'preBakeOnLoad').name('Pre-bake global GI on load (reload)'));
  on(fp.add(CONFIG.probes, 'streaming').name('Streaming tiles (experimental)'));
  on(fp.add(CONFIG.probes, 'maxActiveGrids', 1, 4, 1).name('Max active grids (visible)'));
  on(fp.add(CONFIG.probes, 'frustumCull').name('Cull off-screen tiles'));
  on(fp.add(CONFIG.probes, 'cellSpacing', 8, 20, 1).name('World cell spacing (m)'));
  on(fp.add(CONFIG.probes, 'cellLoadRadius', 1, 4, 1).name('Cells to preload around player'));
  on(fp.add(CONFIG.probes, 'viewDepthMax', 8, 48, 1).name('Max tile distance (m)'));
  on(fp.add(CONFIG.probes, 'volumeX', 4, 18, 0.5).name('Tile width X'));
  on(fp.add(CONFIG.probes, 'volumeY', 2, 10, 0.5).name('Tile height Y'));
  on(fp.add(CONFIG.probes, 'volumeZ', 4, 18, 0.5).name('Tile depth Z'));
  on(fp.add(CONFIG.probes, 'probesX', 2, 6, 1).name('Probes along X'));
  on(fp.add(CONFIG.probes, 'probesY', 1, 4, 1).name('Probes along Y'));
  on(fp.add(CONFIG.probes, 'probesZ', 2, 6, 1).name('Probes along Z'));
  on(fp.add(CONFIG.probes, 'followY', 0.5, 6, 0.1).name('Tile center Y'));
  on(fp.add(CONFIG.probes, 'bakeFar', 6, 24, 0.5).name('Bake capture far (once per tile)'));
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

  const fpx = gui.addFolder('Pixelation (official pass)');
  CONFIG.pixelSnap = CONFIG.pixelSnap || {};
  const syncPixelGui = () => {
    const px = { ...CONFIG.pixelate, scenePixelSize: resolveScenePixelSize(CONFIG.pixelate, camera, player.position, rig) };
    pipeline.syncPixelFromConfig?.(px);
  };
  on(fpx.add(CONFIG.pixelate, 'enabled').name('Pixelate on'), () => { toggleSnapCtrls(); syncPixelGui(); });
  on(fpx.add(CONFIG.pixelate, 'pixelSize', 1, 16, 1).name('Pixel size'), syncPixelGui);
  on(fpx.add(CONFIG.pixelate, 'dynamicPixelSize').name('Zoom-based pixel size'), syncPixelGui);
  on(fpx.add(CONFIG.pixelate, 'pixelSizeNear', 1, 8, 1).name('Pixel size (close)'), syncPixelGui);
  on(fpx.add(CONFIG.pixelate, 'pixelSizeFarMin', 2, 8, 1).name('Pixel size far (min)'), syncPixelGui);
  on(fpx.add(CONFIG.pixelate, 'pixelSizeFarMax', 2, 12, 1).name('Pixel size far (max)'), syncPixelGui);
  on(fpx.add(CONFIG.pixelate, 'normalEdgeStrength', 0, 2, 0.05).name('Normal edge strength'), syncPixelGui);
  on(fpx.add(CONFIG.pixelate, 'depthEdgeStrength', 0, 1, 0.05).name('Depth edge strength'), syncPixelGui);
  const fps = fpx.addFolder('Pixel snapping');
  const snapMaster = fps.add(CONFIG.pixelSnap, 'enabled').name('Enable snapping');
  const toggleSnapCtrls = () => fps.controllers.forEach((c) => {
    if (c !== snapMaster) c.enable(CONFIG.pixelSnap.enabled && CONFIG.pixelate.enabled);
  });
  snapMaster.onChange(toggleSnapCtrls);
  on(fps.add(CONFIG.pixelSnap, 'pixelAlignedPanning').name('Pixel-aligned panning'));
  on(fps.add(CONFIG.pixelSnap, 'pixelAlignedObjects').name('Pixel-aligned objects (player)'));
  on(fps.add(CONFIG.pixelSnap, 'snapWhileMoving').name('Pixel snap while moving'));
  on(fps.add(CONFIG.pixelSnap, 'rotationSnap', 0, 90, 1).name('Object rotation snap (deg)'));
  on(fps.add(CONFIG.pixelSnap, 'cameraRotationSnap', 0, 90, 1).name('Camera rotation snap (deg)'));
  on(fps.add(CONFIG.pixelSnap, 'cameraZoomSnap', 0, 1, 0.05).name('Camera zoom snap (0=off)'));
  toggleSnapCtrls();

  const frApi = gui.addFolder('Renderer API');
  frApi.add({ api: CONFIG.renderer.api ?? 'auto' }, 'api').name('Active (reload)').disable();
  on(frApi.add(CONFIG.renderer, 'api', ['auto', 'webgpu', 'webgl']).name('Backend'), reload);
  on(frApi.add(CONFIG.renderer, 'allowWebGLFallback').name('Redirect to WebGL if no GPU'));

  const fpl = gui.addFolder('Character');
  on(fpl.add(CONFIG.player, 'character', Object.keys(PLAYER_CHARACTERS)).name('Model preset (reload)'), () => {
    reload();
    setTimeout(() => dollPreview?.rebuild(player.group), 500);
  });
  fpl.add({ active: A.playerChar.label }, 'active').name('Active model').disable();
  on(fpl.add(CONFIG.player, 'walkVelocity', 0, 8, 0.1).name('Walk speed'));
  on(fpl.add(CONFIG.player, 'runVelocity', 0, 12, 0.1).name('Run speed'));
  on(fpl.add(CONFIG.player, 'rotateSpeed', 0.01, 0.3, 0.01).name('Turn speed'));
  on(fpl.add(CONFIG.player, 'fadeDuration', 0, 2, 0.05).name('Blend time'));
  on(fpl.add(CONFIG.player, 'syncTransitions').name('Synced blends'));
  on(fpl.add(CONFIG.player, 'radius', 0.1, 0.6, 0.01).name('Collision radius'));
  on(fpl.add(CONFIG.player, 'skeleton').name('Show skeleton'));
  on(fpl.add(CONFIG.player, 'surfaceSnap').name('Surface snap (feet to ground)'));
  on(fpl.add(CONFIG.player, 'surfaceSnapSmooth', 0, 48, 1).name('Surface snap smooth'));
  on(fpl.add(CONFIG.player, 'footOffset', 0, 3, 0.01).name('Foot offset override'));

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
  on(fs.add(CONFIG.shafts, 'dustSpeed', 0, 0.2, 0.01).name('Dust speed'));
  on(fs.add(CONFIG.shafts, 'dustOpacity', 0, 0.3, 0.01).name('Dust opacity'));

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
  fhp.add({
    simulateDeath: () => {
      CONFIG.health.overall = 0;
      deathUi.show({ cause: 'Dev: fatal damage', position: { x: player.position.x, z: player.position.z } });
    },
  }, 'simulateDeath').name('Test: death / wipe rules');
  fhp.add({ openPanel: () => { CONFIG.health.panelOpen = true; healthUi.render(); } }, 'openPanel').name('Open health panel');
  if (CONFIG.damageZones) {
    on(fhp.add(CONFIG.damageZones, 'enabled').name('Hazard zones on'));
    on(fhp.add(CONFIG.damageZones, 'showMarkers').name('Show zone markers'), (v) => hazardZones.setVisible(v));
  }

  const fdev = gui.addFolder('Dev shortcuts');
  CONFIG.dev = CONFIG.dev || { skipStartup: false };
  on(fdev.add(CONFIG.dev, 'skipStartup').name('Skip spawn → play in-place'));
  fdev.add({
    note: 'Also ?dev=1 on game.html URL',
  }, 'note').name('Hint').disable();

  const fx = gui.addFolder('Display');
  on(fx.add(CONFIG, 'hud').name('Show HUD (U)'));
  on(fx.add(CONFIG, 'stats').name('Show FPS'));
  if (CONFIG.tacticalHud) {
    const ft = gui.addFolder('Tactical minimap');
    on(ft.add(CONFIG.tacticalHud, 'enabled').name('Minimap on (M)'), reload);
    on(ft.add(CONFIG.tacticalHud, 'autoRotate').name('Rotate with heading'));
    on(ft.add(CONFIG.tacticalHud, 'compass').name('Compass badges'));
    on(ft.add(CONFIG.tacticalHud, 'zoom', 2, 8.5, 0.1).name('Zoom scale'));
  }
  const fse = gui.addFolder('Scene editor');
  fse.add({ open: () => sceneEditor.setEnabled(true) }, 'open').name('Open panel (`)');
  fse.add({ toggle: () => sceneEditor.toggle() }, 'toggle').name('Toggle (`)');
  fse.add({ log: () => console.log(JSON.stringify(sceneEditor.serialize(), null, 2)) }, 'log').name('Log layout JSON');
  fse.add({ save: () => { localStorage.setItem(`pzo.sceneLayout.v1.${CONFIG.world?.levelId ?? 'greenhouse'}`, JSON.stringify(sceneEditor.serialize(), null, 2)); } }, 'save').name('Save to browser');
  fse.add({ load: () => sceneEditor.loadFromStorage() }, 'load').name('Load saved');

  bindFoliageDevPanel(gui, {
    CONFIG, on, saveConfig, grassField, fluffyTrees, foliagePainter, applyTreeColors, applyTreeScales, player, scene,
  });

  const fwl = gui.addFolder('World / level');
  const activeLevel = CONFIG.world.levelId === 'neighborhood' ? 'neighborhood' : 'greenhouse';
  fwl.add({ level: activeLevel }, 'level').name('Active map').disable();
  if (activeLevel === 'greenhouse') {
    fwl.add({
      neighborhood: () => {
        CONFIG.world.levelId = 'neighborhood';
        saveConfig();
        reload();
      },
    }, 'neighborhood').name('Switch → Neighborhood (reload)');
  } else {
    fwl.add({
      greenhouse: () => {
        CONFIG.world.levelId = 'greenhouse';
        saveConfig();
        reload();
      },
    }, 'greenhouse').name('Switch → Greenhouse (reload)');
  }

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
      startProbeVolumeBake(true);
    }
    if (probeVolumeBaker?.active) {
      probeVolumeBaker.tick();
    }
    applyScene();
    const walkMul = CONFIG.health?.enabled ? getWalkMultiplier(CONFIG) : 1;
    const healthResult = updateHealth(CONFIG, dt);
    if (healthResult?.died && !deathUi.active) {
      deathUi.show({
        cause: healthResult.cause,
        position: { x: player.position.x, z: player.position.z },
      });
    }
    const alive = CONFIG.spawn?.ready && CONFIG.character && !deathUi.active;
    if (alive) {
      tickCharacterSystems(CONFIG, dt, {
        running: keys[2] > 0 && walkMul > 0.4,
        inFog: CONFIG.fog?.enabled && CONFIG.health?.enabled,
      });
      if (keys[0] || keys[1]) {
        CONFIG.character.stats.distanceKm += dt * (keys[2] ? 0.0048 : 0.0022);
      }
    }
    healthUi.tickToast(dt);
    renderer.getSize(rendererSize);
    hazardZones.update(dt, player.position, CONFIG, camera, rendererSize, ({ zone, part }) => {
      healthUi.toast(`${zone.label} — ${partMeta(part).label}`);
      if (zone.id === 'spores') {
        CONFIG.character.temperature.wetness = Math.min(100, CONFIG.character.temperature.wetness + 15);
      }
      CONFIG.health.panelOpen = true;
      healthUi.render();
      saveConfig();
    });
    if (alive && !sceneEditor.blocksGameplay() && !foliagePainter.blocksGameplay()) {
      player.update(dt, keys, rig.mode, camera, orbit.getAzimuthalAngle(), walkMul);
      if (CONFIG.player.surfaceSnap) {
        const foot = CONFIG.player.footOffset > 0 ? CONFIG.player.footOffset : player.footOffset;
        applySurfaceSnap(
          player.position,
          foot,
          walkSurfaces(),
          CONFIG.player.surfaceSnapSmooth ?? 22,
          dt,
          scene,
        );
      }
    }
    if (tacticalMinimap) tacticalMinimap.update(t);
    if (CONFIG.health?.panelOpen && CONFIG.character?.activeTab === 'health') dollPreview?.render();
    sceneEditor.updateViewport(dt, keys, held);
    if (!sceneEditor.blocksCameraRig()) {
      rig.update(dt, player.position);
    }
    if (probeStreamer) {
      probeStreamer.update(dt);
      probeBakeBusy = probeStreamer.isBusy();
    } else if (
      CONFIG.probes.gi
      && CONFIG.probes.livePreview
      && !probeBakeBusy
      && !probeVolumeBaker?.active
      && CONFIG.probes.hasBake
    ) {
      probeLiveAcc += dt;
      if (probeLiveAcc >= (CONFIG.probes.liveIntervalSec ?? 0.75)) {
        probeLiveAcc = 0;
        runProbeBake(false);
      }
    }
    if (probeBakeInfo) {
      probeBakeInfo.text = CONFIG.probes.streaming
        ? (probeBakeBusy ? 'baking tile…' : 'view cull')
        : CONFIG.probes.hasBake
          ? (probeBakeBusy ? 'updating…' : CONFIG.probes.livePreview ? 'live + baked' : 'baked')
          : (probeBakeBusy ? 'preview…' : 'none');
    }
    if (CONFIG.camera.cutaway && rig.mode === 'iso') rig.cutaway(dt, world.cutaway, player.position);
    if (pipeline.lensUniforms) playerLens.update(dt, camera, player.position, world.occluders);
    updateLighting(L, CONFIG, t, world.glowCenter);
    if (fluffyTrees) fluffyTrees.update(t, L.travel);
    if (CONFIG.foliage?.grass?.enabled !== false) grassField.update(t);
    if (CONFIG.shafts.enabled || CONFIG.lamps.skylights) {
      try {
        shafts.update(dt, L.travel, CONFIG.shafts, rig.mode === 'iso');
      } catch (err) {
        console.error('[PZO] shaft update failed:', err);
      }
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
    const lookTarget = new THREE.Vector3(player.position.x, player.position.y + 0.9, player.position.z);
    const playerMoving = alive && (keys[0] !== 0 || keys[1] !== 0);
    const snapState = beginPixelFrameSnap(CONFIG, renderer, camera, {
      playerGroup: player.group,
      orbit,
      rig,
      pixelSize: scenePixelSize,
      isoFocus: lookTarget,
      playerMoving,
    });
    pipeline.render();
    endPixelFrameSnap(camera, player.group, snapState);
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

    if (!ready && giBootDone) {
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
  setLoadProgress(88, 'Starting simulation…');
  renderer.setAnimationLoop(frame);

  // Everything is reachable from the console: window.SHOWCASE.CONFIG, .player, .lab, .rebake(), ...
  window.SHOWCASE = {
    CONFIG, renderer, scene, camera, orbit, world, lighting: L, player, crowd, lab, shafts, pipeline,
    physics, rig, glow, playerLens, quality, rebake, applyProbeBake, clearProbeBake, healthUi, hazardZones,
    applyBandage, inflictWound, sceneEditor, foliagePainter, grassField, probeStreamer,
    saveAllSettings: () => writeSavestate({ label: 'Console', slotId: 'latest' }),
    loadLatestSavestate: () => loadSavestate('latest', { reloadPage: true }),
    exportSavestateJson: downloadSavestateJson,
  };
}

boot().catch((err) => {
  console.error(err);
  fail('Something went wrong while starting.', [document.createTextNode(String((err && err.message) || err))]);
});
