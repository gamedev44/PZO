import {
  NEIGHBORHOOD_HOUSES, NEIGHBORHOOD_TREES, NEIGHBORHOOD_ROAD_ANGLE,
  neighborhoodStreetLampsLocal, roadToWorld,
} from '../levels/neighborhoodLayout.js';

export { NEIGHBORHOOD_POIS } from '../levels/neighborhoodLayout.js';

export function drawNeighborhoodMap(ctx, roadAngle = NEIGHBORHOOD_ROAD_ANGLE) {
  ctx.fillStyle = '#172219';
  ctx.fillRect(-92, -92, 184, 184);

  ctx.save();
  ctx.rotate(roadAngle);
  ctx.fillStyle = '#39414d';
  ctx.fillRect(-70, -4.3, 140, 8.6);
  ctx.fillStyle = '#4a5563';
  [-4.45, 4.45].forEach((z) => ctx.fillRect(-70, z - 0.175, 140, 0.35));
  ctx.strokeStyle = 'rgba(226, 198, 92, 0.55)';
  ctx.lineWidth = 0.35;
  ctx.setLineDash([2.2, 2.2]);
  ctx.beginPath();
  ctx.moveTo(-65, 0);
  ctx.lineTo(65, 0);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  neighborhoodStreetLampsLocal().forEach(({ localX, localZ }) => {
    const w = roadToWorld(localX, localZ, roadAngle);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(w.x, w.z, 0.45, 0, Math.PI * 2);
    ctx.fill();
  });

  NEIGHBORHOOD_TREES.forEach(({ x, z }) => {
    ctx.fillStyle = '#166534';
    ctx.beginPath();
    ctx.arc(x, z, 1.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#14532d';
    ctx.beginPath();
    ctx.arc(x, z, 0.55, 0, Math.PI * 2);
    ctx.fill();
  });

  NEIGHBORHOOD_HOUSES.forEach((h) => {
    ctx.save();
    ctx.translate(h.x, h.z);
    ctx.rotate(h.rotY);
    ctx.fillStyle = '#566270';
    ctx.fillRect(-h.width / 2, -h.depth / 2, h.width, h.depth);
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)';
    ctx.lineWidth = 0.2;
    ctx.strokeRect(-h.width / 2, -h.depth / 2, h.width, h.depth);
    ctx.restore();
  });
}