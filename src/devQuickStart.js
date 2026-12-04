import { buildCharacterFromDraft } from './spawnData.js';
import { defaultHealthParts } from './health.js';
import { ensureMetaConfig } from './metaProgression.js';
import { ensureWorldLevel } from './levels.js';

export function shouldSkipStartup(cfg, search = location.search) {
  if (cfg?.dev?.skipStartup) return true;
  return new URLSearchParams(search).get('dev') === '1';
}

/** Dev-only: fake survivor + spawn.ready so game.html boots without spawn.html */
export function ensureDevQuickStart(cfg) {
  ensureMetaConfig(cfg);
  ensureWorldLevel(cfg);
  const levelId = cfg.world?.levelId;

  if (!cfg.character) {
    const built = buildCharacterFromDraft({
      professionId: 'unemployed',
      traitIds: [],
      name: 'Dev',
      playerModel: cfg.player?.character || 'soldier',
      temperatureUnit: 'F',
      levelId,
    });
    cfg.character = built.character;
    cfg.player = cfg.player || {};
    cfg.player.character = built.playerModel;
  }

  if (!cfg.health?.parts) {
    cfg.health = {
      enabled: true,
      panelOpen: false,
      overall: 100,
      inventory: { bandage: 8 },
      parts: defaultHealthParts(),
    };
  }

  cfg.spawn = {
    ...cfg.spawn,
    ready: true,
    startedAt: cfg.spawn?.startedAt ?? Date.now(),
    professionId: cfg.spawn?.professionId ?? 'unemployed',
    levelId: levelId ?? cfg.spawn?.levelId,
    devQuickStart: true,
  };
}