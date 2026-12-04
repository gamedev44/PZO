import { CONFIG, BUILD_VERSION, STORAGE_KEY, saveConfig, loadSavedConfig } from './config.js';

export const SAVESTATE_LATEST_KEY = 'pzo.savestate.latest.v1';
export const SAVESTATE_INDEX_KEY = 'pzo.savestate.index.v1';
const SLOT_PREFIX = 'pzo.savestate.slot.';
const FOLIAGE_PREFIX = 'pzo.foliagePaint.v1.';
const SCENE_PREFIX = 'pzo.sceneLayout.v1.';
const MAX_SLOTS = 12;

function merge(target, source) {
  for (const key of Object.keys(source)) {
    const val = source[key];
    if (val && typeof val === 'object' && !Array.isArray(val) && target[key] && typeof target[key] === 'object') {
      merge(target[key], val);
    } else {
      target[key] = val;
    }
  }
}

export function collectPaintAndLayoutExtras() {
  const grass = {};
  const sceneLayout = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (k.startsWith(FOLIAGE_PREFIX)) grass[k.slice(FOLIAGE_PREFIX.length)] = localStorage.getItem(k);
      if (k.startsWith(SCENE_PREFIX)) sceneLayout[k.slice(SCENE_PREFIX.length)] = localStorage.getItem(k);
    }
  } catch {
    /* private mode */
  }
  return { grass, sceneLayout };
}

export function buildSavestate(label = 'Manual save') {
  return {
    kind: 'pzo-savestate',
    version: 1,
    buildVersion: BUILD_VERSION,
    label,
    savedAt: new Date().toISOString(),
    config: JSON.parse(JSON.stringify(CONFIG)),
    extras: collectPaintAndLayoutExtras(),
  };
}

function readIndex() {
  try {
    const raw = localStorage.getItem(SAVESTATE_INDEX_KEY);
    return raw ? JSON.parse(raw) : { slots: [] };
  } catch {
    return { slots: [] };
  }
}

function writeIndex(index) {
  try {
    localStorage.setItem(SAVESTATE_INDEX_KEY, JSON.stringify(index));
  } catch (err) {
    console.warn('[PZO] Savestate index write failed', err);
  }
}

function upsertSlot(index, id, meta) {
  const slots = index.slots.filter((s) => s.id !== id);
  slots.unshift({ id, ...meta });
  index.slots = slots.slice(0, MAX_SLOTS);
  writeIndex(index);
}

export function writeSavestate({ label = 'Manual save', slotId = 'latest' } = {}) {
  saveConfig();
  const payload = buildSavestate(label);
  const key = slotId === 'latest' ? SAVESTATE_LATEST_KEY : `${SLOT_PREFIX}${slotId}`;
  try {
    localStorage.setItem(key, JSON.stringify(payload));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(CONFIG));
    if (slotId !== 'latest') {
      upsertSlot(readIndex(), slotId, {
        label: payload.label,
        savedAt: payload.savedAt,
        buildVersion: payload.buildVersion,
      });
    }
    return { ok: true, payload, key };
  } catch (err) {
    console.error('[PZO] Savestate write failed', err);
    return { ok: false, error: String(err) };
  }
}

export function readSavestate(slotId = 'latest') {
  const key = slotId === 'latest' ? SAVESTATE_LATEST_KEY : `${SLOT_PREFIX}${slotId}`;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function applySavestate(payload, { reloadPage = false } = {}) {
  if (!payload?.config) return { ok: false, error: 'Invalid savestate' };
  merge(CONFIG, payload.config);
  saveConfig();
  const extras = payload.extras ?? {};
  try {
    for (const [level, raw] of Object.entries(extras.grass ?? {})) {
      localStorage.setItem(`${FOLIAGE_PREFIX}${level}`, raw);
    }
    for (const [level, raw] of Object.entries(extras.sceneLayout ?? {})) {
      localStorage.setItem(`${SCENE_PREFIX}${level}`, raw);
    }
  } catch (err) {
    console.warn('[PZO] Extra restore partial fail', err);
  }
  if (reloadPage) window.location.reload();
  return { ok: true };
}

export function loadSavestate(slotId = 'latest', opts) {
  const payload = readSavestate(slotId);
  if (!payload) return { ok: false, error: 'No savestate found' };
  return applySavestate(payload, opts);
}

export function listSavestateSlots() {
  return readIndex().slots;
}

export function downloadSavestateJson(label) {
  const payload = buildSavestate(label ?? 'Export');
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const stamp = payload.savedAt.replace(/[:.]/g, '-').slice(0, 19);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `pzo-savestate-${stamp}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  return payload;
}

export function importSavestateFromText(text, { reloadPage = true } = {}) {
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Invalid JSON' };
  }
  if (payload.kind !== 'pzo-savestate' || !payload.config) {
    if (payload.probes || payload.quality) {
      merge(CONFIG, payload);
      saveConfig();
      if (reloadPage) window.location.reload();
      return { ok: true, legacy: true };
    }
    return { ok: false, error: 'Not a PZO savestate file' };
  }
  try {
    localStorage.setItem(SAVESTATE_LATEST_KEY, JSON.stringify(payload));
  } catch {
    /* ignore */
  }
  return applySavestate(payload, { reloadPage });
}

export function getSavestateStatus() {
  const latest = readSavestate('latest');
  return {
    hasLatest: !!latest,
    savedAt: latest?.savedAt ?? null,
    label: latest?.label ?? null,
    slots: listSavestateSlots(),
    configKey: STORAGE_KEY,
  };
}