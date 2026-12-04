/** PZ Build 42–style health panel + simulation */

import {
  ensureCharacterConfig, initCharacterTabs, renderCharacterTabs, fitHealthPanelContent,
} from './characterSheet.js';
import { initDraggablePanel } from './panelDrag.js';
import { renderSkillsTree } from './skillsTree.js';
import { bindEhrAnatomy, ehrPartToGame, renderEhrVitals } from './ehrPanel.js';

export const BODY_PARTS = [
  { id: 'head', label: 'Head', vital: 1.2 },
  { id: 'neck', label: 'Neck', vital: 3.5, bleedMult: 3 },
  { id: 'torso', label: 'Torso', vital: 1 },
  { id: 'l_arm', label: 'L. arm', vital: 0.85 },
  { id: 'r_arm', label: 'R. arm', vital: 0.85 },
  { id: 'l_hand', label: 'L. hand', vital: 0.7 },
  { id: 'r_hand', label: 'R. hand', vital: 0.7 },
  { id: 'l_leg', label: 'L. leg', vital: 1, move: true },
  { id: 'r_leg', label: 'R. leg', vital: 1, move: true },
];

const PZ_PART_LABEL = {
  head: 'Head',
  neck: 'Neck',
  torso: 'Upper Torso',
  l_arm: 'Left Upper Arm',
  r_arm: 'Right Upper Arm',
  l_hand: 'Left Hand',
  r_hand: 'Right Hand',
  l_leg: 'Left Shin',
  r_leg: 'Right Shin',
};

/**
 * Bleed drain: overall -= partDamageRate * dt * 100  →  time to exsanguinate ≈ 1 / bleedRate (seconds).
 * glass_shard ~1 h; glass_cut ~20–30 min; laceration ~12 min; deep ~6 min; neck uses bleedMult 3×.
 */
const INJURY = {
  scratch: { label: 'Scratch', pz: 'Scratched', rate: 0.00008, bleed: false },
  glass_shard: {
    label: 'Tiny glass shard',
    pz: 'Glass splinter',
    rate: 0.00004,
    bleed: true,
    bleedRate: 1 / 3600,
  },
  glass_cut: {
    label: 'Glass laceration',
    pz: 'Cut on glass',
    rate: 0.00012,
    bleed: true,
    bleedRate: 1 / 1500,
  },
  laceration: { label: 'Laceration', pz: 'Lacerated', rate: 0.00025, bleed: true, bleedRate: 1 / 720 },
  bite: { label: 'Bite', pz: 'Bitten', rate: 0.00035, bleed: true, bleedRate: 1 / 900, infect: 0.35 },
  deep: { label: 'Deep wound', pz: 'Deep wound', rate: 0.0005, bleed: true, bleedRate: 1 / 360 },
};

const SEG_STATE_CLASS = ['st-bleed', 'st-infected', 'st-wound', 'st-dirty', 'st-bandaged'];

const BANDAGE_GLYPH = {
  l_hand: [22, 84, 10, 8],
  r_hand: [88, 84, 10, 8],
  l_arm: [28, 52, 8, 8],
  r_arm: [84, 52, 8, 8],
  torso: [52, 58, 12, 10],
  head: [54, 12, 8, 6],
  neck: [54, 26, 8, 4],
  l_leg: [44, 130, 8, 10],
  r_leg: [66, 130, 8, 10],
};

function emptyPart() {
  return {
    injury: null,
    bleeding: false,
    bandaged: false,
    bandageDirty: false,
    infected: false,
    fracture: false,
    bleedScale: 1,
  };
}

export function defaultHealthParts() {
  const parts = {};
  for (const p of BODY_PARTS) parts[p.id] = emptyPart();
  return parts;
}

export function partMeta(id) {
  return BODY_PARTS.find((p) => p.id === id) || BODY_PARTS[2];
}

export function pzPartLabel(id) {
  return PZ_PART_LABEL[id] || partMeta(id).label;
}

export function ensureHealthConfig(cfg) {
  ensureCharacterConfig(cfg);
  if (!cfg.health) {
    cfg.health = { enabled: true, panelOpen: false, overall: 100, inventory: { bandage: 8 }, parts: defaultHealthParts() };
  }
  if (!cfg.health.parts) cfg.health.parts = defaultHealthParts();
  for (const p of BODY_PARTS) {
    if (!cfg.health.parts[p.id]) cfg.health.parts[p.id] = emptyPart();
  }
  if (!cfg.health.inventory) cfg.health.inventory = { bandage: 8 };
}

export function countActiveWounds(cfg) {
  let n = 0;
  for (const p of BODY_PARTS) {
    const part = cfg.health.parts[p.id];
    if (part.injury || part.bleeding || part.fracture || part.infected) n++;
  }
  return n;
}

export function partDamageRate(part, meta, cfg = null, partId = null) {
  if (!part.injury && !part.bleeding && !part.fracture) return 0;
  let rate = 0;
  const def = INJURY[part.injury];
  if (def) rate += def.rate * (meta.vital ?? 1);
  if (part.bleeding && !part.bandaged) {
    const bleedScale = part.bleedScale ?? 1;
    rate += (def?.bleedRate ?? 1 / 720) * bleedScale * (meta.bleedMult ?? 1) * (meta.vital ?? 1);
  }
  if (part.fracture) rate += 0.00015;
  if (part.infected) rate *= 1.55;
  if (part.bandaged && !part.bandageDirty) rate *= 0.25;
  else if (part.bandaged && part.bandageDirty) rate *= 0.55;
  if (cfg && partId) {
    const kind = part.injury === 'bite' ? 'bite' : 'scratch';
    rate *= protectionScale(cfg, partId, kind);
  }
  return rate;
}

export function pickBandageTarget(cfg) {
  let best = null;
  let bestRate = 0;
  for (const p of BODY_PARTS) {
    const part = cfg.health.parts[p.id];
    if (!part.injury && !part.bleeding) continue;
    if (part.bandaged && !part.bleeding && !part.bandageDirty) continue;
    const r = partDamageRate(part, p, cfg, p.id);
    if (r > bestRate) { bestRate = r; best = p.id; }
  }
  return best;
}

export function applyBandage(cfg, partId = null) {
  const id = partId || pickBandageTarget(cfg);
  if (!id) return { ok: false, reason: 'Nothing to bandage.' };
  const n = cfg.health.inventory.bandage ?? 0;
  if (n <= 0) return { ok: false, reason: 'No bandages.' };
  const part = cfg.health.parts[id];
  if (!part.injury && !part.bleeding) return { ok: false, reason: 'Part is healthy.' };
  cfg.health.inventory.bandage = n - 1;
  part.bandaged = true;
  part.bandageDirty = false;
  part.bleeding = false;
  return { ok: true, partId: id, label: pzPartLabel(id) };
}

function protectionScale(cfg, partId, injuryType) {
  const slot = cfg.character?.protection?.[partId];
  if (!slot) return 1;
  const pct = injuryType === 'bite' ? slot.bite : slot.scratch;
  return Math.max(0.25, 1 - pct / 100);
}

export function inflictWound(cfg, partId, type = 'laceration', opts = {}) {
  const part = cfg.health.parts[partId];
  if (!part) return false;
  const def = INJURY[type] || INJURY.laceration;
  part.injury = type in INJURY ? type : 'laceration';
  part.bleeding = opts.bleeding ?? def.bleed ?? false;
  part.bleedScale = opts.bleedScale ?? 1;
  part.bandaged = false;
  part.bandageDirty = false;
  if (opts.infected) part.infected = true;
  else if (def.infect && Math.random() < def.infect) part.infected = true;
  if (opts.fracture) part.fracture = true;
  return true;
}

export function getWalkMultiplier(cfg) {
  let m = 1;
  for (const p of BODY_PARTS) {
    if (!p.move) continue;
    const part = cfg.health.parts[p.id];
    if (part.fracture) m = Math.min(m, 0.42);
    else if (part.injury === 'deep' || (part.bleeding && part.injury !== 'glass_shard' && part.injury !== 'glass_cut')) {
      m = Math.min(m, 0.78);
    } else if (part.bleeding && (part.injury === 'glass_shard' || part.injury === 'glass_cut')) {
      m = Math.min(m, 0.94);
    }
    else if (part.injury) m = Math.min(m, 0.9);
  }
  if (cfg.health.overall < 35) m *= 0.85;
  return m;
}

export function updateHealth(cfg, dt) {
  if (!cfg.health?.enabled) return;
  let loss = 0;
  for (const p of BODY_PARTS) {
    loss += partDamageRate(cfg.health.parts[p.id], p, cfg, p.id) * dt;
  }
  cfg.health.overall = Math.max(0, Math.min(100, cfg.health.overall - loss * 100));
  if (cfg.health.overall <= 0 && !cfg.spawn?.deathPending) {
    cfg.spawn = { ...cfg.spawn, deathPending: true };
    return { died: true, cause: 'Blood loss and trauma' };
  }
  return { died: false };
}

export function partSegmentState(part) {
  if (part.bleeding && !part.bandaged) return 'st-bleed';
  if (part.infected) return 'st-infected';
  if (part.bandaged && part.bandageDirty) return 'st-dirty';
  if (part.bandaged) return 'st-bandaged';
  if (part.injury || part.fracture) return 'st-wound';
  return null;
}

export function partDetailRows(part) {
  const rows = [];
  if (part.infected) rows.push({ label: 'Infected', swatch: 'infected', cls: 'st-infected' });
  if (part.bleeding && !part.bandaged) rows.push({ label: 'Bleeding', swatch: 'bleed', cls: 'st-bleed' });
  if (part.injury) rows.push({ label: INJURY[part.injury]?.pz || 'Wound', swatch: 'wound', cls: 'st-wound' });
  if (part.fracture) rows.push({ label: 'Fracture', swatch: 'wound', cls: 'st-wound' });
  if (part.bandaged) {
    rows.push({
      label: part.bandageDirty ? 'Dirty bandage' : 'Bandaged',
      swatch: part.bandageDirty ? 'dirty' : 'bandaged',
      cls: part.bandageDirty ? 'st-dirty' : 'st-bandaged',
    });
  }
  if (rows.length) rows.push({ label: 'Minor pain', swatch: 'wound', cls: 'st-pain' });
  return rows;
}

function overallLines(cfg) {
  const o = cfg.health.overall;
  const wounds = countActiveWounds(cfg);
  const lines = [];
  if (wounds === 0 && o >= 99) return lines;
  if (o < 35) lines.push({ text: 'Critical damage', cls: 'bad' });
  else if (o < 70) lines.push({ text: 'Slight damage', cls: 'bad' });
  else if (o < 95) lines.push({ text: 'Slight damage', cls: 'bad' });
  let pain = 'Minor Pain';
  if (o < 50 || wounds > 3) pain = 'Moderate Pain';
  if (o < 25) pain = 'Severe Pain';
  if (wounds > 0 || o < 95) lines.push({ text: pain, cls: 'pain' });
  return lines;
}

export function createHealthUI(cfg, { onChange, dollPreview }) {
  const panel = document.getElementById('health-panel');
  const fab = document.getElementById('health-fab');
  const toast = document.getElementById('health-toast');
  const treatMenu = document.getElementById('pz-treat-menu');
  const invCount = document.getElementById('pz-bandage-count');
  let selected = 'r_hand';
  cfg.character._ehrSelected = cfg.character._ehrSelected || 'r-hand';
  let toastT = 0;
  let menuPart = selected;

  function say(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    toastT = 3;
  }

  function hideMenu() {
    treatMenu?.classList.add('hidden');
  }

  function showMenu(x, y, partId) {
    if (!treatMenu) return;
    menuPart = partId;
    treatMenu.classList.remove('hidden');
    const pad = 16;
    const mw = treatMenu.offsetWidth || 200;
    const mh = treatMenu.offsetHeight || 80;
    const left = Math.min(Math.max(pad, x), window.innerWidth - mw - pad);
    const top = Math.min(Math.max(pad, y), window.innerHeight - mh - pad);
    treatMenu.style.left = `${left}px`;
    treatMenu.style.top = `${top}px`;
  }

  fab?.addEventListener('click', () => {
    cfg.health.panelOpen = !cfg.health.panelOpen;
    render();
    onChange?.();
  });

  document.getElementById('pz-close')?.addEventListener('click', () => {
    cfg.health.panelOpen = false;
    hideMenu();
    render();
    onChange?.();
  });

  initDraggablePanel(panel, {
    storageId: 'health-ehr',
    handle: '.window-header',
    pinEl: document.getElementById('pz-pin'),
  });

  initCharacterTabs(cfg, {
    onChange,
    onToast: say,
    onTabChange: () => render(),
  });

  bindEhrAnatomy(cfg, {
    onSelect(ehrId, gameId) {
      cfg.character._ehrSelected = ehrId;
      selected = gameId;
      render();
    },
    onContextMenu(e, gameId) {
      showMenu(e.clientX, e.clientY, gameId);
    },
  });

  document.getElementById('ehr-blood-reset')?.addEventListener('click', () => {
    cfg.health.overall = Math.min(100, cfg.health.overall + 5);
    onChange?.();
    render();
  });

  panel?.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    showMenu(e.clientX, e.clientY, selected);
  });

  treatMenu?.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.action;
      if (action === 'bandage-best') {
        const r = applyBandage(cfg);
        say(r.ok ? `Bandaged ${r.label}.` : r.reason);
      } else if (action === 'bandage') {
        const r = applyBandage(cfg, menuPart);
        say(r.ok ? `Bandaged ${pzPartLabel(menuPart)}.` : r.reason);
      }
      hideMenu();
      onChange?.();
      render();
    });
  });

  document.addEventListener('click', (e) => {
    if (!treatMenu?.contains(e.target)) hideMenu();
  });

  function render() {
    if (!cfg.health) return;
    renderCharacterTabs(cfg);
    renderEhrVitals(cfg, cfg.character._ehrSelected || 'r-hand');
    const bandages = String(cfg.health.inventory.bandage ?? 0);
    if (invCount) invCount.textContent = bandages;
    const invHealth = document.getElementById('pz-bandage-count-health');
    if (invHealth) invHealth.textContent = bandages;
    panel?.classList.toggle('hidden', !cfg.health.panelOpen);
    if (fab) {
      const o = Math.round(cfg.health.overall ?? 100);
      fab.textContent = String(o);
      fab.classList.toggle('hurt', o < 70);
      fab.classList.toggle('critical', o < 35);
      fab.classList.toggle('panel-open', !!cfg.health.panelOpen);
      fab.hidden = !cfg.health.enabled;
    }
    if (cfg.health.panelOpen && cfg.character.activeTab === 'health') dollPreview?.render();
  }

  function tickToast(dt) {
    if (toastT <= 0) return;
    toastT -= dt;
    if (toastT <= 0) toast?.classList.remove('show');
  }

  return {
    toggle() {
      cfg.health.panelOpen = !cfg.health.panelOpen;
      render();
      onChange?.();
    },
    render,
    say,
    toast: say,
    tickToast,
  };
}