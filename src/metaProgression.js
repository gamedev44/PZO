/**
 * Project Zomboid death / persistence model (vanilla solo).
 *
 * PERSISTS (same save / "world"):
 * - World geography & player-built changes (bases, looted containers, fire damage).
 * - World time / day count (sandbox clock keeps advancing).
 * - Map annotations & markers (local to save).
 * - Dead survivor corpse + worn/carried loot (recoverable by next character).
 *
 * WIPED on death (per character):
 * - Skills, XP, recipes read, trait effects earned in life.
 * - Occupation bonuses on that body — next character re-picks job + traits at creation.
 * - Inventory on person, health, wounds, active character stats (hours/kills for THAT life).
 *
 * NOT wiped (account / client):
 * - Graphics & launcher options (quality, HUD, key toggles).
 * - Meta ledger: death count, obituaries, corpse records (history only — no skill carryover).
 *
 * PZO maps this to CONFIG: settings + meta + world survive; character + health are removed.
 */

export function defaultMeta() {
  return {
    worldId: 'greenhouse-knox',
    worldDay: 0,
    totalDeaths: 0,
    obituaries: [],
    corpses: [],
    mapMarkers: [],
  };
}

export function defaultWorld() {
  return {
    startedAt: null,
    levelId: 'neighborhood',
    notes: 'World state slot for future loot timers, zone depletion, etc.',
  };
}

export function ensureMetaConfig(cfg) {
  if (!cfg.meta) cfg.meta = defaultMeta();
  if (!cfg.world) cfg.world = defaultWorld();
  if (!cfg.world.startedAt) cfg.world.startedAt = Date.now();
  if (!Array.isArray(cfg.meta.obituaries)) cfg.meta.obituaries = [];
  if (!Array.isArray(cfg.meta.corpses)) cfg.meta.corpses = [];
  if (!Array.isArray(cfg.meta.mapMarkers)) cfg.meta.mapMarkers = [];
}

/** Full new sandbox — new world + eventual new character (from launcher New Game). */
export function resetWorldForNewGame(cfg) {
  cfg.meta = defaultMeta();
  cfg.world = defaultWorld();
  cfg.spawn = { ready: false };
  delete cfg.character;
  delete cfg.health;
}

/**
 * Character died; keep world + settings, strip survivor state (PZ "continue with new character").
 */
export function applyCharacterDeathWipe(cfg, snapshot = {}) {
  ensureMetaConfig(cfg);
  const ch = cfg.character || {};
  const stats = ch.stats || {};
  const hours = stats.hoursSurvived ?? 0;

  const obituary = {
    name: ch.name || 'Survivor',
    profession: ch.profession || 'Unknown',
    traits: [...(ch.traits || [])],
    hoursSurvived: hours,
    zombieKills: stats.zombieKills ?? 0,
    distanceKm: stats.distanceKm ?? 0,
    cause: snapshot.cause || 'Fatal trauma',
    diedAt: Date.now(),
    worldDay: cfg.meta.worldDay,
  };

  cfg.meta.obituaries.unshift(obituary);
  if (cfg.meta.obituaries.length > 30) cfg.meta.obituaries.length = 30;
  cfg.meta.totalDeaths = (cfg.meta.totalDeaths || 0) + 1;
  cfg.meta.worldDay += hours / 24;

  if (snapshot.position) {
    cfg.meta.corpses.push({
      id: `corpse-${Date.now()}`,
      name: obituary.name,
      profession: obituary.profession,
      x: snapshot.position.x,
      z: snapshot.position.z,
      bandages: cfg.health?.inventory?.bandage ?? 0,
      healthOverall: cfg.health?.overall ?? 0,
      diedAt: obituary.diedAt,
      cause: obituary.cause,
    });
    if (cfg.meta.corpses.length > 16) cfg.meta.corpses.shift();
  }

  delete cfg.character;
  delete cfg.health;
  cfg.spawn = {
    ready: false,
    worldContinues: true,
    lastDeathAt: obituary.diedAt,
    lastCause: obituary.cause,
  };
}

export function createDeathUI(cfg, { onContinueWorld, onMainMenu, save }) {
  const overlay = document.getElementById('death-overlay');
  const title = document.getElementById('death-title');
  const body = document.getElementById('death-body');
  const meta = document.getElementById('death-meta');
  let active = false;

  function renderSummary() {
    const last = cfg.meta?.obituaries?.[0];
    if (!last) return;
    if (title) title.textContent = `${last.name} is gone`;
    if (body) {
      body.textContent = `${last.cause}. Like Project Zomboid, this survivor's skills, traits, and inventory are lost. The world continues — your greenhouse save, settings, and any corpse markers remain.`;
    }
    if (meta) {
      meta.textContent = `World day ${(cfg.meta.worldDay || 0).toFixed(1)} · Deaths ${cfg.meta.totalDeaths ?? 1} · Last run ${last.hoursSurvived.toFixed(1)}h · ${last.zombieKills} kills`;
    }
  }

  return {
    get active() { return active; },
    show(snapshot) {
      if (!overlay || active) return;
      applyCharacterDeathWipe(cfg, snapshot);
      save?.();
      renderSummary();
      overlay.classList.remove('hidden');
      active = true;
    },
    bind() {
      document.getElementById('death-continue')?.addEventListener('click', () => {
        save?.();
        onContinueWorld?.();
      });
      document.getElementById('death-menu')?.addEventListener('click', () => {
        save?.();
        onMainMenu?.();
      });
    },
  };
}