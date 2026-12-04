import { BODY_PARTS, countActiveWounds, pzPartLabel } from './health.js';
import { defaultSkills, renderSkillsTree, bindSkillsTree, gainSkillXP, SKILL_DEFS, fitSkillsViewport } from './skillsTree.js';
import { renderEhrVitals, renderHealthSubTab } from './ehrPanel.js';

const PROTECTION_ITEMS = [
  { name: 'None', bite: 0, scratch: 0, bullet: 0 },
  { name: 'Denim jacket', bite: 10, scratch: 25, bullet: 5 },
  { name: 'Leather jacket', bite: 20, scratch: 35, bullet: 10 },
  { name: 'Military vest', bite: 35, scratch: 50, bullet: 40 },
];

const TABS = ['vitals', 'patient', 'skills', 'health', 'protection', 'temperature'];

/** Display unit; simulation stays Celsius. Settings UI can set `character.temperatureUnit` to `'C'`. */
export function getTemperatureUnit(cfg) {
  return cfg.character?.temperatureUnit === 'C' ? 'C' : 'F';
}

export function formatTemperature(celsius, cfg, digits = 1) {
  const unit = getTemperatureUnit(cfg);
  if (unit === 'C') return `${celsius.toFixed(digits)}°C`;
  return `${(celsius * (9 / 5) + 32).toFixed(digits)}°F`;
}

const TAB_HEADERS = {
  vitals: {
    title: 'EHR MEDICAL STATUS',
    meta: (cfg) => `[${cfg.character.bloodType || 'O+'}]`,
    metaClass: 'blood-type',
  },
  patient: {
    title: 'PATIENT INFORMATION',
    meta: (cfg) => `${cfg.character.profession} · LVL ${cfg.character.professionLevel}`,
    metaClass: 'header-meta',
  },
  skills: {
    title: 'SKILLS & PROGRESSION',
    meta: (cfg) => `${cfg.character.skillPoints} SP · ${cfg.character.globalXP.toLocaleString()} XP`,
    metaClass: 'header-meta header-meta-skills',
  },
  health: {
    title: 'CARDIOLOGY & HEALTH',
    meta: (cfg) => `INTEGRITY ${Math.round(cfg.health.overall)}% · ${countActiveWounds(cfg)} WOUNDS`,
    metaClass: 'header-meta',
  },
  protection: {
    title: 'PROTECTION & ARMOR',
    meta: (cfg) => {
      const slots = cfg.character.protection;
      let sum = 0;
      let n = 0;
      for (const p of BODY_PARTS) {
        const s = slots[p.id];
        if (s) {
          sum += (s.bite + s.scratch) / 2;
          n++;
        }
      }
      const avg = n ? Math.round(sum / n) : 0;
      return `AVG COVERAGE ${avg}%`;
    },
    metaClass: 'header-meta',
  },
  temperature: {
    title: 'BODY TEMPERATURE',
    meta: (cfg) => {
      const t = cfg.character.temperature;
      return `${formatTemperature(t.bodyC, cfg)} · WET ${Math.round(t.wetness)}%`;
    },
    metaClass: 'header-meta',
  },
};

export function renderEhrHeader(cfg) {
  const tab = cfg.character.activeTab;
  const def = TAB_HEADERS[tab] || TAB_HEADERS.vitals;
  const titleEl = document.getElementById('ehr-header-title');
  const metaEl = document.getElementById('ehr-header-meta');
  if (titleEl) titleEl.textContent = def.title;
  if (metaEl) {
    metaEl.textContent = def.meta(cfg);
    metaEl.className = def.metaClass;
  }
  const panel = document.getElementById('health-panel');
  if (panel) panel.setAttribute('aria-label', def.title);
}

export function defaultProtection() {
  const slots = {};
  for (const p of BODY_PARTS) {
    slots[p.id] = { itemIndex: 0, bite: 0, scratch: 0, bullet: 0 };
  }
  slots.torso.itemIndex = 2;
  slots.torso.bite = 20;
  slots.torso.scratch = 35;
  slots.torso.bullet = 10;
  return slots;
}

export function ensureCharacterConfig(cfg) {
  if (!cfg.character) {
    cfg.character = {
      activeTab: 'vitals',
      bloodType: 'O+',
      name: 'Survivor',
      profession: 'Survivalist',
      professionLevel: 0,
      professionXP: 1.5,
      traits: ['Resilient', 'Organized'],
      weightKg: 78,
      skillPoints: 0,
      globalXP: 7845,
      skills: defaultSkills(),
      protection: defaultProtection(),
      temperatureUnit: 'F',
      temperature: { bodyC: 36.8, ambientC: 21, wetness: 0, wind: 0 },
      stats: { hoursSurvived: 0, zombieKills: 0, distanceKm: 0 },
    };
  }
  if (!cfg.character.skills) cfg.character.skills = defaultSkills();
  if (!cfg.character.protection) cfg.character.protection = defaultProtection();
  if (!cfg.character.temperatureUnit) cfg.character.temperatureUnit = 'F';
  if (!cfg.character.temperature) cfg.character.temperature = { bodyC: 36.8, ambientC: 21, wetness: 0, wind: 0 };
  if (!cfg.character.stats) cfg.character.stats = { hoursSurvived: 0, zombieKills: 0, distanceKm: 0 };
  if (!cfg.character.bloodType) cfg.character.bloodType = 'O+';
  if (cfg.character.activeTab === 'info') cfg.character.activeTab = 'patient';
  if (cfg.character.activeTab === 'temp') cfg.character.activeTab = 'temperature';
  if (!TABS.includes(cfg.character.activeTab)) cfg.character.activeTab = 'vitals';
  for (const id of SKILL_DEFS.map((d) => d.id)) {
    if (!cfg.character.skills[id]) cfg.character.skills[id] = { level: 0, xp: 0 };
  }
}

export function setCharacterTab(cfg, tab) {
  if (!TABS.includes(tab)) return;
  cfg.character.activeTab = tab;
}

export function getProtectionSummary(cfg, partId) {
  const slot = cfg.character.protection[partId];
  if (!slot) return PROTECTION_ITEMS[0];
  return PROTECTION_ITEMS[slot.itemIndex] || PROTECTION_ITEMS[0];
}

export function cycleProtectionItem(cfg, partId) {
  const slot = cfg.character.protection[partId];
  if (!slot) return;
  slot.itemIndex = (slot.itemIndex + 1) % PROTECTION_ITEMS.length;
  const item = PROTECTION_ITEMS[slot.itemIndex];
  slot.bite = item.bite;
  slot.scratch = item.scratch;
  slot.bullet = item.bullet;
}

export function tickCharacterSystems(cfg, dt, { running, inFog }) {
  const ch = cfg.character;
  const t = ch.temperature;
  t.ambientC = inFog ? 16.5 : 21;
  if (inFog) t.wetness = Math.min(100, t.wetness + dt * 4);
  else t.wetness = Math.max(0, t.wetness - dt * 1.2);
  const target = t.ambientC + (100 - t.wetness) * 0.04 - t.wetness * 0.06;
  t.bodyC += (target - t.bodyC) * Math.min(1, dt * 0.08);
  ch.stats.hoursSurvived += dt / 3600;
  if (running) {
    if (!ch._runXp) ch._runXp = 0;
    ch._runXp += dt;
    while (ch._runXp >= 2.5) {
      ch._runXp -= 2.5;
      gainSkillXP(cfg, 'sprinting', 1);
      gainSkillXP(cfg, 'fitness', 1);
    }
  }
}

export function fitHealthPanelContent() {
  fitSkillsViewport();
}

let _panelFitTimer;
function schedulePanelFit() {
  clearTimeout(_panelFitTimer);
  _panelFitTimer = setTimeout(() => {
    requestAnimationFrame(fitHealthPanelContent);
  }, 32);
}

export function initCharacterTabs(cfg, { onChange, onToast, onTabChange }) {
  const skillsRoot = document.getElementById('skills-tree-root');
  if (skillsRoot) bindSkillsTree(skillsRoot, cfg, { onChange, onToast });

  document.querySelectorAll('#health-panel .tab-btn').forEach((tab) => {
    tab.addEventListener('click', () => {
      setCharacterTab(cfg, tab.dataset.tab);
      renderCharacterTabs(cfg);
      onTabChange?.();
      onChange?.();
    });
  });

  document.getElementById('pz-protection-list')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cycle-part]');
    if (!btn) return;
    cycleProtectionItem(cfg, btn.dataset.cyclePart);
    renderProtectionTab(cfg);
    onChange?.();
  });

  document.getElementById('btn-dry-off')?.addEventListener('click', () => {
    cfg.character.temperature.wetness = Math.max(0, cfg.character.temperature.wetness - 35);
    cfg.character.temperature.bodyC += 0.3;
    onToast?.('Dried off — body heat recovering.');
    renderTemperatureTab(cfg);
    onChange?.();
  });

  document.getElementById('btn-warm-up')?.addEventListener('click', () => {
    cfg.character.temperature.bodyC = Math.min(39.5, cfg.character.temperature.bodyC + 0.8);
    onToast?.('Warmed up near heat source.');
    renderTemperatureTab(cfg);
    onChange?.();
  });

  syncTabUI(cfg);
  schedulePanelFit();
  window.addEventListener('resize', schedulePanelFit);
}

export function syncTabUI(cfg) {
  const tab = cfg.character.activeTab;
  document.querySelectorAll('#health-panel .tab-btn').forEach((el) => {
    el.classList.toggle('active', el.dataset.tab === tab);
  });
  document.querySelectorAll('#health-panel .tab-content').forEach((el) => {
    el.classList.toggle('active', el.dataset.pane === tab);
  });
  renderEhrHeader(cfg);
  schedulePanelFit();
}

export function renderInfoTab(cfg) {
  const ch = cfg.character;
  const set = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  set('info-name', ch.name);
  set('info-profession', ch.profession);
  set('info-weight', `${ch.weightKg} kg`);
  set('info-traits', ch.traits.join(', '));
  set('info-hours', ch.stats.hoursSurvived.toFixed(1));
  set('info-kills', String(ch.stats.zombieKills));
  set('info-distance', ch.stats.distanceKm.toFixed(2));
  set('info-health', `${Math.round(cfg.health.overall)}%`);
  set('info-wounds', String(countActiveWounds(cfg)));
  set('info-skillpts', String(ch.skillPoints));
}

export function renderProtectionTab(cfg) {
  const list = document.getElementById('pz-protection-list');
  if (!list) return;
  list.replaceChildren();
  for (const p of BODY_PARTS) {
    const slot = cfg.character.protection[p.id];
    const item = PROTECTION_ITEMS[slot?.itemIndex ?? 0];
    const li = document.createElement('li');
    li.innerHTML = `<span class="prot-part">${pzPartLabel(p.id)}</span>
      <span class="prot-item">${item.name}</span>
      <span class="prot-stats">B${slot?.bite ?? 0}% S${slot?.scratch ?? 0}%</span>
      <button type="button" data-cycle-part="${p.id}" title="Cycle clothing">⇄</button>`;
    list.appendChild(li);
  }
}

function tempStatus(bodyC, wet) {
  if (bodyC < 34.5) return { label: 'Hypothermia risk', cls: 'bad' };
  if (bodyC > 38.5) return { label: 'Hyperthermia', cls: 'bad' };
  if (wet > 60) return { label: 'Soaked — losing heat', cls: 'warn' };
  if (wet > 25) return { label: 'Damp', cls: 'warn' };
  return { label: 'Comfortable', cls: 'ok' };
}

export function renderTemperatureTab(cfg) {
  const t = cfg.character.temperature;
  const st = tempStatus(t.bodyC, t.wetness);
  const set = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  const setBar = (id, pct) => {
    const el = document.getElementById(id);
    if (el) el.style.width = `${Math.max(0, Math.min(100, pct))}%`;
  };
  set('temp-body', formatTemperature(t.bodyC, cfg));
  set('temp-ambient', formatTemperature(t.ambientC, cfg));
  set('temp-wet', `${Math.round(t.wetness)}%`);
  set('temp-status', st.label);
  const statusEl = document.getElementById('temp-status');
  if (statusEl) statusEl.className = `temp-status ${st.cls}`;
  setBar('temp-body-bar', ((t.bodyC - 32) / 8) * 100);
  setBar('temp-wet-bar', t.wetness);
}

export function renderCharacterTabs(cfg) {
  syncTabUI(cfg);
  renderInfoTab(cfg);
  renderSkillsTree(cfg);
  renderProtectionTab(cfg);
  renderTemperatureTab(cfg);
  renderEhrVitals(cfg, cfg.character._ehrSelected || 'r-hand');
  renderHealthSubTab(cfg);
  renderEhrHeader(cfg);
  schedulePanelFit();
}

export { gainSkillXP, renderSkillsTree };