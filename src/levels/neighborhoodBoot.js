import { initNeighborhoodWorld } from './neighborhoodWorld.js';
import { loadSavedConfig, CONFIG } from '../config.js';
import { createTacticalMinimap, ensureTacticalHud } from '../tacticalMinimap.js';
import { NEIGHBORHOOD_POIS, drawNeighborhoodMap } from '../mapProfiles/neighborhood.js';

const STORAGE = 'pzo.config.v1';

function loadCfg() {
  try {
    const raw = localStorage.getItem(STORAGE);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

const cfg = loadCfg();
const ch = cfg.character;
const tag = document.getElementById('survivor-tag');
if (tag && ch?.name) tag.textContent = `${ch.name} · ${ch.profession || 'Survivor'}`;
const sub = document.getElementById('engine-sub');
if (sub && ch?.name) {
  sub.textContent = `${String(ch.name).toUpperCase()} — NEIGHBORHOOD RECON • ISOMETRIC`;
}

loadSavedConfig();
const hud = ensureTacticalHud(CONFIG);

const world = await initNeighborhoodWorld(document.getElementById('world-canvas'), {
  coordReadout: document.getElementById('coord-readout'),
  suppressCoord: hud.enabled,
});

if (world) {
  const minimap = createTacticalMinimap({
    settings: hud,
    zoneCaption: 'KNOX SUBURB',
    pois: NEIGHBORHOOD_POIS,
    getPlayer: () => ({ x: world.player.x, z: world.player.z, heading: world.player.heading }),
    drawMapLayer: (ctx) => drawNeighborhoodMap(ctx, world.roadAngle),
    onPing: (wx, wz) => world.setPlayerPosition(wx, wz),
    onCoordLine: (line) => {
      const el = document.getElementById('coord-readout');
      if (el && hud.enabled) el.textContent = line;
    },
  });
  world.addFrameHook((t) => minimap.update(t));
}