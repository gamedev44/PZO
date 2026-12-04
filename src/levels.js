/** Playable maps — all load inside game.html as instanced scenes. */
export const LEVELS = [
  {
    id: 'neighborhood',
    name: 'Suburban neighborhood',
    blurb: 'Isometric Knox block · Engine v4 preview',
    href: 'game.html',
    default: true,
  },
  {
    id: 'greenhouse',
    name: 'Greenhouse showcase',
    blurb: 'WebGPU sandbox · full EHR / health / skills',
    href: 'game.html',
  },
];

export function defaultLevelId() {
  return LEVELS.find((l) => l.default)?.id ?? LEVELS[0].id;
}

export function getLevel(id) {
  return LEVELS.find((l) => l.id === id) ?? LEVELS[0];
}

export function levelPlayHref(id, baseUrl = window.location.href) {
  return new URL(getLevel(id).href, baseUrl).href;
}

export function ensureWorldLevel(cfg) {
  if (!cfg.world) cfg.world = {};
  if (!cfg.world.levelId || !LEVELS.some((l) => l.id === cfg.world.levelId)) {
    cfg.world.levelId = defaultLevelId();
  }
}