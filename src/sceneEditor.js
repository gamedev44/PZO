import * as THREE from 'three/webgpu';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { createEditorViewport } from './editorViewport.js';
import { initDraggablePanel } from './panelDrag.js';
import {
  createEditorShapeMesh, spawnPointInView, EDITOR_SHAPE_TYPES,
} from './sceneEditorShapes.js';
import {
  SPAWN_EDITOR_ID, createSpawnMarker, setSpawnMarkerActiveVisual,
  writeSpawnToConfig, ensureWorldSpawnEditor, applySpawnToPlayer, resolveGameplaySpawn,
} from './sceneEditorSpawn.js';
import { snapSpawnMarkerToGround } from './playerGround.js';
import { createEditorHistory } from './sceneEditorHistory.js';
import { STREET_LAMP_TWEAK_GROUP } from './levels/buildNeighborhood.js';
import {
  DEFAULT_LAMP_PREFAB_MASTER_ID,
  rebuildLampDecorClones,
  syncLampDecorTransforms,
  isDecorOnLamp,
} from './sceneEditorLampPrefab.js';

const STORAGE = 'pzo.sceneLayout.v1';
const EDITOR_CAM_STORAGE = 'pzo.editorCamera.v1';

function mountPanel() {
  if (document.getElementById('pzo-scene-editor')) return document.getElementById('pzo-scene-editor');
  const el = document.createElement('div');
  el.id = 'pzo-scene-editor';
  el.className = 'hidden';
  el.innerHTML = `
    <header><span>Scene editor</span><span class="se-header-btns"><button type="button" class="pzo-pin-btn" id="se-pin" title="Pin at this position" aria-pressed="false">📌</button><button type="button" id="se-close" title="Close">×</button></span></header>
    <div class="se-section">
      <label class="se-label">Spawn point</label>
      <div class="se-spawn-row">
        <button type="button" id="se-spawn-place">Place at view</button>
        <button type="button" id="se-spawn-select">Select</button>
      </div>
      <label class="se-check"><input type="checkbox" id="se-spawn-active" /> Override default spawn (active)</label>
      <button type="button" class="se-secondary" id="se-spawn-player">Move player to spawn now</button>
      <p class="se-spawn-status" id="se-spawn-status">No spawn marker</p>
    </div>
    <div class="se-section">
      <label class="se-label">Add at view center</label>
      <div class="se-add-row">
        <select id="se-shape-type"></select>
        <button type="button" id="se-add-shape">Add</button>
      </div>
    </div>
    <div class="se-section">
      <label class="se-label">Object</label>
      <select id="se-picker"></select>
      <label class="se-label" for="se-name">Name</label>
      <input type="text" id="se-name" class="se-name-input" placeholder="Rename selected…" maxlength="64" />
      <button type="button" class="se-danger" id="se-delete">Delete selected (Del)</button>
      <p class="se-tweak-status" id="se-tweak-status">Ctrl+click: tweak / link instances</p>
      <p class="se-undo-status" id="se-undo-status">History · Ctrl+Z undo · Ctrl+Y redo</p>
    </div>
    <div class="se-section hidden" id="se-lamp-props">
      <label class="se-label">Street lamp light</label>
      <div class="se-row"><span class="ax">I</span><input type="range" id="se-lamp-intensity" min="0" max="40" step="0.5"><input type="number" id="se-lamp-intensity-n" step="0.5"></div>
      <div class="se-row"><span class="ax">R</span><input type="range" id="se-lamp-distance" min="4" max="40" step="0.5"><input type="number" id="se-lamp-distance-n" step="0.5"></div>
      <label class="se-label">Move target</label>
      <p class="se-lamp-move-row">
        <label class="se-check"><input type="radio" name="se-lamp-move" value="pole" checked /> Whole pole (W gizmo)</label>
        <label class="se-check"><input type="radio" name="se-lamp-move" value="head" /> Light head / arm</label>
      </p>
      <button type="button" class="se-secondary" id="se-lamp-sync-poles">Copy this pole&apos;s add-ons to all other poles</button>
      <p class="se-hint" style="margin:6px 0 0">Add shapes while this pole is selected · use Copy to match every street lamp</p>
    </div>
    <div class="se-section se-toolbar" id="se-modes">
      <button type="button" data-mode="translate" class="active">Move</button>
      <button type="button" data-mode="rotate">Rotate</button>
      <button type="button" data-mode="scale">Scale</button>
      <button type="button" id="se-space">Space: World</button>
    </div>
    <div class="se-section" id="se-pos"></div>
    <div class="se-section" id="se-rot"></div>
    <div class="se-section" id="se-scl"></div>
    <div class="se-section se-actions">
      <button type="button" class="primary" id="se-save">Save layout (browser)</button>
      <button type="button" id="se-load">Load saved</button>
      <button type="button" id="se-export">Export JSON file</button>
      <button type="button" id="se-import">Import JSON file</button>
      <p class="se-hint">Gizmo: W move · E rotate · R scale · Q space · Shift snap · +/- size</p>
      <p class="se-hint se-hint-fly hidden" id="se-fly-hint">Freecam on · WASD fly · RMB look · Q/E vertical · Shift+F1 off</p>
    </div>`;
  document.body.appendChild(el);
  initDraggablePanel(el, {
    storageId: 'scene-editor',
    handle: 'header',
    pinEl: el.querySelector('#se-pin'),
  });
  return el;
}

function axisBlock(container, prefix, axes, min, max, step) {
  container.innerHTML = '';
  axes.forEach((ax) => {
    const row = document.createElement('div');
    row.className = 'se-row';
    row.innerHTML = `<span class="ax">${ax.toUpperCase()}</span><input type="range" id="se-${prefix}-${ax}" min="${min}" max="${max}" step="${step}"><input type="number" id="se-${prefix}-n-${ax}" step="${step}">`;
    container.appendChild(row);
  });
}

export function createSceneEditor({
  scene, camera, renderer, orbit, rig, getLevelId, config, saveConfig, getPlayer, getWalkSurfaces,
}) {
  const panel = mountPanel();
  const picker = panel.querySelector('#se-picker');
  const posBox = panel.querySelector('#se-pos');
  const rotBox = panel.querySelector('#se-rot');
  const sclBox = panel.querySelector('#se-scl');
  axisBlock(posBox, 'pos', ['x', 'y', 'z'], -80, 80, 0.05);
  posBox.insertAdjacentHTML('afterbegin', '<label class="se-label">Position</label>');
  axisBlock(rotBox, 'rot', ['x', 'y', 'z'], -Math.PI, Math.PI, 0.01);
  rotBox.insertAdjacentHTML('afterbegin', '<label class="se-label">Rotation (rad)</label>');
  axisBlock(sclBox, 'scl', ['x', 'y', 'z'], 0.05, 4, 0.01);
  sclBox.insertAdjacentHTML('afterbegin', '<label class="se-label">Scale</label>');

  const entries = new Map();
  let enabled = false;
  let selectedId = null;
  let syncing = false;
  let shapeSerial = 0;

  const shapesRoot = new THREE.Group();
  shapesRoot.name = 'EditorShapes';
  scene.add(shapesRoot);

  const shapeTypeSelect = panel.querySelector('#se-shape-type');
  EDITOR_SHAPE_TYPES.forEach((t) => {
    const o = document.createElement('option');
    o.value = t;
    o.textContent = t.charAt(0).toUpperCase() + t.slice(1);
    shapeTypeSelect.appendChild(o);
  });

  const nameInput = panel.querySelector('#se-name');
  const spawnActiveChk = panel.querySelector('#se-spawn-active');
  const spawnStatus = panel.querySelector('#se-spawn-status');

  let spawnMarker = null;
  let spawnActive = false;
  let tweakMode = false;
  let activeTweakGroupId = null;
  let lampMoveTarget = 'pole';
  let persistScene = () => {};
  const tweakStatus = panel.querySelector('#se-tweak-status');
  const undoStatus = panel.querySelector('#se-undo-status');
  const history = createEditorHistory({ max: 12 });
  let transformDragging = false;

  const viewport = createEditorViewport({ camera, renderer, orbit, rig });
  const flyHint = panel.querySelector('#se-fly-hint');

  const tc = new TransformControls(camera, renderer.domElement);
  const tcRoot = typeof tc.getHelper === 'function' ? tc.getHelper() : tc;
  tcRoot.visible = false;
  tcRoot.userData.editorGizmo = true;
  scene.add(tcRoot);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  tc.addEventListener('dragging-changed', (e) => {
    orbit.enabled = false;
    if (!enabled) return;
    if (e.value) {
      transformDragging = true;
    } else if (transformDragging) {
      transformDragging = false;
      const ent = selectedId ? entries.get(selectedId) : null;
      const mode = tc.getMode();
      const tag = mode === 'translate' ? 'Move' : mode === 'rotate' ? 'Rotate' : 'Scale';
      const label = `${tag}: ${ent?.label ?? 'selection'}`;
      requestAnimationFrame(() => {
        if (!enabled || syncing) return;
        historyCommit(label);
      });
    }
  });
  tc.size = 1;

  function setTcMode(mode) {
    tc.setMode(mode);
    panel.querySelectorAll('#se-modes [data-mode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
  }

  addEventListener('keyup', (e) => {
    if (!enabled || viewport.isEditorMove()) return;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      tc.setTranslationSnap(null);
      tc.setRotationSnap(null);
      tc.setScaleSnap(null);
    }
  });
  tc.addEventListener('objectChange', () => {
    if (selectedId === SPAWN_EDITOR_ID && spawnMarker) {
      spawnMarker.scale.set(1, 1, 1);
      snapSpawnMarker();
      persistSpawn();
    }
    if (syncing) return;
    const entry = selectedId ? entries.get(selectedId) : null;
    if (entry) syncTweakMembersFromMaster(entry.object);
    const masterId = getLampPrefabMasterId();
    const masterEntry = entries.get(masterId);
    if (masterEntry && entry) {
      if (entry.id === masterId || isDecorOnLamp(entry.object, masterEntry.object)) {
        syncLampDecorTransforms(entries, masterId);
      }
    }
    if (entry?.kind === 'roadLight' || entry?.kind === 'hazard') persistScene();
    syncSlidersFromObject();
  });

  function getLampPrefabMasterId() {
    if (!config.world) config.world = {};
    return config.world.lampPrefabMasterId ?? DEFAULT_LAMP_PREFAB_MASTER_ID;
  }

  function editorCamKey() {
    return `${EDITOR_CAM_STORAGE}.${getLevelId()}`;
  }

  function saveEditorCamera() {
    try {
      localStorage.setItem(editorCamKey(), JSON.stringify(viewport.captureState()));
    } catch {
      /* ignore */
    }
  }

  function loadEditorCamera() {
    try {
      const raw = localStorage.getItem(editorCamKey());
      if (raw) viewport.applyState(JSON.parse(raw));
    } catch {
      /* ignore */
    }
  }

  function setEnabled(on) {
    const was = enabled;
    enabled = on;
    panel.classList.toggle('hidden', !on);
    if (on && !was) {
      viewport.setEditorActive(true);
      loadEditorCamera();
      flyHint?.classList.toggle('hidden', !viewport.isEditorMove());
      viewport.refreshHud();
      updateSpawnVisibility();
      tcRoot.visible = !!selectedId;
      history.seed(captureHistoryState(), 'Editor opened');
      refreshUndoStatus();
      return;
    }
    if (!on && was) {
      saveEditorCamera();
      tc.detach();
      tcRoot.visible = false;
      viewport.setEditorActive(false);
      flyHint?.classList.add('hidden');
      const player = getPlayer?.();
      if (player?.position && rig?.snapTo) rig.snapTo(player.position);
      else if (player?.position && orbit?.target) {
        orbit.target.set(player.position.x, player.position.y + 1, player.position.z);
        orbit.update();
      }
      return;
    }
    tcRoot.visible = on && !!selectedId;
    if (!on) tc.detach();
  }

  function refreshPicker() {
    const cur = picker.value;
    picker.replaceChildren();
    const opt0 = document.createElement('option');
    opt0.value = '';
    opt0.textContent = '— select —';
    picker.appendChild(opt0);
    [...entries.values()].sort((a, b) => {
      if (a.kind === 'spawn') return -1;
      if (b.kind === 'spawn') return 1;
      return a.label.localeCompare(b.label);
    }).forEach(({ id, label }) => {
      const o = document.createElement('option');
      o.value = id;
      o.textContent = label;
      picker.appendChild(o);
    });
    if (cur && entries.has(cur)) picker.value = cur;
  }

  function register(id, label, object, meta = {}) {
    if (!object) return;
    object.userData.editorId = id;
    object.userData.editorLabel = label;
    object.userData.editorKind = meta.kind ?? object.userData.editorKind ?? 'level';
    entries.set(id, {
      id,
      label,
      object,
      kind: object.userData.editorKind,
      shapeType: meta.shapeType ?? object.userData.shapeType,
    });
    refreshPicker();
  }

  function renameSelected(nextLabel) {
    const entry = selectedId ? entries.get(selectedId) : null;
    if (!entry) return;
    const label = (nextLabel || '').trim() || entry.label;
    entry.label = label;
    entry.object.userData.editorLabel = label;
    refreshPicker();
    picker.value = selectedId;
    nameInput.value = label;
  }

  function syncNameField() {
    const entry = selectedId ? entries.get(selectedId) : null;
    nameInput.value = entry?.label ?? '';
  }

  function getSkipRaycast() {
    const skip = [tcRoot, shapesRoot];
    tcRoot.traverse?.((c) => skip.push(c));
    return skip;
  }

  function updateSpawnStatus() {
    if (!spawnStatus) return;
    if (!spawnMarker) {
      spawnStatus.textContent = 'No spawn marker — Place at view';
      return;
    }
    const p = spawnMarker.position;
    spawnStatus.textContent = spawnActive
      ? `Active override @ ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)} · drag gizmo to move`
      : `Inactive marker @ ${p.x.toFixed(1)}, ${p.z.toFixed(1)} — enable override to use`;
  }

  function updateSpawnVisibility() {
    if (!spawnMarker) return;
    spawnMarker.visible = enabled || spawnActive;
  }

  function ensureSpawnMarker() {
    if (spawnMarker) return spawnMarker;
    spawnMarker = createSpawnMarker();
    shapesRoot.add(spawnMarker);
    register(SPAWN_EDITOR_ID, 'Spawn point', spawnMarker, { kind: 'spawn' });
    updateSpawnVisibility();
    return spawnMarker;
  }

  function walkSurfaces() {
    return getWalkSurfaces?.().filter(Boolean) ?? [];
  }

  function snapSpawnMarker() {
    if (!spawnMarker) return;
    snapSpawnMarkerToGround(spawnMarker, walkSurfaces(), scene);
  }

  function spawnWorldPosition(target = new THREE.Vector3()) {
    spawnMarker.getWorldPosition(target);
    return target;
  }

  function setSpawnPositionWorld(x, y, z) {
    const wp = new THREE.Vector3(x, y ?? 0, z);
    scene.updateMatrixWorld(true);
    if (spawnMarker.parent) spawnMarker.parent.worldToLocal(wp);
    spawnMarker.position.copy(wp);
    snapSpawnMarker();
  }

  function setSpawnPositionFromArray(arr) {
    if (!arr || arr.length < 3) return;
    setSpawnPositionWorld(arr[0], arr[1], arr[2]);
  }

  function spawnSnapFoot() {
    const player = getPlayer?.();
    if (!player) return 0;
    const fo = config?.player?.footOffset;
    return fo > 0 ? fo : player.footOffset ?? 0;
  }

  function persistSpawn() {
    if (!spawnMarker || !config) return;
    snapSpawnMarker();
    writeSpawnToConfig(config, getLevelId(), {
      enabled: spawnActive,
      position: spawnWorldPosition(),
      rotationY: spawnMarker.rotation.y,
    });
    setSpawnMarkerActiveVisual(spawnMarker, spawnActive);
    saveConfig?.();
    updateSpawnStatus();
  }

  function placeSpawnAtView() {
    ensureSpawnMarker();
    const surfaces = walkSurfaces();
    const wp = spawnPointInView(camera, scene, raycaster, { skip: getSkipRaycast(), surfaces });
    scene.updateMatrixWorld(true);
    if (spawnMarker.parent) spawnMarker.parent.worldToLocal(wp);
    spawnMarker.position.copy(wp);
    snapSpawnMarker();
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    spawnMarker.rotation.y = Math.atan2(dir.x, dir.z);
    setTcMode('translate');
    select(SPAWN_EDITOR_ID);
    persistSpawn();
  }

  function applySpawnLayout(spawn) {
    if (!spawn?.position) return;
    ensureSpawnMarker();
    setSpawnPositionFromArray(spawn.position);
    spawnMarker.rotation.y = spawn.rotationY ?? spawn.facing ?? 0;
    spawnActive = !!spawn.enabled;
    if (spawnActiveChk) spawnActiveChk.checked = spawnActive;
    setSpawnMarkerActiveVisual(spawnMarker, spawnActive);
    persistSpawn();
    updateSpawnVisibility();
  }

  function hydrateSpawnFromConfig() {
    if (!config) return;
    ensureWorldSpawnEditor(config);
    const se = config.world.spawnEditor;
    if (!se || (!se.enabled && se.x === 0 && se.z === 0)) return;
    ensureSpawnMarker();
    setSpawnPositionWorld(se.x, se.y, se.z);
    spawnMarker.rotation.y = se.facing ?? 0;
    spawnActive = !!se.enabled;
    if (spawnActiveChk) spawnActiveChk.checked = spawnActive;
    setSpawnMarkerActiveVisual(spawnMarker, spawnActive);
    updateSpawnStatus();
    updateSpawnVisibility();
  }

  function applyActiveSpawnToPlayer() {
    const player = getPlayer?.();
    if (!player || !spawnActive) return;
    snapSpawnMarker();
    applySpawnToPlayer(player, resolveGameplaySpawn(config, null), {
      surfaces: walkSurfaces(),
      footOffset: spawnSnapFoot(),
      scene,
    });
  }

  function parentEditorId(obj) {
    if (!obj?.parent || obj.parent === shapesRoot) return null;
    if (obj.parent.userData?.editorId) return obj.parent.userData.editorId;
    return null;
  }

  function isHierarchyRelated(a, b) {
    if (!a || !b) return false;
    let p = a.parent;
    while (p) {
      if (p === b) return true;
      p = p.parent;
    }
    p = b.parent;
    while (p) {
      if (p === a) return true;
      p = p.parent;
    }
    return false;
  }

  function captureHistoryState() {
    return {
      selectedId,
      spawn: spawnMarker ? {
        enabled: spawnActive,
        position: spawnWorldPosition().toArray(),
        rotationY: spawnMarker.rotation.y,
      } : null,
      rows: [...entries.values()].map((e) => ({
        id: e.id,
        label: e.label,
        kind: e.kind,
        shapeType: e.shapeType ?? e.object.userData.shapeType,
        tweakGroupId: e.object.userData.tweakGroupId ?? null,
        parentId: parentEditorId(e.object),
        position: e.object.position.toArray(),
        rotation: [e.object.rotation.x, e.object.rotation.y, e.object.rotation.z],
        scale: e.object.scale.toArray(),
        color: e.object.material?.color ? `#${e.object.material.color.getHexString()}` : undefined,
        lamp: e.kind === 'lamp' ? (() => {
          const pl = getStreetLampLight(e.object);
          const head = getLampHeadMount(e.object);
          return pl ? {
            intensity: pl.intensity,
            distance: pl.distance,
            headPosition: head ? head.position.toArray() : null,
          } : null;
        })() : undefined,
      })),
    };
  }

  function applyHistoryState(state) {
    if (!state?.rows) return;
    syncing = true;
    tc.detach();
    const want = new Set(state.rows.map((r) => r.id));
    for (const [id, entry] of [...entries.entries()]) {
      if (entry.kind === 'primitive' && !want.has(id)) {
        entry.object.parent?.remove(entry.object);
        disposeObject3D(entry.object);
        entries.delete(id);
      }
    }
    for (const row of state.rows) {
      let entry = entries.get(row.id);
      if (!entry && row.kind === 'primitive') {
        const mesh = createEditorShapeMesh(row.shapeType || 'box');
        if (row.color) mesh.material.color.set(row.color);
        const parent = row.parentId ? entries.get(row.parentId)?.object : null;
        if (parent) parent.add(mesh);
        else shapesRoot.add(mesh);
        if (row.tweakGroupId) mesh.userData.tweakGroupId = row.tweakGroupId;
        register(row.id, row.label, mesh, { kind: 'primitive', shapeType: row.shapeType });
        entry = entries.get(row.id);
      }
      if (!entry) continue;
      const parent = row.parentId ? entries.get(row.parentId)?.object : null;
      if (entry.kind === 'primitive' && parent && entry.object.parent !== parent) {
        parent.add(entry.object);
      } else if (entry.kind === 'primitive' && !row.parentId && entry.object.parent !== shapesRoot) {
        shapesRoot.add(entry.object);
      }
      entry.object.position.fromArray(row.position);
      entry.object.rotation.set(row.rotation[0], row.rotation[1], row.rotation[2]);
      entry.object.scale.fromArray(row.scale);
      if (row.tweakGroupId) entry.object.userData.tweakGroupId = row.tweakGroupId;
      if (row.color && entry.object.material?.color) entry.object.material.color.set(row.color);
      applyLampRowToObject(entry, row);
    }
    if (state.spawn?.position) {
      ensureSpawnMarker();
      setSpawnPositionFromArray(state.spawn.position);
      spawnMarker.rotation.y = state.spawn.rotationY ?? 0;
      spawnActive = !!state.spawn.enabled;
      if (spawnActiveChk) spawnActiveChk.checked = spawnActive;
      setSpawnMarkerActiveVisual(spawnMarker, spawnActive);
      persistSpawn();
    }
    selectedId = state.selectedId && entries.has(state.selectedId) ? state.selectedId : null;
    if (selectedId) select(selectedId);
    else {
      tc.detach();
      tcRoot.visible = false;
    }
    syncing = false;
    refreshPicker();
    syncNameField();
    refreshUndoStatus();
  }

  function refreshUndoStatus() {
    if (!undoStatus) return;
    const s = history.status();
    const parts = ['History (12 max)'];
    if (s.canUndo) parts.push(`Ctrl+Z ← ${s.undoLabel}`);
    if (s.canRedo) parts.push('Ctrl+Y →');
    if (s.current) parts.push(`now: ${s.current}`);
    undoStatus.textContent = parts.join(' · ');
  }

  function historyCommit(label) {
    if (!enabled || syncing) return;
    history.commit(captureHistoryState(), label);
    persistScene();
    refreshUndoStatus();
  }

  function historyUndo() {
    const snap = history.undo();
    if (!snap) {
      if (undoStatus) undoStatus.textContent = 'Nothing to undo';
      return;
    }
    applyHistoryState(snap.state);
    if (undoStatus) undoStatus.textContent = `Undid: ${snap.label}`;
    refreshUndoStatus();
  }

  function historyRedo() {
    const snap = history.redo();
    if (!snap) {
      if (undoStatus) undoStatus.textContent = 'Nothing to redo';
      return;
    }
    applyHistoryState(snap.state);
    if (undoStatus) undoStatus.textContent = `Redid: ${snap.label}`;
    refreshUndoStatus();
  }

  function getTweakMemberEntries() {
    if (!activeTweakGroupId) return [];
    const out = [];
    entries.forEach((e) => {
      if (e.object.userData.tweakGroupId === activeTweakGroupId) out.push(e);
    });
    return out;
  }

  function refreshTweakStatus() {
    if (!tweakStatus) return;
    if (!tweakMode || !activeTweakGroupId) {
      tweakStatus.textContent = 'Ctrl+click: tweak / link instances';
      return;
    }
    const n = getTweakMemberEntries().length;
    tweakStatus.textContent = `Tweak ON · ${n} linked · parent moves children · child moves alone · Esc exit`;
  }

  function linkToTweakGroup(entry) {
    if (!entry || entry.kind === 'spawn') return;
    if (entry.kind === 'lamp') {
      activeTweakGroupId = STREET_LAMP_TWEAK_GROUP;
      tweakMode = true;
      entries.forEach((e) => {
        if (e.kind === 'lamp') e.object.userData.tweakGroupId = activeTweakGroupId;
      });
      refreshTweakStatus();
      return;
    }
    if (!activeTweakGroupId) {
      activeTweakGroupId = entry.object.userData.tweakGroupId || `tg-${entry.id}`;
    }
    tweakMode = true;
    entry.object.userData.tweakGroupId = activeTweakGroupId;
    if (entry.kind === 'level') {
      entries.forEach((e) => {
        if (e.label === entry.label) e.object.userData.tweakGroupId = activeTweakGroupId;
      });
    }
    refreshTweakStatus();
  }

  function copyStreetLampSyncFromTo(masterObj, targetObj) {
    if (!masterObj || !targetObj || masterObj === targetObj) return;
    targetObj.scale.copy(masterObj.scale);
    targetObj.rotation.x = masterObj.rotation.x;
    targetObj.rotation.z = masterObj.rotation.z;
    const mPl = getStreetLampLight(masterObj);
    const tPl = getStreetLampLight(targetObj);
    if (mPl && tPl) {
      tPl.intensity = mPl.intensity;
      tPl.distance = mPl.distance;
      tPl.userData.editorLampIntensity = mPl.userData.editorLampIntensity;
      tPl.userData.editorLampDistance = mPl.userData.editorLampDistance;
    }
    const mHead = getLampHeadMount(masterObj);
    const tHead = getLampHeadMount(targetObj);
    if (mHead && tHead) tHead.position.copy(mHead.position);
  }

  function syncAllStreetLampsFromMaster(masterEntry) {
    if (!masterEntry || masterEntry.kind !== 'lamp') return;
    entries.forEach((e) => {
      if (e.kind !== 'lamp' || e.id === masterEntry.id) return;
      copyStreetLampSyncFromTo(masterEntry.object, e.object);
    });
  }

  function syncTweakMembersFromMaster(masterObj) {
    if (parentEditorId(masterObj)) return;
    const masterEntry = masterObj?.userData?.editorId ? entries.get(masterObj.userData.editorId) : null;
    if (masterEntry?.kind === 'lamp') {
      syncAllStreetLampsFromMaster(masterEntry);
      return;
    }
    if (!tweakMode || !activeTweakGroupId || !masterObj) return;
    if (masterObj.userData.tweakGroupId !== activeTweakGroupId) return;
    for (const e of getTweakMemberEntries()) {
      if (e.object === masterObj) continue;
      if (isHierarchyRelated(e.object, masterObj)) continue;
      if (parentEditorId(e.object)) continue;
      e.object.scale.copy(masterObj.scale);
      e.object.rotation.copy(masterObj.rotation);
      const mc = masterObj.material?.color;
      if (mc && e.object.material?.color) e.object.material.color.copy(mc);
    }
  }

  function exitTweakMode() {
    tweakMode = false;
    activeTweakGroupId = null;
    refreshTweakStatus();
  }

  function addShapeAtView(shapeType, labelHint) {
    const shape = shapeType || shapeTypeSelect.value || 'box';
    shapeSerial += 1;
    const id = `shape-${Date.now().toString(36)}-${shapeSerial}`;
    const defaultLabel = labelHint || `${shape.charAt(0).toUpperCase()}${shape.slice(1)} ${shapeSerial}`;
    const mesh = createEditorShapeMesh(shape);
    const worldPos = spawnPointInView(camera, scene, raycaster, { skip: getSkipRaycast() });
    const hostEntry = selectedId ? entries.get(selectedId) : null;
    const parentToHost = hostEntry && hostEntry.kind !== 'spawn' && (tweakMode || hostEntry.kind === 'lamp');
    if (parentToHost) {
      hostEntry.object.updateMatrixWorld();
      mesh.position.copy(hostEntry.object.worldToLocal(worldPos.clone()));
      hostEntry.object.add(mesh);
    } else {
      mesh.position.copy(worldPos);
      shapesRoot.add(mesh);
    }
    if (activeTweakGroupId && !hostEntry) mesh.userData.tweakGroupId = activeTweakGroupId;
    register(id, defaultLabel, mesh, { kind: 'primitive', shapeType: shape });
    if (hostEntry?.kind === 'lamp' && hostEntry.id === getLampPrefabMasterId()) {
      rebuildLampDecorClones(entries, getLampPrefabMasterId(), disposeObject3D);
    }
    select(id);
    historyCommit(`Add ${defaultLabel}`);
    return id;
  }

  function disposeObject3D(obj) {
    obj.traverse?.((c) => {
      if (c.geometry && c !== obj) c.geometry.dispose?.();
      if (c.material && c !== obj) {
        if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose?.());
        else c.material.dispose?.();
      }
    });
    obj.geometry?.dispose?.();
    const mat = obj.material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose?.());
    else mat?.dispose?.();
  }

  function deleteSelected() {
    const entry = selectedId ? entries.get(selectedId) : null;
    if (!entry) {
      if (undoStatus) undoStatus.textContent = 'Delete: nothing selected';
      return;
    }
    if (entry.kind === 'spawn' || entry.kind === 'level' || entry.kind === 'lamp' || entry.kind === 'roadLight' || entry.kind === 'hazard') {
      if (undoStatus) {
        const msg = {
          spawn: 'Delete: clear spawn override in panel, not Del',
          lamp: `Delete: select an add-on shape on "${entry.label}" (not the pole itself)`,
          roadLight: 'Delete: move road lights with gizmo; removal not supported',
          hazard: 'Delete: move hazard markers with gizmo',
          level: `Delete: "${entry.label}" is baked geometry — only editor shapes can be deleted`,
        };
        undoStatus.textContent = msg[entry.kind] ?? 'Cannot delete';
      }
      return;
    }
    const label = entry.label;
    const masterId = getLampPrefabMasterId();
    const onMaster = parentEditorId(entry.object) === masterId;
    tc.detach();
    entry.object.parent?.remove(entry.object);
    disposeObject3D(entry.object);
    entries.delete(selectedId);
    selectedId = null;
    refreshPicker();
    syncNameField();
    tcRoot.visible = false;
    if (onMaster) rebuildLampDecorClones(entries, masterId, disposeObject3D);
    historyCommit(`Delete ${label}`);
  }

  function ensurePrimitiveFromRow(row) {
    let entry = entries.get(row.id);
    if (entry) return entry;
    if (row.editorKind !== 'primitive' && row.kind !== 'primitive') return null;
    const shape = row.shapeType || 'box';
    const mesh = createEditorShapeMesh(shape, { color: row.color ? new THREE.Color(row.color).getHex() : 0x6ec8ff });
    if (row.color) mesh.material.color.set(row.color);
    shapesRoot.add(mesh);
    register(row.id, row.label || row.id, mesh, { kind: 'primitive', shapeType: shape });
    if (row.tweakGroupId) entries.get(row.id).object.userData.tweakGroupId = row.tweakGroupId;
    return entries.get(row.id);
  }

  function registerMany(list) {
    list?.forEach((e) => register(e.id, e.label, e.object, { kind: e.kind ?? e.object?.userData?.editorKind ?? 'level' }));
  }

  function getStreetLampLight(lampGroup) {
    if (!lampGroup) return null;
    let light = null;
    lampGroup.traverse((c) => {
      if (c.isPointLight && c.userData?.editorStreetLamp) light = c;
    });
    return light;
  }

  function getLampHeadMount(lampGroup) {
    return lampGroup?.getObjectByName?.('LampSporeMount') ?? null;
  }

  function getLampTransformObject(entry) {
    if (!entry?.object) return null;
    if (entry.kind === 'lamp' && lampMoveTarget === 'head') {
      return getLampHeadMount(entry.object) || entry.object;
    }
    return entry.object;
  }

  function attachTransformToSelection() {
    const entry = selectedId ? entries.get(selectedId) : null;
    if (!entry) {
      tc.detach();
      return;
    }
    const target = getLampTransformObject(entry);
    tc.attach(target || entry.object);
    setTcMode(lampMoveTarget === 'head' && entry.kind === 'lamp' ? 'translate' : tc.getMode());
  }

  function refreshLampUi(entry) {
    const box = panel.querySelector('#se-lamp-props');
    if (!box) return;
    if (!entry || entry.kind !== 'lamp') {
      box.classList.add('hidden');
      return;
    }
    box.classList.remove('hidden');
    const pl = getStreetLampLight(entry.object);
    if (!pl) return;
    const iEl = box.querySelector('#se-lamp-intensity');
    const dEl = box.querySelector('#se-lamp-distance');
    if (iEl) iEl.value = pl.intensity;
    if (dEl) dEl.value = pl.distance;
  }

  function select(id) {
    const entry = id ? entries.get(id) : null;
    selectedId = entry?.id ?? null;
    picker.value = selectedId ?? '';
    if (!entry) {
      tc.detach();
      tcRoot.visible = false;
      syncNameField();
      refreshLampUi(null);
      return;
    }
    attachTransformToSelection();
    tcRoot.visible = enabled;
    if (entry.kind === 'spawn') {
      setTcMode('translate');
      nameInput.disabled = true;
    } else {
      nameInput.disabled = false;
    }
    syncSlidersFromObject();
    syncNameField();
    refreshLampUi(entry);
  }

  function findEditorRoot(obj) {
    let o = obj;
    while (o) {
      if (o.userData?.editorId) return o;
      o = o.parent;
    }
    return null;
  }

  function syncSlidersFromObject() {
    const entry = selectedId ? entries.get(selectedId) : null;
    if (!entry) return;
    syncing = true;
    const object = getLampTransformObject(entry);
    if (!object) return;
    ['x', 'y', 'z'].forEach((ax) => {
      panel.querySelector(`#se-pos-${ax}`).value = object.position[ax];
      panel.querySelector(`#se-pos-n-${ax}`).value = object.position[ax].toFixed(3);
      panel.querySelector(`#se-rot-${ax}`).value = object.rotation[ax];
      panel.querySelector(`#se-rot-n-${ax}`).value = object.rotation[ax].toFixed(3);
      panel.querySelector(`#se-scl-${ax}`).value = object.scale[ax];
      panel.querySelector(`#se-scl-n-${ax}`).value = object.scale[ax].toFixed(3);
    });
    syncing = false;
  }

  function bindAxes(prefix, getVec) {
    ['x', 'y', 'z'].forEach((ax) => {
      const range = panel.querySelector(`#se-${prefix}-${ax}`);
      const num = panel.querySelector(`#se-${prefix}-n-${ax}`);
      const set = (v) => {
        const entry = selectedId ? entries.get(selectedId) : null;
        if (!entry || syncing) return;
        const n = parseFloat(v);
        if (Number.isNaN(n)) return;
        syncing = true;
        const target = entry.kind === 'lamp' ? getLampTransformObject(entry) : entry.object;
        getVec(target || entry.object)[ax] = n;
        range.value = n;
        num.value = n.toFixed(3);
        syncing = false;
        if (entry.kind === 'spawn') persistSpawn();
        if (entry.kind !== 'spawn') syncTweakMembersFromMaster(entry.object);
      };
      const commitSlider = () => {
        if (syncing || transformDragging) return;
        const entry = selectedId ? entries.get(selectedId) : null;
        if (!entry) return;
        const tag = prefix === 'pos' ? 'Move' : prefix === 'rot' ? 'Rotate' : 'Scale';
        historyCommit(`${tag}: ${entry.label}`);
      };
      range.oninput = () => set(range.value);
      range.onchange = commitSlider;
      num.onchange = () => { set(num.value); commitSlider(); };
    });
  }
  bindAxes('pos', (o) => o.position);
  bindAxes('rot', (o) => o.rotation);
  bindAxes('scl', (o) => o.scale);

  function serialize() {
    return {
      version: 1,
      levelId: getLevelId(),
      savedAt: new Date().toISOString(),
      spawn: spawnMarker ? {
        enabled: spawnActive,
        position: spawnWorldPosition().toArray(),
        rotationY: spawnMarker.rotation.y,
      } : null,
      objects: [...entries.values()].filter((e) => e.kind !== 'spawn').map(({ id, label, object, kind, shapeType }) => ({
        id,
        label,
        editorKind: kind ?? object.userData.editorKind ?? 'level',
        shapeType: shapeType ?? object.userData.shapeType,
        color: object.material?.color ? `#${object.material.color.getHexString()}` : undefined,
        tweakGroupId: object.userData.tweakGroupId,
        lamp: kind === 'lamp' ? (() => {
          const pl = getStreetLampLight(object);
          const head = getLampHeadMount(object);
          return pl ? {
            intensity: pl.userData.editorLampIntensity ?? pl.intensity,
            distance: pl.userData.editorLampDistance ?? pl.distance,
            headPosition: head ? head.position.toArray() : null,
          } : undefined;
        })() : undefined,
        position: object.position.toArray(),
        rotation: [object.rotation.x, object.rotation.y, object.rotation.z],
        scale: object.scale.toArray(),
      })),
    };
  }

  function applyLayout(data) {
    if (!data?.objects && !data?.spawn) return false;
    if (data.levelId && data.levelId !== getLevelId()) {
      console.warn('Scene layout level mismatch', data.levelId, getLevelId());
    }
    if (data.spawn) applySpawnLayout(data.spawn);
    for (const row of data.objects ?? []) {
      const entry = entries.get(row.id) || ensurePrimitiveFromRow(row);
      if (!entry) continue;
      if (row.label) {
        entry.label = row.label;
        entry.object.userData.editorLabel = row.label;
      }
      entry.object.position.fromArray(row.position);
      if (row.rotation?.length === 4) entry.object.rotation.fromArray(row.rotation);
      else entry.object.rotation.set(row.rotation[0], row.rotation[1], row.rotation[2]);
      entry.object.scale.fromArray(row.scale);
      if (row.color && entry.object.material?.color) entry.object.material.color.set(row.color);
      if (row.tweakGroupId) entry.object.userData.tweakGroupId = row.tweakGroupId;
      applyLampRowToObject(entry, row);
    }
    refreshPicker();
    rebuildLampDecorClones(entries, getLampPrefabMasterId(), disposeObject3D);
    if (selectedId) select(selectedId);
    syncSlidersFromObject();
    persistScene();
    return true;
  }

  function storageKey() {
    return `${STORAGE}.${getLevelId()}`;
  }

  panel.querySelector('#se-close').onclick = () => setEnabled(false);
  panel.querySelector('#se-add-shape').onclick = () => addShapeAtView();
  panel.querySelector('#se-spawn-place').onclick = () => placeSpawnAtView();
  panel.querySelector('#se-spawn-select').onclick = () => {
    if (spawnMarker) select(SPAWN_EDITOR_ID);
    else placeSpawnAtView();
  };
  spawnActiveChk?.addEventListener('change', () => {
    spawnActive = spawnActiveChk.checked;
    persistSpawn();
    updateSpawnVisibility();
    if (spawnActive) applyActiveSpawnToPlayer();
  });
  panel.querySelector('#se-spawn-player')?.addEventListener('click', () => applyActiveSpawnToPlayer());
  panel.querySelector('#se-delete').onclick = () => deleteSelected();
  nameInput.addEventListener('change', () => renameSelected(nameInput.value));
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      renameSelected(nameInput.value);
      nameInput.blur();
    }
  });
  picker.onchange = () => select(picker.value || null);

  panel.querySelector('#se-lamp-sync-poles')?.addEventListener('click', () => {
    const entry = selectedId ? entries.get(selectedId) : null;
  if (!entry || entry.kind !== 'lamp') {
      if (undoStatus) undoStatus.textContent = 'Select a street lamp first';
      return;
    }
    if (!config.world) config.world = {};
    config.world.lampPrefabMasterId = entry.id;
    rebuildLampDecorClones(entries, entry.id, disposeObject3D);
    saveConfig?.();
    historyCommit(`Lamp template: ${entry.label}`);
    if (undoStatus) undoStatus.textContent = `All poles now match add-ons on ${entry.label}`;
  });

  panel.querySelectorAll('input[name="se-lamp-move"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      lampMoveTarget = radio.value === 'head' ? 'head' : 'pole';
      if (selectedId) {
        attachTransformToSelection();
        syncSlidersFromObject();
      }
    });
  });

  const bindLampSlider = (rangeId, numId, apply) => {
    const range = panel.querySelector(rangeId);
    const num = panel.querySelector(numId);
    if (!range || !num) return;
    const set = (v) => {
      const entry = selectedId ? entries.get(selectedId) : null;
      if (!entry || entry.kind !== 'lamp' || syncing) return;
      const n = parseFloat(v);
      if (Number.isNaN(n)) return;
      apply(entry, n);
      range.value = n;
      num.value = n;
    };
    range.oninput = () => set(range.value);
    num.onchange = () => set(num.value);
  };
  bindLampSlider('#se-lamp-intensity', '#se-lamp-intensity-n', (entry, n) => {
    const pl = getStreetLampLight(entry.object);
    if (pl) {
      pl.intensity = n;
      pl.userData.editorLampIntensity = n;
    }
    syncAllStreetLampsFromMaster(entry);
  });
  bindLampSlider('#se-lamp-distance', '#se-lamp-distance-n', (entry, n) => {
    const pl = getStreetLampLight(entry.object);
    if (pl) {
      pl.distance = n;
      pl.userData.editorLampDistance = n;
    }
    syncAllStreetLampsFromMaster(entry);
  });

  function applyLampRowToObject(entry, row) {
    if (!row?.lamp || entry.kind !== 'lamp') return;
    const pl = getStreetLampLight(entry.object);
    const head = getLampHeadMount(entry.object);
    if (pl) {
      if (row.lamp.intensity != null) {
        pl.intensity = row.lamp.intensity;
        pl.userData.editorLampIntensity = row.lamp.intensity;
      }
      if (row.lamp.distance != null) {
        pl.distance = row.lamp.distance;
        pl.userData.editorLampDistance = row.lamp.distance;
      }
    }
    if (head && row.lamp.headPosition) head.position.fromArray(row.lamp.headPosition);
  }

  panel.querySelectorAll('#se-modes [data-mode]').forEach((btn) => {
    btn.onclick = () => setTcMode(btn.dataset.mode);
  });

  const spaceBtn = panel.querySelector('#se-space');
  spaceBtn.onclick = () => {
    const local = tc.space === 'local';
    tc.setSpace(local ? 'world' : 'local');
    spaceBtn.textContent = `Space: ${tc.space === 'local' ? 'Local' : 'World'}`;
  };

  panel.querySelector('#se-save').onclick = () => {
    persistSpawn();
    persistScene();
    localStorage.setItem(storageKey(), JSON.stringify(serialize(), null, 2));
  };
  panel.querySelector('#se-load').onclick = () => {
    const raw = localStorage.getItem(storageKey());
    if (raw) applyLayout(JSON.parse(raw));
    rebuildLampDecorClones(entries, getLampPrefabMasterId(), disposeObject3D);
  };
  panel.querySelector('#se-export').onclick = () => {
    const blob = new Blob([JSON.stringify(serialize(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `pzo-layout-${getLevelId()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  panel.querySelector('#se-import').onclick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try { applyLayout(JSON.parse(reader.result)); } catch (err) { console.error(err); }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  hydrateSpawnFromConfig();

  function pickEditorFromHits(hits) {
    const ranked = [];
    for (const hit of hits) {
      if (hit.object === tcRoot || tcRoot.children?.includes(hit.object)) continue;
      if (hit.object.userData?.editorGizmo) continue;
      let o = hit.object;
      while (o) {
        if (o.userData?.editorId) {
          const ent = entries.get(o.userData.editorId);
          if (ent) {
            let rank = hit.distance;
            if (ent.kind === 'primitive' || ent.kind === 'roadLight' || ent.kind === 'lamp' || ent.kind === 'hazard') rank -= 50;
            if (hit.object.userData?.editorPick) rank -= 30;
            ranked.push({ ent, rank, hit });
          }
          break;
        }
        o = o.parent;
      }
    }
    ranked.sort((a, b) => a.rank - b.rank);
    return ranked[0]?.ent ?? null;
  }

  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (!enabled || e.button !== 0) return;
    if (transformDragging || tc.axis != null) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const tcHits = raycaster.intersectObject(tcRoot, true);
    if (tcHits.length > 0) return;
    const hits = raycaster.intersectObjects(scene.children, true);
    const ent = pickEditorFromHits(hits);
    if (ent) {
      if (e.ctrlKey) linkToTweakGroup(ent);
      select(ent.id);
      e.preventDefault();
    }
  });

  return {
    register,
    registerMany,
    select,
    serialize,
    applyLayout,
    loadFromStorage() {
      const raw = localStorage.getItem(storageKey());
      if (raw) applyLayout(JSON.parse(raw));
      rebuildLampDecorClones(entries, getLampPrefabMasterId(), disposeObject3D);
    },
    setPersistHooks({ onScenePersist } = {}) {
      persistScene = () => { onScenePersist?.(); };
    },
    addShapeAtView,
    placeSpawnAtView,
    applyActiveSpawnToPlayer,
    isEnabled: () => enabled,
    toggle() { setEnabled(!enabled); },
    setEnabled,
    handleKey(e, typing) {
      const inPanel = panel?.contains(e.target);
      const textField = typing && /INPUT|TEXTAREA/.test(e.target?.tagName);
      if (typing && !inPanel) return false;
      if (e.code === 'Backquote') {
        e.preventDefault();
        setEnabled(!enabled);
        return true;
      }
      if (!enabled) return false;
      if (e.code === 'Delete') {
        e.preventDefault();
        deleteSelected();
        return true;
      }
      if (e.code === 'Backspace' && !textField) {
        e.preventDefault();
        deleteSelected();
        return true;
      }
      if (textField) return false;
      if (e.repeat && (e.ctrlKey || e.code === 'Delete' || e.code === 'Backspace')) return true;
      if (e.ctrlKey && !e.shiftKey && e.code === 'KeyZ') {
        e.preventDefault();
        historyUndo();
        return true;
      }
      if (e.ctrlKey && (e.code === 'KeyY' || (e.shiftKey && e.code === 'KeyZ'))) {
        e.preventDefault();
        historyRedo();
        return true;
      }
      if (e.shiftKey && e.code === 'F1') {
        e.preventDefault();
        viewport.toggleEditorMove();
        flyHint?.classList.toggle('hidden', !viewport.isEditorMove());
        return true;
      }
      if (viewport.isEditorMove()) return false;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        tc.setTranslationSnap(0.25);
        tc.setRotationSnap(THREE.MathUtils.degToRad(15));
        tc.setScaleSnap(0.1);
        return true;
      }
      if (e.code === 'KeyW') { setTcMode('translate'); return true; }
      if (e.code === 'KeyE') { setTcMode('rotate'); return true; }
      if (e.code === 'KeyR') { setTcMode('scale'); return true; }
      if (e.code === 'KeyQ' || e.code === 'KeyL') {
        tc.setSpace(tc.space === 'local' ? 'world' : 'local');
        spaceBtn.textContent = `Space: ${tc.space === 'local' ? 'Local' : 'World'}`;
        return true;
      }
      if (e.code === 'Space') {
        tc.enabled = !tc.enabled;
        return true;
      }
      if (e.code === 'Equal' || e.code === 'NumpadAdd') {
        tc.size = Math.min(2, tc.size + 0.1);
        return true;
      }
      if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
        tc.size = Math.max(0.4, tc.size - 0.1);
        return true;
      }
      if (e.code === 'Escape' && tweakMode) {
        exitTweakMode();
        return true;
      }
      if (e.code === 'Escape' && tc.object) {
        tc.reset();
        syncSlidersFromObject();
        return true;
      }
      return false;
    },
    blocksGameplay: () => enabled,
    blocksCameraRig: () => viewport.blocksCameraRig(),
    updateViewport: (dt, keys, held) => viewport.update(dt, keys, held),
    isFlyMode: () => viewport.isFlyMode(),
  };
}