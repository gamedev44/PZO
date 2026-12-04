import { GLOW_CENTER } from '../room.js';

export function greenhousePoisFromConfig(cfg) {
  const zones = cfg?.damageZones?.zones ?? [];
  const pois = zones.map((z) => ({
    id: z.id,
    name: z.label || z.id,
    category: 'HAZARD',
    x: z.x,
    z: z.z,
    color: '#ef4444',
    icon: 'bio',
    radius: Math.max(z.hw ?? 1, z.hd ?? 1),
  }));
  pois.push({
    id: 'glow',
    name: 'Biolume patch',
    category: 'LOOT',
    x: GLOW_CENTER.x,
    z: GLOW_CENTER.z,
    color: '#4ade80',
    icon: 'house',
  });
  return pois;
}

export function drawGreenhouseMap(ctx) {
  ctx.fillStyle = '#1a2418';
  ctx.fillRect(-10, -6, 20, 12);
  ctx.strokeStyle = '#4a5c42';
  ctx.lineWidth = 0.45;
  ctx.strokeRect(-7.6, -3.6, 15.2, 7.2);
  ctx.fillStyle = 'rgba(74, 222, 128, 0.22)';
  ctx.beginPath();
  ctx.arc(GLOW_CENTER.x, GLOW_CENTER.z, 1.1, 0, Math.PI * 2);
  ctx.fill();
}