import * as THREE from 'three/webgpu';
import { initDraggablePanel } from './panelDrag.js';

const STORAGE = 'pzo.foliagePaint.v1';

function mountPanel() {
  if (document.getElementById('pzo-foliage-painter')) return document.getElementById('pzo-foliage-painter');
  const el = document.createElement('div');
  el.id = 'pzo-foliage-painter';
  el.className = 'hidden';
  el.innerHTML = `
    <header><span>Foliage painter</span><span class="fp-header-btns"><button type="button" class="pzo-pin-btn" id="fp-pin" title="Pin at this position" aria-pressed="false">📌</button><button type="button" id="fp-close" title="Close">×</button></span></header>
    <div class="fp-section fp-toolbar" id="fp-modes">
      <button type="button" data-mode="paint" class="active">Paint grass</button>
      <button type="button" data-mode="erase">Erase</button>
    </div>
    <div class="fp-section">
      <label class="fp-label">Grass (base → tip)</label>
      <div class="fp-row"><span>Base</span><input type="color" id="fp-grass-base"></div>
      <div class="fp-row"><span>Tip</span><input type="color" id="fp-grass-tip"></div>
    </div>
    <div class="fp-section">
      <label class="fp-label">Leaves (shade A → B)</label>
      <div class="fp-row"><span>Leaf A</span><input type="color" id="fp-leaf-a"></div>
      <div class="fp-row"><span>Leaf B</span><input type="color" id="fp-leaf-b"></div>
    </div>
    <div class="fp-section">
      <label class="fp-label">Bark (dark → light)</label>
      <div class="fp-row"><span>Bark A</span><input type="color" id="fp-bark-a"></div>
      <div class="fp-row"><span>Bark B</span><input type="color" id="fp-bark-b"></div>
    </div>
    <div class="fp-section">
      <label class="fp-label">Brush</label>
      <div class="fp-row"><span>Radius</span><input type="range" id="fp-brush" min="0.35" max="8" step="0.05"><span id="fp-brush-val"></span></div>
      <div class="fp-row"><span>Density / dab</span><input type="range" id="fp-density" min="4" max="80" step="1"><span id="fp-density-val"></span></div>
    </div>
    <div class="fp-section fp-actions">
      <button type="button" class="primary" id="fp-save">Save strokes (browser)</button>
      <button type="button" id="fp-load">Load saved</button>
      <button type="button" id="fp-clear">Clear all grass</button>
      <button type="button" id="fp-export">Export JSON</button>
      <button type="button" id="fp-import">Import JSON</button>
      <p class="fp-hint">P toggle · Hold LMB on ground · Colors sync to dev panel · Leaf/bark update fluffy trees</p>
    </div>`;
  document.body.appendChild(el);
  initDraggablePanel(el, {
    storageId: 'foliage-painter',
    handle: 'header',
    pinEl: el.querySelector('#fp-pin'),
  });
  return el;
}

export function createFoliagePainter({
  renderer,
  camera,
  scene,
  grass,
  getGroundMeshes,
  getLevelId,
  config,
  onPaletteChange,
  saveConfig,
}) {
  const panel = mountPanel();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();

  let enabled = false;
  let painting = false;
  let mode = config.foliage?.painter?.mode === 'erase' ? 'erase' : 'paint';

  const fcfg = config.foliage ?? {};
  const grassCfg = fcfg.grass ?? {};
  const treeCfg = fcfg.trees ?? {};

  const els = {
    grassBase: panel.querySelector('#fp-grass-base'),
    grassTip: panel.querySelector('#fp-grass-tip'),
    leafA: panel.querySelector('#fp-leaf-a'),
    leafB: panel.querySelector('#fp-leaf-b'),
    barkA: panel.querySelector('#fp-bark-a'),
    barkB: panel.querySelector('#fp-bark-b'),
    brush: panel.querySelector('#fp-brush'),
    brushVal: panel.querySelector('#fp-brush-val'),
    density: panel.querySelector('#fp-density'),
    densityVal: panel.querySelector('#fp-density-val'),
  };

  function syncPickersFromConfig() {
    els.grassBase.value = grassCfg.baseColor ?? '#1f4428';
    els.grassTip.value = grassCfg.tipColor ?? '#5a9f48';
    els.leafA.value = treeCfg.leafA ?? '#3d7a48';
    els.leafB.value = treeCfg.leafB ?? '#6eb878';
    els.barkA.value = treeCfg.barkA ?? '#3b281c';
    els.barkB.value = treeCfg.barkB ?? '#5c4030';
    els.brush.value = String(config.foliage?.painter?.brush ?? 2.2);
    els.density.value = String(config.foliage?.painter?.density ?? 28);
    updateBrushLabels();
  }

  function updateBrushLabels() {
    els.brushVal.textContent = `${Number(els.brush.value).toFixed(1)}m`;
    els.densityVal.textContent = String(els.density.value);
  }

  function applyPalette() {
    grassCfg.baseColor = els.grassBase.value;
    grassCfg.tipColor = els.grassTip.value;
    treeCfg.leafA = els.leafA.value;
    treeCfg.leafB = els.leafB.value;
    treeCfg.barkA = els.barkA.value;
    treeCfg.barkB = els.barkB.value;
    config.foliage = config.foliage ?? {};
    config.foliage.grass = grassCfg;
    config.foliage.trees = treeCfg;
    grass?.setColors(grassCfg.baseColor, grassCfg.tipColor);
    onPaletteChange?.(treeCfg);
    saveConfig?.();
  }

  syncPickersFromConfig();

  ['grassBase', 'grassTip', 'leafA', 'leafB', 'barkA', 'barkB'].forEach((key) => {
    els[key].addEventListener('input', applyPalette);
  });
  els.brush.addEventListener('input', () => {
    updateBrushLabels();
    config.foliage.painter = config.foliage.painter ?? {};
    config.foliage.painter.brush = Number(els.brush.value);
    saveConfig?.();
  });
  els.density.addEventListener('input', () => {
    updateBrushLabels();
    config.foliage.painter = config.foliage.painter ?? {};
    config.foliage.painter.density = Number(els.density.value);
    saveConfig?.();
  });

  panel.querySelectorAll('#fp-modes [data-mode]').forEach((btn) => {
    btn.onclick = () => {
      mode = btn.dataset.mode;
      panel.querySelectorAll('#fp-modes [data-mode]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      config.foliage.painter = config.foliage.painter ?? {};
      config.foliage.painter.mode = mode;
      saveConfig?.();
    };
  });

  function storageKey() {
    return `${STORAGE}.${getLevelId?.() ?? 'greenhouse'}`;
  }

  function setEnabled(on) {
    enabled = on;
    panel.classList.toggle('hidden', !on);
    if (!on) painting = false;
  }

  function groundHit(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const grounds = getGroundMeshes?.().filter(Boolean) ?? [];
    if (grounds.length) {
      const hits = raycaster.intersectObjects(grounds, false);
      if (hits.length) return hits[0].point;
    }
    if (raycaster.ray.intersectPlane(plane, hit)) return hit.clone();
    return null;
  }

  function strokeAt(clientX, clientY) {
    if (!grass) return;
    const p = groundHit(clientX, clientY);
    if (!p) return;
    const radius = Number(els.brush.value);
    const density = Number(els.density.value);
    const pcfg = config.foliage?.painter ?? {};
    if (mode === 'erase') grass.eraseDisk(p.x, p.z, radius);
    else grass.paintDisk(p.x, p.z, radius, density, pcfg);
  }

  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (!enabled || e.button !== 0) return;
    painting = true;
    strokeAt(e.clientX, e.clientY);
    e.preventDefault();
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!enabled || !painting || e.buttons !== 1) return;
    strokeAt(e.clientX, e.clientY);
  });
  addEventListener('pointerup', () => { painting = false; });
  addEventListener('pointercancel', () => { painting = false; });

  panel.querySelector('#fp-close').onclick = () => setEnabled(false);
  panel.querySelector('#fp-save').onclick = () => {
    localStorage.setItem(storageKey(), JSON.stringify({ grass: grass?.serialize?.() ?? [] }));
  };
  panel.querySelector('#fp-load').onclick = () => {
    const raw = localStorage.getItem(storageKey());
    if (!raw) return;
    try {
      const data = JSON.parse(raw);
      grass?.applyData?.(data.grass);
    } catch (err) {
      console.warn(err);
    }
  };
  panel.querySelector('#fp-clear').onclick = () => {
    grass?.applyData?.([]);
  };
  panel.querySelector('#fp-export').onclick = () => {
    const blob = new Blob([JSON.stringify({ grass: grass?.serialize?.() ?? [] }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `pzo-foliage-${getLevelId?.() ?? 'level'}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  panel.querySelector('#fp-import').onclick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(reader.result);
          grass?.applyData?.(data.grass);
        } catch (err) {
          console.error(err);
        }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  function loadFromStorage() {
    const raw = localStorage.getItem(storageKey());
    if (!raw) return;
    try {
      grass?.applyData?.(JSON.parse(raw).grass);
    } catch (err) {
      console.warn(err);
    }
  }

  return {
    panel,
    setEnabled,
    toggle() { setEnabled(!enabled); },
    isEnabled: () => enabled,
    blocksGameplay: () => enabled && painting,
    loadFromStorage,
    syncPickersFromConfig,
    handleKey(e, typing) {
      if (typing) return false;
      if (e.code === 'KeyP' && !e.ctrlKey && !e.metaKey) {
        setEnabled(!enabled);
        return true;
      }
      return false;
    },
  };
}