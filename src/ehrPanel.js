import { countActiveWounds, partDetailRows, partSegmentState, pzPartLabel } from './health.js';

export const EHR_TO_PART = {
  head: 'head',
  neck: 'neck',
  chest: 'torso',
  abs: 'torso',
  groin: 'torso',
  'l-shoulder': 'l_arm',
  'l-uparm': 'l_arm',
  'l-forearm': 'l_hand',
  'l-hand': 'l_hand',
  'r-shoulder': 'r_arm',
  'r-uparm': 'r_arm',
  'r-forearm': 'r_hand',
  'r-hand': 'r_hand',
  'l-thigh': 'l_leg',
  'l-shin': 'l_leg',
  'l-foot': 'l_leg',
  'r-thigh': 'r_leg',
  'r-shin': 'r_leg',
  'r-foot': 'r_leg',
};

export const EHR_LABELS = {
  head: 'Head / Cranium',
  neck: 'Neck',
  chest: 'Upper Torso',
  abs: 'Abdomen',
  groin: 'Groin & Pelvis',
  'l-shoulder': 'Left Shoulder',
  'l-uparm': 'Left Upper Arm',
  'l-forearm': 'Left Forearm',
  'l-hand': 'Left Hand',
  'r-shoulder': 'Right Shoulder',
  'r-uparm': 'Right Upper Arm',
  'r-forearm': 'Right Forearm',
  'r-hand': 'Right Hand',
  'l-thigh': 'Left Thigh',
  'l-shin': 'Left Shin',
  'l-foot': 'Left Foot',
  'r-thigh': 'Right Thigh',
  'r-shin': 'Right Shin',
  'r-foot': 'Right Foot',
};

const AFFLICTION_COLOR = {
  'st-infected': '#b333b3',
  'st-bleed': '#ff1a1a',
  'st-wound': '#ff3333',
  'st-dirty': '#a0a020',
  'st-bandaged': '#3ca93c',
  'st-pain': '#e37d22',
  'st-ok': '#8c5050',
};

function partHurt(part) {
  return !!(part?.injury || part?.bleeding || part?.fracture || part?.infected);
}

export function ehrPartToGame(ehrId) {
  return EHR_TO_PART[ehrId] || 'torso';
}

export function bindEhrAnatomy(cfg, { onSelect, onContextMenu }) {
  document.querySelectorAll('#health-panel .anatomy-part').forEach((el) => {
    const ehrId = el.id.replace(/^part-/, '');
    el.addEventListener('click', () => onSelect(ehrId, ehrPartToGame(ehrId)));
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      onSelect(ehrId, ehrPartToGame(ehrId));
      onContextMenu(e, ehrPartToGame(ehrId));
    });
  });
  document.getElementById('conditions-container')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-dismiss-cond]');
    if (!row) return;
    row.remove();
    renderEhrVitals(cfg, cfg.character._ehrSelected || 'r-hand');
  });
}

export function renderEhrVitals(cfg, selectedEhr) {
  const o = Math.round(cfg.health.overall);
  const blood = document.getElementById('blood-gauge');
  const bloodTxt = document.getElementById('blood-text');
  const body = document.getElementById('body-gauge');
  const bodyLbl = document.getElementById('body-pct-label');
  if (blood) blood.style.width = `${o}%`;
  if (bloodTxt) bloodTxt.textContent = `${o}%`;
  if (body) body.style.width = `${o}%`;
  if (bodyLbl) {
    bodyLbl.textContent = `${o}%`;
    bodyLbl.className = `bar-percentage${o >= 70 ? ' green' : ''}`;
  }
  const vol = Math.round(5000 * o / 100);
  const volEl = document.getElementById('volume-readout');
  if (volEl) volEl.textContent = `${vol}mL / 5000mL`;

  const wounds = countActiveWounds(cfg);
  const condEl = document.getElementById('conditions-count');
  if (condEl) condEl.textContent = String(Math.max(wounds, document.querySelectorAll('#conditions-container .med-condition-row').length));

  const healing = document.querySelector('#health-panel .healing-state');
  if (healing) healing.textContent = wounds > 0 ? 'Healing: Active' : 'Healing: Stable';

  document.querySelectorAll('#health-panel .anatomy-part').forEach((el) => {
    const ehrId = el.id.replace(/^part-/, '');
    const gameId = ehrPartToGame(ehrId);
    const part = cfg.health.parts[gameId];
    el.classList.toggle('injured', partHurt(part));
    el.classList.toggle('selected', ehrId === selectedEhr);
  });

  const label = document.getElementById('selected-label');
  if (label) {
    label.textContent = `Selected: ${EHR_LABELS[selectedEhr] || selectedEhr}`;
    label.style.color = '#68bdff';
  }

  const list = document.getElementById('injury-list');
  if (list) {
    list.replaceChildren();
    const gameId = ehrPartToGame(selectedEhr);
    const part = cfg.health.parts[gameId];
    const rows = partDetailRows(part);
    if (!rows.length) {
      const div = document.createElement('div');
      div.className = 'reported-affliction';
      div.style.color = AFFLICTION_COLOR['st-ok'];
      div.textContent = '▪ No injuries';
      list.appendChild(div);
    } else {
      for (const row of rows) {
        const div = document.createElement('div');
        div.className = 'reported-affliction';
        div.style.color = AFFLICTION_COLOR[row.cls] || '#df9e9e';
        div.textContent = `▪ ${row.label}`;
        list.appendChild(div);
      }
    }
  }

  renderConditions(cfg);
}

function renderConditions(cfg) {
  const box = document.getElementById('conditions-container');
  if (!box) return;
  if (box.querySelector('[data-dismiss-cond]')) return;
  box.replaceChildren();
  const rows = [];
  if (cfg.health.overall < 90) {
    rows.push({ id: 'systemic', title: 'Systemic Illness', sev: cfg.health.overall < 50 ? 'Severe' : 'Moderate', pct: `${Math.round(100 - cfg.health.overall)}%` });
  }
  let infected = 0;
  for (const id of Object.keys(cfg.health.parts)) {
    if (cfg.health.parts[id].infected) infected++;
  }
  if (infected > 0) {
    rows.push({ id: 'wound', title: 'Unknown Wound Illness', sev: '???', pct: '??%' });
  }
  if (!rows.length) {
    box.innerHTML = '<div class="inactive-label" style="padding:8px 0">No active conditions found. Patient is stable.</div>';
    return;
  }
  for (const r of rows) {
    const div = document.createElement('div');
    div.className = 'med-condition-row';
    div.dataset.dismissCond = r.id;
    div.innerHTML = `<span class="condition-avatar">❓</span>
      <div class="condition-desc">
        <span class="condition-title">${r.title}</span>
        <span class="condition-stats">Severity: ${r.sev}</span>
        <span class="condition-stats">${r.pct}</span>
      </div>`;
    box.appendChild(div);
  }
}

export function renderHealthSubTab(cfg) {
  const set = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.textContent = v;
  };
  set('health-tab-overall', `${Math.round(cfg.health.overall)}%`);
  set('health-tab-wounds', String(countActiveWounds(cfg)));
  const n = String(cfg.health.inventory.bandage ?? 0);
  set('pz-bandage-count', n);
  set('pz-bandage-count-health', n);
}