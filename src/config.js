// ============================================================================
//  CONFIG: every tunable value in the showcase lives here.
//  * The dev panel (top-right, "PZO · Dev panel") is bound to this object.
//  * window.SHOWCASE.CONFIG exposes it in the browser console.
//  * Changes persist in localStorage. "Reset everything" clears them.
//  * Items marked (reload) change GPU allocations and reload the page.
// ============================================================================

export const STORAGE_KEY = 'pzo.config.v1';
const LEGACY_STORAGE_KEY = 'glasshouse-showcase.config.v1';

/** Player GLB presets — set CONFIG.player.character, then reload (dev panel). */
export const PLAYER_CHARACTERS = {
  soldier: {
    label: 'Three.js Soldier',
    url: 'assets/models/gltf/Soldier.glb',
    clips: { mode: 'index', Idle: 0, Walk: 3, Run: 1 },
    materials: 'soldier',
    modelYaw: Math.PI,
    groupYaw: Math.PI,
    scale: 1,
  },
  basp: {
    label: 'PZO BASP Sandbox (Blender / UE5 sample rig)',
    url: 'SKM_BASP_SandboxCharacter.glb',
    clips: { mode: 'name', Idle: 'Idle', Walk: 'Walk', Run: 'Run', fallback: 'ArmatureAction' },
    materials: 'default',
    modelYaw: 0,
    groupYaw: Math.PI,
    scale: 1,
  },
  michelle: {
    label: 'Michelle (sample)',
    url: 'assets/models/gltf/Michelle.glb',
    clips: { mode: 'index', Idle: 0, Walk: 1, Run: 2 },
    materials: 'default',
    modelYaw: 0,
    groupYaw: Math.PI,
    scale: 1,
  },
};

export function getPlayerCharacter() {
  const key = PLAYER_CHARACTERS[CONFIG.player.character] ? CONFIG.player.character : 'soldier';
  return { key, ...PLAYER_CHARACTERS[key] };
}

// Quality presets choose the scene budgets. "auto" picks one from the device.
// Visual tier (what you see). Budget numbers live in QUALITY_PRESETS.
export const QUALITY_FEATURES = {
  potato: { wallLens: false, shafts: true, skylights: false, glow: false, probesGi: false, shadows: false, godRays: false, stats: false, env: false, demo: false },
  low:    { wallLens: true, shafts: true, skylights: false, glow: false, probesGi: true, shadows: true, godRays: false, stats: true, env: true, demo: false },
  medium: { wallLens: true, shafts: true, skylights: true, glow: true, probesGi: true, shadows: true, godRays: false, stats: true, env: true, demo: false },
  high:   { wallLens: true, shafts: true, skylights: true, glow: true, probesGi: true, shadows: true, godRays: false, stats: true, env: true, demo: false },
  ultra:  { wallLens: true, shafts: true, skylights: true, glow: true, probesGi: true, shadows: true, godRays: true, stats: true, env: true, demo: true },
};

/** Launcher checkboxes mirror tier feature flags (game applies full preset on load). */
export const PROBE_LIVE_PRESETS = {
  potato: { livePreview: false, liveIntervalSec: 1.5, liveCubemap: 8, liveBounces: 0 },
  low: { livePreview: true, liveIntervalSec: 1.1, liveCubemap: 10, liveBounces: 0 },
  medium: { livePreview: true, liveIntervalSec: 0.85, liveCubemap: 12, liveBounces: 0 },
  high: { livePreview: true, liveIntervalSec: 0.72, liveCubemap: 14, liveBounces: 0 },
  ultra: { livePreview: true, liveIntervalSec: 0.55, liveCubemap: 16, liveBounces: 0 },
};

export const LAUNCHER_OPTION_DEFAULTS = {
  potato: { shadows: false, wallLens: false, shafts: true },
  low: { shadows: true, wallLens: true, shafts: true },
  medium: { shadows: true, wallLens: true, shafts: true },
  high: { shadows: true, wallLens: true, shafts: true },
  ultra: { shadows: true, wallLens: true, shafts: true },
};

// Bump when preset budgets change so saved configs pick up new high-perf numbers.
export const BUILD_VERSION = 27;

export const GODRAY_WINDOW_SETS = {
  'front-right': (w) => w.side === 'front' && w.x >= 2,
  front: (w) => w.side === 'front',
  back: (w) => w.side === 'back',
  all: () => true,
};

export function filterGodrayWindows(windows, setName = 'front-right') {
  const pick = GODRAY_WINDOW_SETS[setName] || GODRAY_WINDOW_SETS['front-right'];
  return windows.filter(pick);
}

/** WebGPU god-rays (optional post; press G). Default window set = iso top-right arches only. */
/** God-ray *tuning* per tier; `enabled` is set from QUALITY_FEATURES (Ultra on, else off — press G anytime). */
export const GOD_RAYS_PRESETS = {
  potato: { style: 'good', samples: 20, threshold: 0.72, intensity: 1.05, decay: 0.965, density: 0.92, reach: 0.72, levels: 32, dither: 0.25, color: '#ffe8c8', windowRays: true, sunRays: false, windowSet: 'front' },
  low:    { style: 'good', samples: 28, threshold: 0.7, intensity: 1.08, decay: 0.965, density: 0.92, reach: 0.72, levels: 32, dither: 0.24, color: '#ffe8c8', windowRays: true, sunRays: false, windowSet: 'front' },
  medium: { style: 'classic', samples: 0, threshold: 1.6, intensity: 1.05, decay: 0.955, density: 0.82, reach: 0.6, levels: 24, dither: 0.6, color: '#ffe0a0', windowRays: false, sunRays: true, windowSet: 'front-right' },
  high:   { style: 'classic', samples: 0, threshold: 1.6, intensity: 1.05, decay: 0.955, density: 0.82, reach: 0.6, levels: 24, dither: 0.6, color: '#ffe0a0', windowRays: false, sunRays: true, windowSet: 'front-right' },
  ultra:  { style: 'classic', samples: 32, threshold: 2.41, intensity: 1.05, decay: 0.955, density: 0.82, reach: 0.6, levels: 24, dither: 0.6, color: '#ffe0a0', windowRays: true, sunRays: false, windowSet: 'all' },
};

/** Skylight beam + roof spot tuning per tier (Glasshouse-style down-light on medium+). */
export const SHAFT_LOOK_PRESETS = {
  potato: { intensity: 1.22, ditherStrength: 0.52, isoBoost: 1.28 },
  low:    { intensity: 1.38, ditherStrength: 0.78, isoBoost: 1.2 },
  medium: { intensity: 1.48, ditherStrength: 0.95, isoBoost: 1.12 },
  high:   { intensity: 1.48, ditherStrength: 0.95, isoBoost: 1.12 },
  ultra:  { intensity: 1.52, ditherStrength: 1, isoBoost: 1.08 },
};

export const LAMP_PRESETS = {
  potato: { ceiling: 16, skylights: false, skylightIntensity: 0 },
  low:    { ceiling: 24, skylights: false, skylightIntensity: 0 },
  medium: { ceiling: 30, skylights: true, skylightIntensity: 6.5 },
  high:   { ceiling: 30, skylights: true, skylightIntensity: 6.5 },
  ultra:  { ceiling: 34, skylights: true, skylightIntensity: 7.5 },
};

/** Low tiers: fake mesh beams. Medium+: three.js custom lighting (selective spots, no bulb meshes). */
export const SHAFT_RENDER_PRESETS = {
  potato: 'mesh',
  low: 'mesh',
  medium: 'custom',
  high: 'custom',
  ultra: 'custom',
};

/** Default pixelation / snap look when a quality preset is applied (reload applies budgets + look). */
export const PIXEL_LOOK_PRESETS = {
  potato: { pixelate: { enabled: true, pixelSize: 4, normalEdgeStrength: 0.12, depthEdgeStrength: 0 }, pixelSnap: { enabled: false, pixelAlignedPanning: false, pixelAlignedObjects: false, rotationSnap: 0 } },
  low:    { pixelate: { enabled: true, pixelSize: 3, normalEdgeStrength: 0.15, depthEdgeStrength: 0 }, pixelSnap: { enabled: false, pixelAlignedPanning: false, pixelAlignedObjects: false, rotationSnap: 0 } },
  medium: { pixelate: { enabled: true, pixelSize: 3, normalEdgeStrength: 0.15, depthEdgeStrength: 0 }, pixelSnap: { enabled: false, pixelAlignedPanning: false, pixelAlignedObjects: false, rotationSnap: 0 } },
  high:   { pixelate: { enabled: true, pixelSize: 3, normalEdgeStrength: 0.15, depthEdgeStrength: 0 }, pixelSnap: { enabled: false, pixelAlignedPanning: false, pixelAlignedObjects: false, rotationSnap: 0 } },
  ultra:  { pixelate: { enabled: true, pixelSize: 2, normalEdgeStrength: 0.15, depthEdgeStrength: 0 }, pixelSnap: { enabled: false, pixelAlignedPanning: false, pixelAlignedObjects: false, rotationSnap: 0 } },
};

export const QUALITY_PRESETS = {
  potato: { pixelRatio: 0.85, aa: false, shadowMap: 512, plants: 72, dust: 0, crowd: 0, boxes: 0, spheres: 0, glow: 0, labCount: 0, rayPass: 0, probeRes: 2, probeBounces: 0, cubemap: 8, pointShadows: false },
  low:    { pixelRatio: 1,    aa: false, shadowMap: 1024, plants: 280, dust: 180, crowd: 0, boxes: 36, spheres: 36, glow: 20, labCount: 0, rayPass: 0, probeRes: 4, probeBounces: 1, cubemap: 16, pointShadows: false },
  medium: { pixelRatio: 1.1,  aa: false, shadowMap: 1024, plants: 480, dust: 320, crowd: 0, boxes: 56, spheres: 56, glow: 28, labCount: 0, rayPass: 0, probeRes: 4, probeBounces: 2, cubemap: 24, pointShadows: false, shaftSegments: 22 },
  high:   { pixelRatio: 1.15, aa: false, shadowMap: 1024, plants: 520, dust: 380, crowd: 0, boxes: 48, spheres: 48, glow: 32, labCount: 0, rayPass: 0, probeRes: 4, probeBounces: 1, cubemap: 24, pointShadows: false, shaftSegments: 22 },
  ultra:  { pixelRatio: 1.5,  aa: true,  shadowMap: 2048, plants: 1200, dust: 1600, crowd: 24, boxes: 120, spheres: 120, glow: 48, labCount: 2000, rayPass: 32, probeRes: 6, probeBounces: 3, cubemap: 32, pointShadows: true, shaftSegments: 28 },
};

export const CONFIG = {
  quality: 'high',
  buildPreset: 'high',
  buildVersion: BUILD_VERSION,
  build: {
    pixelRatio: 1.15,
    aa: false,
    shadowMap: 1024,
    plants: 520,
    dust: 380,
    crowd: 0,
    boxes: 48,
    spheres: 48,
    glow: 32,
    shaftSegments: 22,
  },

  renderer: { exposure: 0.46, toneMapping: 'ACES', shadows: true, api: 'auto', allowWebGLFallback: true },
  sun: { elevation: 54, azimuth: 34, intensity: 9.9, color: '#ffffff', extent: 3 },
  env: { enabled: true, intensity: 1.5 },
  fog: { enabled: true, color: '#5c5c5c', near: 0, far: 34.5 },
  room: { floorColor: '#404040', wallColor: '#c4d3bd', leftWall: '#d2402a', rightWall: '#2b59d6' },
  lamps: { bulb: 2, ceiling: 30, warm: '#ffaa44', cool: '#88bbff', shadows: true, skylights: true, skylightIntensity: 6.5, skylightDistance: 11 },
  probes: {
    gi: true,
    helper: false,
    intensity: 1.05,
    resolution: 4,
    bounces: 1,
    cubemap: 24,
    livePreview: false,
    liveIntervalSec: 1.25,
    liveCubemap: 10,
    liveBounces: 0,
    hasBake: false,
    /** Prefer single global grid (streaming off). */
    streaming: false,
    preBakeOnLoad: true,
    frustumCull: true,
    maxActiveGrids: 1,
    cellSpacing: 12,
    cellLoadRadius: 2,
    viewDepthMax: 26,
    volumeX: 10,
    volumeY: 4,
    volumeZ: 10,
    probesX: 3,
    probesY: 2,
    probesZ: 3,
    followY: 2.2,
    bakeFar: 14,
    /** Probes published per animation frame during volume bake. */
    bakePerFrame: 3,
  },

  camera: { mode: 'iso', followFov: 72, isoFov: 32, isoPitch: 49, isoYaw: 45, isoDistance: 18, isoMin: 7, isoMax: 22, smoothing: 13.5, cutaway: true, cutawayOpacity: 0.71 },
  player: {
    character: 'soldier', walkVelocity: 2.5, runVelocity: 5.7, rotateSpeed: 0.09, fadeDuration: 0.1,
    syncTransitions: true, radius: 0.32, skeleton: false,
    surfaceSnap: true,
    surfaceSnapSmooth: 22,
    footOffset: 0,
    /** Iso only: facing vs travel (rad). Negative = character reads slightly screen-left; camera unchanged. */
    isoFacingOffset: -0.32,
  },
  playerIndicator: {
    enabled: false, lensWorldRadius: 0.55, radiusScale: 1.08, opacity: 1, edgeSoft: 0.032, dither: 0.38,
    aimHeight: 0.9, clearance: 0.4, bodyHalfW: 0.42, bodyHalfH: 0.78, rimDarken: 0.42,
  },

  pixelate: {
    enabled: true,
    pixelSize: 4,
    dynamicPixelSize: true,
    pixelSizeNear: 3,
    pixelSizeFarMin: 4,
    pixelSizeFarMax: 5,
    zoomNear: 9,
    zoomFar: 19,
    followNear: 2.8,
    followFar: 8.5,
    normalEdgeStrength: 0.3,
    depthEdgeStrength: 0.4,
  },
  pixelSnap: {
    enabled: false,
    pixelAlignedPanning: false,
    pixelAlignedObjects: false,
    snapWhileMoving: false,
    rotationSnap: 0,
    cameraRotationSnap: 0,
    cameraZoomSnap: 0,
  },

  godRays: { enabled: false, style: 'classic', intensity: 1.05, density: 0.82, decay: 0.955, threshold: 1.6, reach: 0.6, samples: 0, levels: 24, dither: 0.6, color: '#ffe0a0', windowRays: false, sunRays: true, windowSet: 'front-right', glassMin: 1.02 },
  shafts: { enabled: true, renderMode: 'custom', intensity: 1.48, ditherStrength: 0.95, dustSize: 0.12, dustSpeed: 0.2, dustOpacity: 0.3, axialFalloff: 1.45, normalFalloff: 1.2, isoBoost: 1.12 },
  glow: { enabled: true, intensity: 2.2, radius: 1.5, speed: 0.5 },

  physics: { enabled: false, spawnInterval: 0.35, spawnHeight: 4.2 },
  crowd: { enabled: false, innerRadius: 1.4, outerRadius: 2.6 },
  lab: { enabled: false, method: 'INSTANCED', count: 2000, spread: 1.6 },

  /** Dev: skip launcher survivor screen + spawn.html (remove later). */
  dev: { skipStartup: true },

  hud: true,
  tacticalHud: { enabled: true, autoRotate: true, compass: true, zoom: 4.2 },
  stats: false,

  health: {
    enabled: true,
    panelOpen: false,
    overall: 100,
    inventory: { bandage: 8 },
    parts: null,
  },

  damageZones: {
    enabled: false,
    showMarkers: true,
    zones: [
      {
        id: 'glass',
        label: 'Broken glass',
        x: 5.4,
        z: 0.4,
        hw: 1.15,
        hd: 0.95,
        injury: 'glass_cut',
        part: null,
        bleeding: true,
        bleedScale: 1,
        interval: 120,
        hp: 0,
        color: 0xe84a3a,
      },
      {
        id: 'spores',
        label: 'Spore vent',
        x: -5.2,
        z: -1.9,
        hw: 1.05,
        hd: 1.05,
        injury: 'bite',
        part: 'l_hand',
        bleeding: false,
        infected: true,
        interval: 90,
        hp: 0.4,
        color: 0xb84ac8,
      },
      {
        id: 'collapse',
        label: 'Loose debris',
        x: -1.2,
        z: 2.6,
        hw: 0.9,
        hd: 0.75,
        injury: 'deep',
        part: 'torso',
        bleeding: true,
        interval: 45,
        hp: 1.2,
        color: 0xd4842a,
      },
    ],
  },

  /** Adaptive internal resolution — targets CONFIG.perf.targetFps (default 150 on High). */
  perf: { targetFps: 150, adaptive: true, minRenderScale: 0.62, maxRenderScale: 1 },

  foliage: {
    grass: {
      enabled: true,
      useGlbBladeTexture: false,
      baseColor: '#1a3d24',
      tipColor: '#4d9a52',
      shadowDarkness: 0.3,
      bladeHeight: 0.54,
      bladeWidth: 0.048,
      bladeSegments: 7,
      scaleMin: 0.72,
      scaleMax: 1.22,
      heightJitter: 0.12,
      widthJitter: 0.08,
      yawJitter: 0.35,
      minSpacing: 0.1,
      alphaTest: 0.38,
      roughness: 0.9,
      wind: 0.022,
      windSpeed: 1.05,
      windFlutter: 0.35,
      windDirX: 0.8,
      windDirZ: 0.6,
    },
    trees: {
      leafA: '#3d7a48',
      leafB: '#6eb878',
      litColor: '#21ff08',
      shadowColor: '#001d33',
      highlightColor: '#8cff00',
      gradientStart: -1,
      gradientEnd: 2.7,
      highlightStart: 0.5,
      highlightEnd: 1.8,
      leafShadowDarkness: 0.2,
      barkA: '#3b281c',
      barkB: '#5c4030',
      shadowDarkness: 0.2,
      globalShadowDarkness: 0.2,
      canopyRoughness: 0.84,
      canopyMetalness: 0.02,
      globalScale: 1,
      placeScaleMin: 0.85,
      placeScaleMax: 1.15,
      windStrength: 0.05,
      windFrequency: 5,
      windSpeed: 0.4,
    },
    painter: {
      brush: 2.2,
      density: 28,
      spacingJitter: 0.45,
      scaleJitter: 0.22,
      clumpChance: 0.38,
      clumpRadius: 0.09,
      clumpExtraMin: 1,
      clumpExtraMax: 3,
      patchDensityMul: 1,
      mode: 'paint',
    },
    scatter: {
      rectHalfW: 24,
      rectHalfD: 20,
      count: 2400,
    },
  },
};

function applyPixelLook(name) {
  const look = PIXEL_LOOK_PRESETS[name] || PIXEL_LOOK_PRESETS.high;
  Object.assign(CONFIG.pixelate, look.pixelate);
  Object.assign(CONFIG.pixelSnap, look.pixelSnap);
}

function applyShaftLook(name) {
  const look = SHAFT_LOOK_PRESETS[name] || SHAFT_LOOK_PRESETS.high;
  Object.assign(CONFIG.shafts, look);
  CONFIG.shafts.renderMode = SHAFT_RENDER_PRESETS[name] || SHAFT_RENDER_PRESETS.high;
}

function applyLampPreset(name, skylightsFeature) {
  const lp = LAMP_PRESETS[name] || LAMP_PRESETS.high;
  CONFIG.lamps.ceiling = lp.ceiling;
  CONFIG.lamps.skylights = skylightsFeature && lp.skylights;
  CONFIG.lamps.skylightIntensity = lp.skylightIntensity;
}

function applyGodRaysPreset(name) {
  const preset = GOD_RAYS_PRESETS[name] || GOD_RAYS_PRESETS.high;
  Object.assign(CONFIG.godRays, preset);
}

function applyProbeLivePreset(name) {
  const live = PROBE_LIVE_PRESETS[name] || PROBE_LIVE_PRESETS.high;
  Object.assign(CONFIG.probes, live);
  if (CONFIG.probes.streaming) CONFIG.probes.livePreview = false;
}

/** Shallow copy for throttled live rebakes (fast cubemap / bounces). */
export function probeBakeConfig(cfg, fullQuality = true) {
  if (fullQuality) return cfg;
  return {
    ...cfg,
    probes: {
      ...cfg.probes,
      cubemap: cfg.probes.liveCubemap ?? 12,
      bounces: cfg.probes.liveBounces ?? 0,
    },
  };
}

function applyQualityFeatures(name) {
  const f = QUALITY_FEATURES[name] || QUALITY_FEATURES.potato;
  applyPixelLook(name);
  applyShaftLook(name);
  applyLampPreset(name, !!f.skylights);
  applyGodRaysPreset(name);
  applyProbeLivePreset(name);
  CONFIG.shafts.enabled = !!f.shafts;
  CONFIG.glow.enabled = !!f.glow;
  CONFIG.probes.gi = !!f.probesGi;
  CONFIG.playerIndicator.enabled = !!f.wallLens;
  CONFIG.renderer.shadows = !!f.shadows;
  CONFIG.godRays.enabled = !!f.godRays;
  CONFIG.stats = f.stats;
  CONFIG.env.enabled = !!f.env;
  if (!f.demo) {
    CONFIG.physics.enabled = false;
    CONFIG.crowd.enabled = false;
    CONFIG.lab.enabled = false;
  }
  if (name === 'high') {
    CONFIG.perf.targetFps = 150;
    CONFIG.perf.adaptive = true;
  } else if (name === 'ultra') {
    CONFIG.perf.targetFps = 60;
    CONFIG.perf.adaptive = false;
  } else {
    CONFIG.perf.targetFps = 60;
    CONFIG.perf.adaptive = name !== 'potato';
  }
  return f;
}

export function autoQuality() {
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|Mobi/i.test(ua)) return 'potato';
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 8;
  if (cores <= 4 || mem <= 4) return 'low';
  if (cores <= 8 || mem <= 8) return 'medium';
  return 'high';
}

// Picks the quality preset and makes sure CONFIG.build / probe / ray / lab values exist.
// Values the user edited stay put; a different preset overwrites them.
export function resolveBuild() {
  const name = QUALITY_PRESETS[CONFIG.quality] ? CONFIG.quality : autoQuality();
  const p = QUALITY_PRESETS[name];
  const build = {
    pixelRatio: p.pixelRatio, aa: p.aa, shadowMap: p.shadowMap,
    plants: p.plants, dust: p.dust, crowd: p.crowd, boxes: p.boxes, spheres: p.spheres, glow: p.glow,
    shaftSegments: p.shaftSegments ?? 16,
  };
  const rebudget = CONFIG.buildPreset !== name || CONFIG.buildVersion !== BUILD_VERSION;
  applyQualityFeatures(name);
  if (rebudget) {
    CONFIG.build = build;
    CONFIG.lamps.shadows = p.pointShadows;
    CONFIG.probes.resolution = p.probeRes;
    CONFIG.probes.bounces = p.probeBounces;
    CONFIG.probes.cubemap = p.cubemap;
    if (CONFIG.godRays.style !== 'good') CONFIG.godRays.samples = p.rayPass;
    CONFIG.lab.count = p.labCount;
    CONFIG.buildPreset = name;
    CONFIG.buildVersion = BUILD_VERSION;
  } else {
    for (const key of Object.keys(build)) {
      if (CONFIG.build[key] === undefined) CONFIG.build[key] = build[key];
    }
  }
  saveConfig();
  const features = {
    wallLens: CONFIG.playerIndicator.enabled,
    shafts: CONFIG.shafts.enabled,
    glow: CONFIG.glow.enabled,
    probesGi: CONFIG.probes.gi,
    shadows: CONFIG.renderer.shadows,
    godRays: CONFIG.godRays.enabled,
    stats: CONFIG.stats,
  };
  return { name, B: CONFIG.build, features };
}

function merge(target, source) {
  for (const key of Object.keys(source)) {
    const value = source[key];
    if (value && typeof value === 'object' && !Array.isArray(value) && target[key] && typeof target[key] === 'object') {
      merge(target[key], value);
    } else {
      target[key] = value;
    }
  }
}

export function loadSavedConfig() {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    const saved = raw ? JSON.parse(raw) : null;
    if (saved) merge(CONFIG, saved);
    if ((CONFIG.buildVersion ?? 0) < BUILD_VERSION) {
      CONFIG.probes.streaming = false;
      CONFIG.probes.preBakeOnLoad = true;
      CONFIG.foliage.grass.useGlbBladeTexture = false;
      CONFIG.pixelSnap.enabled = false;
      CONFIG.pixelSnap.pixelAlignedPanning = false;
      CONFIG.pixelSnap.pixelAlignedObjects = false;
      CONFIG.pixelSnap.snapWhileMoving = false;
      CONFIG.buildVersion = BUILD_VERSION;
    }
  } catch (err) {
    console.warn('[PZO] Ignoring unreadable saved config.', err);
  }
}

export function saveConfig() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(CONFIG));
  } catch (err) {
    /* storage can be disabled; the session still works */
  }
}

export function resetConfig() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (err) {
    /* ignore */
  }
}