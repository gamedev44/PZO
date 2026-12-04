import * as THREE from 'three/webgpu';
import { LightProbeGrid } from 'three/addons/lighting/LightProbeGrid.js';
import { LightProbeGridHelper } from 'three/addons/helpers/LightProbeGridHelper.js';

const _frustum = new THREE.Frustum();
const _proj = new THREE.Matrix4();
const _box = new THREE.Box3();

function cellKey(cx, cz) {
  return `${cx},${cz}`;
}

/**
 * Static world probe tiles: bake each cell once, enable only frustum-visible tiles (no follow / no move rebake).
 */
export function createProbeStreamer({
  L, scene, renderer, getCfg, getPlayerPos, getCamera, getLevelId, bakeHide, enableLensLayers,
}) {
  const helpers = new THREE.Group();
  helpers.name = 'ProbeHelpers';
  scene.add(helpers);

  /** @type {Map<string, { cx, cz, grid, helper, box, baked, baking, inScene }>} */
  const cells = new Map();
  let baking = false;
  const bakeQueue = [];

  function profile(cfg) {
    const p = cfg.probes;
    const isNb = getLevelId() === 'neighborhood';
    return {
      spacing: p.cellSpacing ?? 12,
      w: p.volumeX ?? (isNb ? 10 : 9),
      h: p.volumeY ?? 4,
      d: p.volumeZ ?? (isNb ? 10 : 9),
      res: [
        p.probesX ?? 3,
        p.probesY ?? 2,
        p.probesZ ?? 3,
      ],
      y: p.followY ?? 2.2,
      bakeFar: p.bakeFar ?? 14,
      maxActive: Math.max(1, p.maxActiveGrids ?? 1),
      loadRadius: p.cellLoadRadius ?? 2,
      viewDist: p.viewDepthMax ?? 26,
      frustumCull: p.frustumCull !== false,
    };
  }

  function cellCenter(cx, cz, p) {
    return new THREE.Vector3(
      (cx + 0.5) * p.spacing,
      p.y,
      (cz + 0.5) * p.spacing,
    );
  }

  function refreshBox(ch, p) {
    ch.box.setFromCenterAndSize(ch.grid.position, new THREE.Vector3(p.w, p.h, p.d));
  }

  function setPrimary(activeList) {
    const first = activeList[0] ? cells.get(activeList[0]) : null;
    L.probes.left = first?.grid ?? null;
    L.probes.helperL = first?.helper ?? null;
    L.probes.right = null;
    L.probes.helperR = null;
  }

  function ensureCell(cx, cz) {
    const key = cellKey(cx, cz);
    if (cells.has(key)) return cells.get(key);
    const cfg = getCfg();
    const p = profile(cfg);
    const grid = new LightProbeGrid(p.w, p.h, p.d, p.res[0], p.res[1], p.res[2]);
    grid.position.copy(cellCenter(cx, cz, p));
    grid.priority = 50;
    grid.visible = false;
    grid.intensity = cfg.probes.intensity;

    const helper = new LightProbeGridHelper(grid);
    helper.visible = false;
    helpers.add(helper);

    const ch = {
      cx, cz, grid, helper, baked: false, baking: false, inScene: false,
      box: new THREE.Box3(),
    };
    refreshBox(ch, p);
    cells.set(key, ch);
    queueBake(ch, false);
    return ch;
  }

  async function bakeOne(ch, fullQuality) {
    const cfg = getCfg();
    if (!cfg.probes.gi || ch.baked || ch.baking) return;
    ch.baking = true;

    const hidden = bakeHide().filter((o) => o && o.visible);
    hidden.forEach((o) => { o.visible = false; });

    const p = profile(cfg);
    const passes = fullQuality ? (cfg.probes.bounces ?? 1) : 0;
    const cubemap = fullQuality ? (cfg.probes.cubemap ?? 16) : Math.min(cfg.probes.liveCubemap ?? 8, 10);

    try {
      for (let pass = 0; pass <= passes; pass++) {
        await ch.grid.bake(renderer, scene, {
          cubemapSize: cubemap,
          near: 0.1,
          far: p.bakeFar,
          pass,
        });
      }
      ch.baked = true;
      scene.remove(ch.grid);
      ch.inScene = false;
      enableLensLayers?.();
    } catch (err) {
      console.error('Probe cell bake failed', err);
    } finally {
      ch.baking = false;
      hidden.forEach((o) => { o.visible = true; });
      drainQueue();
    }
  }

  function drainQueue() {
    if (baking || !bakeQueue.length) return;
    baking = true;
    const job = bakeQueue.shift();
    bakeOne(job.ch, job.full).finally(() => {
      baking = false;
      drainQueue();
    });
  }

  function queueBake(ch, full) {
    if (ch.baked || ch.baking) return;
    if (bakeQueue.some((j) => j.ch === ch)) return;
    bakeQueue.push({ ch, full });
    drainQueue();
  }

  function updateFrustum(camera) {
    if (!camera) return;
    camera.updateMatrixWorld(true);
    _proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_proj);
  }

  function applyVisibility(cfg, activeKeys) {
    const showHelpers = cfg.probes.helper && cfg.probes.gi;
    for (const [key, ch] of cells) {
      const on = cfg.probes.gi && activeKeys.has(key);
      ch.grid.intensity = cfg.probes.intensity;
      ch.grid.visible = true;
      if (on && !ch.inScene) {
        scene.add(ch.grid);
        ch.inScene = true;
      } else if (!on && ch.inScene) {
        scene.remove(ch.grid);
        ch.inScene = false;
      }
      ch.helper.visible = showHelpers && on;
    }
    setPrimary([...activeKeys]);
  }

  return {
    dispose() {
      for (const ch of cells.values()) {
        scene.remove(ch.grid);
        helpers.remove(ch.helper);
        ch.grid.dispose?.();
      }
      cells.clear();
      scene.remove(helpers);
      setPrimary([]);
    },
    applyConfig(cfg) {
      const active = new Set();
      for (const [key, ch] of cells) {
        if (ch.grid.visible) active.add(key);
      }
      applyVisibility(cfg, active);
    },
    rebakeAll(fullQuality = true) {
      for (const ch of cells.values()) {
        ch.baked = false;
        ch.baking = false;
        scene.remove(ch.grid);
        ch.inScene = false;
        queueBake(ch, fullQuality);
      }
    },
    update(_dt) {
      const cfg = getCfg();
      if (!cfg.probes.gi || !cfg.probes.streaming) return;

      const pos = getPlayerPos();
      const p = profile(cfg);
      const pcx = Math.floor(pos.x / p.spacing);
      const pcz = Math.floor(pos.z / p.spacing);

      for (let dx = -p.loadRadius; dx <= p.loadRadius; dx++) {
        for (let dz = -p.loadRadius; dz <= p.loadRadius; dz++) {
          ensureCell(pcx + dx, pcz + dz);
        }
      }

      updateFrustum(getCamera?.());

      const candidates = [];
      for (const [key, ch] of cells) {
        if (!ch.baked) continue;
        refreshBox(ch, p);
        _box.copy(ch.box);
        const center = _box.getCenter(new THREE.Vector3());
        const dist = center.distanceTo(pos);
        if (dist > p.viewDist) continue;
        if (p.frustumCull && getCamera() && !_frustum.intersectsBox(_box)) continue;
        candidates.push({ key, dist });
      }

      candidates.sort((a, b) => a.dist - b.dist);
      const activeKeys = new Set(candidates.slice(0, p.maxActive).map((c) => c.key));
      applyVisibility(cfg, activeKeys);
    },
    isBusy: () => baking || bakeQueue.length > 0,
  };
}