import { CONFIG, loadSavedConfig, saveConfig } from './config.js';
import { defaultHealthParts } from './health.js';
import { resetWorldForNewGame, ensureMetaConfig } from './metaProgression.js';
import {
  PROFESSIONS, TRAITS, getProfession, traitPointsRemaining, canBeginSpawn, buildCharacterFromDraft,
} from './spawnData.js';
import { LEVELS, defaultLevelId, levelPlayHref, ensureWorldLevel } from './levels.js';
import { ensureDevQuickStart, shouldSkipStartup } from './devQuickStart.js';

const $ = (id) => document.getElementById(id);

const draft = {
  professionId: 'unemployed',
  traitIds: [],
  name: '',
  playerModel: 'soldier',
  levelId: defaultLevelId(),
};

function syncSpawnMode() {
  const params = new URLSearchParams(window.location.search);
  ensureMetaConfig(CONFIG);
  if (params.get('new') === '1') {
    resetWorldForNewGame(CONFIG);
    saveConfig();
    return;
  }
  if (params.get('continue') === '1' || CONFIG.spawn?.worldContinues) {
    CONFIG.spawn = { ...CONFIG.spawn, ready: false, worldContinues: true };
    delete CONFIG.character;
    delete CONFIG.health;
    saveConfig();
  }
}

function renderProfessions() {
  const root = $('prof-list');
  if (!root) return;
  root.replaceChildren();
  for (const p of PROFESSIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `prof-btn${p.id === draft.professionId ? ' active' : ''}`;
    btn.dataset.id = p.id;
    const pts = p.traitPoints > 0 ? `+${p.traitPoints} trait pts` : p.traitPoints < 0 ? `${p.traitPoints} trait pts` : '0 trait pts';
    btn.innerHTML = `<strong>${p.name}</strong><br><span style="color:#8a6868;font-size:10px">${p.blurb} · ${pts}</span>`;
    btn.addEventListener('click', () => {
      draft.professionId = p.id;
      draft.traitIds = [];
      renderAll();
    });
    root.appendChild(btn);
  }
}

function traitCostLabel(t) {
  if (t.pointDelta < 0) return `${t.pointDelta}`;
  return `+${t.pointDelta}`;
}

function renderTraits() {
  const avail = $('trait-available');
  const chosen = $('trait-chosen');
  if (!avail || !chosen) return;
  avail.replaceChildren();
  chosen.replaceChildren();

  const selected = new Set(draft.traitIds);
  for (const t of TRAITS) {
    if (selected.has(t.id)) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `trait-btn${t.pointDelta < 0 ? ' positive' : ' negative'}`;
    btn.innerHTML = `${t.name} <span class="cost">${traitCostLabel(t)}</span><br><span style="font-size:9px;color:#7a5858">${t.blurb}</span>`;
    btn.addEventListener('click', () => {
      draft.traitIds.push(t.id);
      renderAll();
    });
    avail.appendChild(btn);
  }

  for (const id of draft.traitIds) {
    const t = TRAITS.find((x) => x.id === id);
    if (!t) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `trait-btn${t.pointDelta < 0 ? ' positive' : ' negative'}`;
    btn.innerHTML = `${t.name} <span class="cost">${traitCostLabel(t)}</span>`;
    btn.addEventListener('click', () => {
      draft.traitIds = draft.traitIds.filter((x) => x !== id);
      renderAll();
    });
    chosen.appendChild(btn);
  }
  if (draft.traitIds.length === 0) {
    chosen.innerHTML = '<span class="spawn-hint">Pick traits until points reach 0</span>';
  }
}

function renderLevelSelect() {
  const sel = $('spawn-level');
  if (!sel) return;
  sel.replaceChildren();
  for (const lv of LEVELS) {
    const opt = document.createElement('option');
    opt.value = lv.id;
    opt.textContent = `${lv.name} — ${lv.blurb}`;
    if (lv.id === draft.levelId) opt.selected = true;
    sel.appendChild(opt);
  }
  if (!sel.dataset.bound) {
    sel.dataset.bound = '1';
    sel.addEventListener('change', () => {
      draft.levelId = sel.value;
    });
  }
}

function renderSummary() {
  const prof = getProfession(draft.professionId);
  const rem = traitPointsRemaining(draft.professionId, draft.traitIds);
  const pts = $('points-readout');
  if (pts) {
    pts.textContent = `Trait points remaining: ${rem}`;
    pts.className = 'spawn-points' + (rem === 0 ? ' ok' : rem < 0 ? ' bad' : '');
  }
  const profChip = $('prof-trait-chips');
  if (profChip) profChip.textContent = prof.traits?.length ? prof.traits.join(', ') : '(none)';
  const chips = $('trait-chips');
  if (chips) {
    chips.textContent = draft.traitIds.length
      ? draft.traitIds.map((id) => TRAITS.find((t) => t.id === id)?.name).filter(Boolean).join(', ')
      : 'None';
  }
  const play = $('btn-spawn-play');
  if (play) play.disabled = !canBeginSpawn(draft.professionId, draft.traitIds);
}

function renderAll() {
  renderLevelSelect();
  renderProfessions();
  renderTraits();
  renderSummary();
}

function beginGame() {
  if (!canBeginSpawn(draft.professionId, draft.traitIds)) return;
  draft.name = $('spawn-name')?.value || '';
  draft.playerModel = $('spawn-model')?.value || 'soldier';
  draft.levelId = $('spawn-level')?.value || defaultLevelId();
  const unit = CONFIG.character?.temperatureUnit;
  const built = buildCharacterFromDraft({ ...draft, temperatureUnit: unit });
  CONFIG.character = built.character;
  CONFIG.player = CONFIG.player || {};
  CONFIG.player.character = built.playerModel;
  ensureWorldLevel(CONFIG);
  CONFIG.world.levelId = draft.levelId;
  CONFIG.spawn = {
    ready: true,
    startedAt: Date.now(),
    professionId: draft.professionId,
    levelId: draft.levelId,
    worldContinues: !!CONFIG.spawn?.worldContinues,
    deathPending: false,
  };
  CONFIG.health = {
    enabled: true,
    panelOpen: false,
    overall: 100,
    inventory: { bandage: built.bandageStart },
    parts: defaultHealthParts(),
  };
  saveConfig();
  window.location.href = levelPlayHref(draft.levelId);
}

function boot() {
  loadSavedConfig();
  ensureWorldLevel(CONFIG);
  if (shouldSkipStartup(CONFIG)) {
    ensureDevQuickStart(CONFIG);
    saveConfig();
    window.location.replace(levelPlayHref(CONFIG.world.levelId));
    return;
  }
  draft.levelId = CONFIG.world.levelId || defaultLevelId();
  syncSpawnMode();
  const banner = document.getElementById('spawn-world-banner');
  if (banner) {
    const cont = CONFIG.spawn?.worldContinues || new URLSearchParams(location.search).get('continue') === '1';
    banner.textContent = cont
      ? `Same world (day ${(CONFIG.meta?.worldDay || 0).toFixed(1)} · ${CONFIG.meta?.totalDeaths || 0} prior deaths) — new survivor only.`
      : 'New world — fresh Knox Event.';
  }
  if (CONFIG.spawn?.ready && !new URLSearchParams(window.location.search).get('new')) {
    const name = CONFIG.character?.name;
    if ($('spawn-name') && name) $('spawn-name').value = name;
  }
  $('btn-spawn-back')?.addEventListener('click', () => {
    window.location.href = new URL('./index.html', window.location.href).href;
  });
  $('btn-spawn-play')?.addEventListener('click', beginGame);
  renderAll();
}

boot();