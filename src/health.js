/** PZ-inspired local health MVP + UI */

export const BODY_PARTS = [
  { id: 'head', label: 'Head', svg: 'head', vital: 1.2 },
  { id: 'neck', label: 'Neck', svg: 'neck', vital: 3.5, bleedMult: 3 },
  { id: 'torso', label: 'Torso', svg: 'torso', vital: 1 },
  { id: 'l_arm', label: 'L. arm', svg: 'l_arm', vital: 0.85 },
  { id: 'r_arm', label: 'R. arm', svg: 'r_arm', vital: 0.85 },
  { id: 'l_hand', label: 'L. hand', svg: 'l_hand', vital: 0.7 },
  { id: 'r_hand', label: 'R. hand', svg: 'r_hand', vital: 0.7 },
  { id: 'l_leg', label: 'L. leg', svg: 'l_leg', vital: 1, move: true },
  { id: 'r_leg', label: 'R. leg', svg: 'r_leg', vital: 1, move: true },
];

const INJURY = {
  scratch: { label: 'Scratch', rate: 0.018, bleed: false },
  laceration: { label: 'Laceration', rate: 0.065, bleed: true, bleedRate: 0.14 },
  bite: { label: 'Bite', rate: 0.09, bleed: true, bleedRate: 0.09, infect: 0.35 },
  deep: { label: 'Deep wound', rate: 0.11, bleed: true, bleedRate: 0.22 },
};

function emptyPart() {
  return { injury: null, bleeding: false, bandaged: false, bandageDirty: false, infected: false, fracture: false };
}

export function defaultHealthParts() {
  const parts = {};
  for (const p of BODY_PARTS) parts[p.id] = emptyPart();
  return parts;
}

export function partMeta(id) {
  return BODY_PARTS.find((p) => p.id === id) || BODY_PARTS[2];
}

export function ensureHealthConfig(cfg) {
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
    if (r > bestRate) { bestRate = r; best = p.id; }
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
    loss += partDamageRate(cfg.health.parts[p.id], p) * dt;
  }
  cfg.health.overall = Math.max(0, Math.min(100, cfg.health.overall - loss * 100));
}

function partSummary(part) {
  const bits = [];
  if (!part.injury && !part.fracture && !part.bleeding) return 'Healthy';
  if (part.injury) bits.push(INJURY[part.injury]?.label || part.injury);
  if (part.fracture) bits.push('Fracture');
  if (part.bleeding) bits.push('Bleeding');
  if (part.infected) bits.push('Infected');
  if (part.bandaged) bits.push(part.bandageDirty ? 'Dirty bandage' : 'Bandaged');
  return bits.join(' · ');
}

export function createHealthUI(cfg, { onChange }) {
  const panel = document.getElementById('health-panel');
  const fab = document.getElementById('health-fab');
  const toast = document.getElementById('health-toast');
  const bar = document.getElementById('health-bar-fill');
  const barText = document.getElementById('health-bar-text');
  const inv = document.getElementById('health-inventory');
  const woundBadge = document.getElementById('health-wound-count');
  const list = document.getElementById('health-part-list');
  const detail = document.getElementById('health-detail');
  let selected = 'torso';
  let toastT = 0;

  function say(msg) {
    if (toast) {
      toast.textContent = msg;
      toast.classList.add('show');
      toastT = 3.2;
    }
  }

  function bindSilhouette() {
    document.querySelectorAll('#health-silhouette [data-part]').forEach((el) => {
      el.addEventListener('click', () => {
        selected = el.dataset.part;
        render();
      });
    });
  }
  bindSilhouette();

  if (fab) {
    fab.addEventListener('click', () => {
      cfg.health.panelOpen = !cfg.health.panelOpen;
      render();
      onChange?.();
    });
  }

  document.getElementById('health-bandage-btn')?.addEventListener('click', () => {
    let r = applyBandage(cfg, selected);
    if (!r.ok) r = applyBandage(cfg);
    say(r.ok ? `Bandaged ${r.label}.` : r.reason);
    onChange?.();
    render();
  });

  document.getElementById('health-treat-selected')?.addEventListener('click', () => {
    const r = applyBandage(cfg, selected);
    say(r.ok ? `Bandaged ${r.label}.` : r.reason);
    onChange?.();
    render();
  });

  if (inv) {
    inv.addEventListener('dblclick', () => {
      const r = applyBandage(cfg);
      say(r.ok ? `Bandaged ${r.label} (priority).` : r.reason);
      onChange?.();
      render();
    });
  }

  function render() {
    if (!cfg.health) return;
    const o = cfg.health.overall;
    const wounds = countActiveWounds(cfg);
    if (bar) {
      bar.style.width = `${o}%`;
      bar.classList.toggle('critical', o < 35);
    }
    if (barText) barText.textContent = `${o.toFixed(0)}%`;
    if (fab) {
      fab.textContent = `${o.toFixed(0)}`;
      fab.classList.toggle('hurt', wounds > 0 || o < 99);
      fab.classList.toggle('critical', o < 35);
    }
    if (woundBadge) woundBadge.textContent = wounds ? `${wounds} wound${wounds > 1 ? 's' : ''}` : 'OK';
    if (inv) {
      inv.querySelector('.inv-count').textContent = cfg.health.inventory.bandage ?? 0;
    }

    document.querySelectorAll('#health-silhouette [data-part]').forEach((el) => {
      const id = el.dataset.part;
      const part = cfg.health.parts[id];
      const rate = partDamageRate(part, partMeta(id));
      el.classList.toggle('selected', id === selected);
      el.classList.toggle('hurt', !!(part.injury || part.bleeding || part.fracture));
      el.classList.toggle('bad', rate > 0.12);
      el.classList.toggle('bandaged', part.bandaged);
    });

    if (list) {
      list.replaceChildren();
      for (const p of BODY_PARTS) {
        const part = cfg.health.parts[p.id];
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'health-row';
        if (p.id === selected) row.classList.add('selected');
        const status = partSummary(part);
        row.innerHTML = `<span class="name">${p.label}</span><span class="status">${status}</span>`;
        row.addEventListener('click', () => { selected = p.id; render(); });
        list.appendChild(row);
      }
    }

    if (detail) {
      const p = partMeta(selected);
      const part = cfg.health.parts[selected];
      detail.innerHTML = `<h3>${p.label}</h3><p>${partSummary(part)}</p>`
        + `<p class="meta">Loss ${partDamageRate(part, p).toFixed(3)}/s · Double-click bandages for worst part</p>`;
    }

    panel?.classList.toggle('hidden', !cfg.health.panelOpen);
    fab?.classList.toggle('panel-open', !!cfg.health.panelOpen);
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