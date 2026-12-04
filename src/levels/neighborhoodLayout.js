/** Shared suburban layout — world + minimap use the same numbers. */
export const NEIGHBORHOOD_ROAD_ANGLE = -0.56;
export const NEIGHBORHOOD_GLOW_CENTER = { x: -3.2, z: 4.5 };
const ROAD_HALF = 4.45;
const SETBACK = 2.8;

export function roadToWorld(localX, localZ, angle = NEIGHBORHOOD_ROAD_ANGLE) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: localX * c - localZ * s, z: localX * s + localZ * c };
}

function houseAt(localX, side, width, depth) {
  const sign = side === 'south' ? -1 : 1;
  const localZ = sign * (ROAD_HALF + SETBACK + depth / 2);
  const { x, z } = roadToWorld(localX, localZ);
  const rotY = side === 'south'
    ? NEIGHBORHOOD_ROAD_ANGLE + Math.PI / 2
    : NEIGHBORHOOD_ROAD_ANGLE - Math.PI / 2;
  return { x, z, localX, localZ, rotY, width, depth, side };
}

export const NEIGHBORHOOD_HOUSES = [
  {
    id: 'home1', name: 'West residence', category: 'SHELTER', icon: 'house', color: '#ef4444',
    ...houseAt(-26, 'south', 9.2, 7.4), wallHeight: 3.4, roofHeight: 2.3,
    sidingColor: 0x9aa4b0, trimColor: 0xd8dee6, roofColor: 0x3b434e, hasPorch: true,
  },
  {
    id: 'home2', name: 'East bungalow', category: 'LOOT', icon: 'house', color: '#f59e0b',
    ...houseAt(10, 'south', 8.6, 7.0), wallHeight: 3.2, roofHeight: 2.1,
    sidingColor: 0x86909c, trimColor: 0xcbd5e1, roofColor: 0x343c46, hasPorch: false,
  },
  {
    id: 'home3', name: 'North cottage', category: 'REST', icon: 'house', color: '#3b82f6',
    ...houseAt(-8, 'north', 9.8, 7.8), wallHeight: 3.5, roofHeight: 2.4,
    sidingColor: 0x77828e, trimColor: 0xc2ccd6, roofColor: 0x1d232b, hasPorch: true,
  },
];

export const NEIGHBORHOOD_POIS = [
  ...NEIGHBORHOOD_HOUSES.map((h) => ({
    id: h.id, name: h.name, category: h.category, x: h.x, z: h.z, color: h.color, icon: h.icon,
  })),
  { id: 'avenue', name: 'Suburban avenue', category: 'ROUTE', ...roadToWorld(-4, 0), color: '#94a3b8', icon: 'car' },
];

export const NEIGHBORHOOD_TREES = [
  { x: -21, z: -2 }, { x: 19, z: -8 }, { x: 18, z: 6 },
  { x: -14.5, z: 9.5 }, { x: -28, z: 4 }, { x: 26, z: 3 },
  { x: 11, z: 15 }, { x: -8, z: -18 },
];

export function neighborhoodStreetLampsLocal() {
  const lamps = [];
  for (let i = 0, lx = -46; lx <= 46; lx += 13, i++) {
    lamps.push({ localX: lx, localZ: i % 2 === 0 ? -3.85 : 3.85 });
  }
  return lamps;
}