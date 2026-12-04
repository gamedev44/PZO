/** PZ-inspired local health MVP (17-part lite, bandage priority, bleed / infection). */

export const BODY_PARTS = [
  { id: 'head', label: 'Head', row: 0, col: 1, vital: 1.2 },
  { id: 'neck', label: 'Neck', row: 1, col: 1, vital: 3.5, bleedMult: 3 },
  { id: 'torso', label: 'Torso', row: 2, col: 1, vital: 1 },
  { id: 'l_arm', label: 'L. upper arm', row: 2, col: 0, vital: 0.85 },
  { id: 'r_arm', label: 'R. upper arm', row: 2, col: 2, vital: 0.85 },
  { id: 'l_hand', label: 'L. hand', row: 3, col: 0, vital: 0.7 },
  { id: 'r_hand', label: 'R. hand', row: 3, col: 2, vital: 0.7 },
  { id: 'l_leg', label: 'L. leg', row: 4, col: 0, vital: 1, move: true },
  { id: 'r_leg', label: 'R. leg', row: 4, col: 2, vital: 1, move: true },
];

const INJURY = {
  scratch: { label: 'Scratch', rate: 0.018, bleed: false },
  laceration: { label: 'Laceration', rate: 0.065, bleed: true, bleedRate: 0.14 },
  bite: { label: 'Bite', rate: 0.09, bleed: true, bleedRate: 0.09, infect: 0.35 },
  deep: { label: 'Deep wound', rate: 0.11, bleed: true, bleedRate: 0.22 },
};

function emptyPart() {
  return {
    injury: null,
    bleeding: false,
    bandaged: false,
    bandageDirty: false,
    infected: false,
    fracture: false,
  };
}

export function defaultHealthParts() {
  const parts = {};
  for (const p of BODY_PARTS) parts[p.id] = emptyPart();
  return parts;
}

function partMeta(id) {
  return BODY_PARTS.find((p) => p.id === id) || BODY_PARTS[2];
}

export function ensureHealthConfig(cfg) {
  if (!cfg.health) {
    cfg.health = {
      enabled: true,
      panelOpen: false,
      overall: 100,
      inventory: { bandage: 8 },
      parts: defaultHealthParts(),
    };
  }
  if (!cfg.health.parts) cfg.health.parts = defaultHealthParts();
  for (const p of BODY_PARTS) {
    if (!cfg.health.parts[p.id]) cfg.health.parts[p.id] = emptyPart();
  }
  if (!cfg.health.inventory) cfg.health.inventory = { bandage: 8 };
}

export function partDamageRate(part, meta) {
  if (!part.injury && !part.bleeding && !part.fracture) return 0;
  let rate = 0;
  const def = INJURY[part.injury];
  if (def) rate += def.rate * (meta.vital ?? 1);
  if (part.bleeding && !part.bandaged) {
    const br = def?.bleedRate ?? 0.12;
    rate += br * (meta.bleedMult ?? 1) * (meta.vital ?? 1);
  }
  if (part.fracture) rate += 0.04;
  if (part.infected) rate *= 1.55;
  if (part.bandaged && !part.bandageDirty) rate *= 0.25;
  else if (part.bandaged && part.bandageDirty) rate *= 0.55;
  return rate;
}

export function pickBandageTarget(cfg) {
  let best = null;
  let bestRate = 0;
  for (const p of BODY_PARTS) {
    const part = cfg.health.parts[p.id];
    if (!part.injury && !part.bleeding) continue;
    if (part.bandaged && !part.bleeding && !part.bandageDirty) continue;
    const r = partDamageRate(part, p);
    if (r > bestRate) {
      bestRate = r;
      best = p.id;
    }
  }
  return best;
}

export function applyBandage(cfg, partId = null) {
  const id = partId || pickBandageTarget(cfg);
  if (!id) return { ok: false, reason: 'Nothing needs a bandage.' };
  const n = cfg.health.inventory.bandage ?? 0;
  if (n <= 0) return { ok: false, reason: 'No bandages left.' };
  const part = cfg.health.parts[id];
  if (!part.injury && !part.bleeding) return { ok: false, reason: 'That part is fine.' };
  cfg.health.inventory.bandage = n - 1;
  part.bandaged = true;
  part.bandageDirty = false;
  part.bleeding = false;
  return { ok: true, partId: id, label: partMeta(id).label };
}

export function inflictWound(cfg, partId, type = 'laceration', opts = {}) {
  const part = cfg.health.parts[partId];
  if (!part) return false;
  const def = INJURY[type] || INJURY.laceration;
  part.injury = type in INJURY ? type : 'laceration';
  part.bleeding = opts.bleeding ?? def.bleed ?? false;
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
    else if (part.injury === 'deep' || part.bleeding) m = Math.min(m, 0.78);
    else if (part.injury) m = Math.min(m, 0.9);
  }
  if (cfg.health.overall < 35) m *= 0.85;
  return m;
}

export function updateHealth(cfg, dt) {
  if (!cfg.health?.enabled) return;
  let loss = 0;
  for (const p of BODY_PARTS) {
    const part = cfg.health.parts[p.id];
    loss += partDamageRate(part, p) * dt;
  }
  cfg.health.overall = Math.max(0, Math.min(100, cfg.health.overall - loss * 100));
}

export function createHealthUI(cfg, { onChange }) {
  const panel = document.getElementById('health-panel');
  const bar = document.getElementById('health-bar-fill');
  const barText = document.getElementById('health-bar-text');
  const inv = document.getElementById('health-inventory');
  const log = document.getElementById('health-log');
  const map = document.getElementById('health-body-map');
  const btnBandage = document.getElementById('health-bandage-btn');
  let selected = 'torso';

  function say(msg) {
    if (!log) return;
    log.textContent = msg;
  }

  function renderPartButtons() {
    if (!map) return;
    map.replaceChildren();
    for (const p of BODY_PARTS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'health-part';
      b.dataset.part = p.id;
      b.style.gridRow = p.row + 1;
      b.style.gridColumn = p.col + 1;
      b.textContent = p.label.split(' ').pop();
      b.title = p.label;
      b.addEventListener('click', () => {
        selected = p.id;
        render();
      });
      map.appendChild(b);
    }
  }

  function partSummary(id) {
    const part = cfg.health.parts[id];
    const bits = [];
    if (!part.injury && !part.fracture && !part.bleeding) return 'Healthy';
    if (part.injury) bits.push(INJURY[part.injury]?.label || part.injury);
    if (part.fracture) bits.push('Fracture');
    if (part.bleeding) bits.push('Bleeding');
    if (part.infected) bits.push('Infected');
    if (part.bandaged) bits.push(part.bandageDirty ? 'Dirty bandage' : 'Bandaged');
    return bits.join(' · ');
  }

  function render() {
    if (!cfg.health) return;
    const o = cfg.health.overall;
    if (bar) bar.style.width = `${o}%`;
    if (barText) barText.textContent = `${o.toFixed(0)}%`;
    if (inv) {
      inv.textContent = `Bandages: ${cfg.health.inventory.bandage ?? 0}`;
      inv.ondblclick = () => {
        const r = applyBandage(cfg);
        say(r.ok ? `Bandaged ${r.label}.` : r.reason);
        onChange?.();
        render();
      };
    }
    if (map) {
      for (const el of map.querySelectorAll('.health-part')) {
        const id = el.dataset.part;
        const part = cfg.health.parts[id];
        const rate = partDamageRate(part, partMeta(id));
        el.classList.toggle('selected', id === selected);
        el.classList.toggle('hurt', !!(part.injury || part.bleeding || part.fracture));
        el.classList.toggle('bad', rate > 0.15);
        el.classList.toggle('bandaged', part.bandaged);
      }
    }
    const detail = document.getElementById('health-detail');
    if (detail) {
      const p = partMeta(selected);
      const part = cfg.health.parts[selected];
      const rate = partDamageRate(part, p);
      detail.innerHTML = `<strong>${p.label}</strong><br>${partSummary(selected)}<br>`
        + `<span class="dim">Damage rate: ${rate.toFixed(3)}/s</span>`;
    }
    panel?.classList.toggle('hidden', !cfg.health.panelOpen);
  }

  renderPartButtons();
  if (btnBandage) {
    btnBandage.addEventListener('click', () => {
      let r = applyBandage(cfg, selected);
      if (!r.ok) r = applyBandage(cfg);
      say(r.ok ? `Bandaged ${r.label}${r.partId === selected ? '' : ' (auto priority)'}.` : r.reason);
      onChange?.();
      render();
    });
  }

  document.getElementById('health-treat-selected')?.addEventListener('click', () => {
    const r = applyBandage(cfg, selected);
    say(r.ok ? `Bandaged ${r.label}.` : r.reason);
    onChange?.();
    render();
  });

  return {
    toggle() {
      cfg.health.panelOpen = !cfg.health.panelOpen;
      render();
      onChange?.();
    },
    render,
    say,
  };
}