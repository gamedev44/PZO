import * as THREE from 'three/webgpu';
import { LightProbeGrid } from 'three/addons/lighting/LightProbeGrid.js';
import { LightProbeGridHelper } from 'three/addons/helpers/LightProbeGridHelper.js';

/**
 * Incremental LightProbeGrid bake (Sponza-style slices per frame).
 * Avoids blocking the main thread / GPU indefinitely at load.
 */
export function createProbeVolumeBaker({
  L, renderer, scene, cfg, layout, hideMeshes = [], onProgress, onComplete, onError,
}) {
  const P = L.probes;
  let grid = null;
  let helperHidden = false;
  let hidden = [];
  let bakePass = 0;
  let bakeIndex = 0;
  let totalProbes = 1;
  let maxPass = 0;
  let active = false;
  let finished = false;
  let passOnlyMode = false;
  const probesPerFrame = Math.max(1, cfg.probes?.bakePerFrame ?? 3);

  function hideBakeExtras() {
    if (P.helperL) {
      helperHidden = P.helperL.visible;
      P.helperL.visible = false;
    }
    if (P.helperR) P.helperR.visible = false;
  }

  function restoreBakeExtras() {
    if (P.helperL) P.helperL.visible = helperHidden && cfg.probes.helper && cfg.probes.gi;
    for (const o of hidden) o.visible = true;
    hidden.length = 0;
  }

  function disposeOld() {
    for (const key of ['left', 'right']) {
      const v = P[key];
      if (!v) continue;
      scene.remove(v);
      v.dispose?.();
      P[key] = null;
    }
    P.right = null;
    if (P.helperR) {
      scene.remove(P.helperR);
      P.helperR.dispose?.();
      P.helperR = null;
    }
  }

  function start() {
    if (active || finished) return;
    if (P.streamer) {
      finished = true;
      onComplete?.();
      return;
    }
    active = true;
    finished = false;
    passOnlyMode = false;
    bakePass = 0;
    bakeIndex = 0;
    maxPass = Math.max(0, cfg.probes?.bounces ?? 1);

    hidden = hideMeshes.filter((o) => o?.visible);
    for (const o of hidden) o.visible = false;
    hideBakeExtras();
    disposeOld();

    const devRes = cfg.probes?.resolution;
    const [lx, ly, lz] = layout.resolution;
    const rx = devRes ?? lx;
    const ry = devRes != null ? Math.max(2, Math.round((ly / lx) * rx)) : ly;
    const rz = devRes ?? lz;
    totalProbes = Math.max(1, rx * ry * rz);
    grid = new LightProbeGrid(layout.size.x, layout.size.y, layout.size.z, rx, ry, rz);
    grid.position.copy(layout.position);
    grid.intensity = cfg.probes.intensity;
    grid.priority = 10;
    grid.visible = cfg.probes.gi;
    grid.layers.enable(1);
    scene.add(grid);
    onProgress?.(0);
  }

  function finishSuccess() {
    P.left = grid;
    P.right = null;
    if (!P.helperL) {
      P.helperL = new LightProbeGridHelper(P.left);
      scene.add(P.helperL);
    } else {
      P.helperL.probes = P.left;
      P.helperL.update();
    }
    P.helperL.visible = cfg.probes.helper && cfg.probes.gi;
    restoreBakeExtras();
    active = false;
    finished = true;
    onComplete?.();
  }

  function cancel() {
    if (grid && !P.left) {
      scene.remove(grid);
      grid.dispose?.();
      grid = null;
    }
    restoreBakeExtras();
    active = false;
  }

  function tick() {
    if (!active || finished || !grid) return false;
    try {
      hideBakeExtras();
      const cubemap = cfg.probes.cubemap ?? 16;
      const far = layout.bakeFar ?? cfg.probes.bakeFar ?? 24;
      const baseOpts = { cubemapSize: cubemap, near: 0.1, far, pass: bakePass };

      if (passOnlyMode) {
        grid.bake(renderer, scene, baseOpts);
        bakePass += 1;
        onProgress?.(Math.min(1, bakePass / (maxPass + 1)));
        if (bakePass > maxPass) {
          finishSuccess();
          return true;
        }
      } else {
        const count = Math.min(probesPerFrame, totalProbes - bakeIndex);
        try {
          grid.bake(renderer, scene, { ...baseOpts, start: bakeIndex, count });
        } catch (sliceErr) {
          console.warn('[PZO] Incremental probe slice unsupported; using pass-by-pass bake', sliceErr);
          passOnlyMode = true;
          bakeIndex = 0;
          grid.bake(renderer, scene, baseOpts);
          bakePass = 1;
          onProgress?.(1 / (maxPass + 1));
          if (!grid.parent) scene.add(grid);
          return false;
        }

        if (bakePass === 0 && bakeIndex === 0 && !grid.parent) {
          scene.add(grid);
        }

        bakeIndex += count;
        if (bakeIndex >= totalProbes) {
          bakeIndex = 0;
          bakePass += 1;
        }

        const steps = (maxPass + 1) * totalProbes;
        const doneSteps = bakePass * totalProbes + bakeIndex;
        onProgress?.(Math.min(1, doneSteps / steps));

        if (bakePass > maxPass) {
          finishSuccess();
          return true;
        }
      }
    } catch (err) {
      console.error('[PZO] Probe volume bake failed:', err);
      cancel();
      onError?.(err);
      finished = true;
      return true;
    }
    return false;
  }

  return { start, tick, cancel, get active() { return active; } };
}