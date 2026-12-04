import * as THREE from 'three/webgpu';
import { saveConfig } from './config.js';

const _basisRight = new THREE.Vector3();
const _basisUp = new THREE.Vector3();
const _basisFwd = new THREE.Vector3();

/** World heading (rad, atan2 x/z) for “up on screen” / iso forward — matches player iso WASD. */
export function getViewHeadingOnGround(camera) {
  camera.updateMatrixWorld(true);
  camera.matrixWorld.extractBasis(_basisRight, _basisUp, _basisFwd);
  let hx = -_basisUp.x;
  let hz = -_basisUp.z;
  let len = Math.hypot(hx, hz);
  if (len < 1e-5) {
    hx = _basisFwd.x;
    hz = _basisFwd.z;
    len = Math.hypot(hx, hz);
  }
  if (len < 1e-5) return 0;
  return Math.atan2(hx / len, hz / len);
}

function normDeg(rad) {
  return Math.round(((((rad * 180) / Math.PI) % 360) + 360) % 360);
}

function cardinalLabel(deg) {
  const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return cardinals[Math.round(deg / 45) % 8];
}

function mountDom(zoneCaption) {
  if (document.getElementById('pzo-tactical-cluster')) return;
  const root = document.createElement('div');
  root.id = 'pzo-tactical-cluster';
  root.innerHTML = `
    <div class="side-controls">
      <div class="zoom-pill">
        <button type="button" class="zoom-btn" id="pzo-zoom-in" title="Zoom in">+</button>
        <button type="button" class="zoom-btn" id="pzo-zoom-out" title="Zoom out">−</button>
      </div>
      <div class="toggle-card">
        <span class="toggle-label">Rotate map (forward↑)</span>
        <div class="switch active" id="pzo-toggle-rotation" role="switch" aria-checked="true"></div>
      </div>
      <div class="toggle-card">
        <span class="toggle-label">Compass</span>
        <div class="switch active cyan-active" id="pzo-toggle-compass" role="switch" aria-checked="true"></div>
      </div>
    </div>
    <div class="compass-wrapper">
      <div class="cardinal-badge cardinal-n" id="pzo-badge-n">N</div>
      <div class="cardinal-badge" id="pzo-badge-e" style="right:2px;top:50%;transform:translateY(-50%)">E</div>
      <div class="cardinal-badge" id="pzo-badge-s" style="bottom:2px;left:50%;transform:translateX(-50%)">S</div>
      <div class="cardinal-badge" id="pzo-badge-w" style="left:2px;top:50%;transform:translateY(-50%)">W</div>
      <div class="compass-outer-ring">
        <div class="compass-inner-bezel">
          <canvas id="pzo-tactical-minimap-canvas" width="480" height="480"></canvas>
          <div class="player-arrow" id="pzo-player-arrow"></div>
        </div>
      </div>
      <div class="zone-caption">${zoneCaption || 'SECTOR MAP'}</div>
    </div>`;
  document.body.appendChild(root);
  const tip = document.createElement('div');
  tip.id = 'pzo-poi-tooltip';
  document.body.appendChild(tip);
}

function drawPOIIcon(ctx, poi, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.roundRect(-14, -14, 28, 28, 7);
  ctx.fillStyle = 'rgba(12, 16, 22, 0.9)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = poi.color;
  ctx.stroke();
  ctx.fillStyle = poi.color;
  if (poi.icon === 'house') {
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(7, -1);
    ctx.lineTo(5, -1);
    ctx.lineTo(5, 6);
    ctx.lineTo(-5, 6);
    ctx.lineTo(-5, -1);
    ctx.lineTo(-7, -1);
    ctx.closePath();
    ctx.fill();
  } else if (poi.icon === 'car') {
    ctx.beginPath();
    ctx.roundRect(-6.5, -2, 13, 6, 2);
    ctx.fill();
  } else if (poi.icon === 'bio') {
    ctx.strokeStyle = poi.color;
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function createTacticalMinimap({
  settings,
  zoneCaption,
  pois,
  getPlayer,
  drawMapLayer,
  onPing,
  onCoordLine,
}) {
  mountDom(zoneCaption);
  const root = document.getElementById('pzo-tactical-cluster');
  const canvas = document.getElementById('pzo-tactical-minimap-canvas');
  const mctx = canvas.getContext('2d');
  const playerArrow = document.getElementById('pzo-player-arrow');
  const tip = document.getElementById('pzo-poi-tooltip');
  const badges = {
    n: document.getElementById('pzo-badge-n'),
    e: document.getElementById('pzo-badge-e'),
    s: document.getElementById('pzo-badge-s'),
    w: document.getElementById('pzo-badge-w'),
  };

  let autoRotate = settings.autoRotate !== false;
  let compassActive = settings.compass !== false;
  let minimapZoom = settings.zoom ?? 4.2;
  let visible = settings.enabled !== false;
  let pingTarget = null;

  const rotSwitch = document.getElementById('pzo-toggle-rotation');
  const compSwitch = document.getElementById('pzo-toggle-compass');

  function applyVisible() {
    root.classList.toggle('hidden', !visible);
  }
  applyVisible();
  updateCompassBadges();

  rotSwitch.addEventListener('click', () => {
    autoRotate = !autoRotate;
    rotSwitch.classList.toggle('active', autoRotate);
    settings.autoRotate = autoRotate;
    saveConfig();
  });
  compSwitch.addEventListener('click', () => {
    compassActive = !compassActive;
    compSwitch.classList.toggle('cyan-active', compassActive);
    settings.compass = compassActive;
    updateCompassBadges();
    saveConfig();
  });
  document.getElementById('pzo-zoom-in').addEventListener('click', () => {
    minimapZoom = Math.min(8.5, minimapZoom * 1.2);
    settings.zoom = minimapZoom;
  });
  document.getElementById('pzo-zoom-out').addEventListener('click', () => {
    minimapZoom = Math.max(2, minimapZoom / 1.2);
    settings.zoom = minimapZoom;
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    minimapZoom = e.deltaY < 0 ? Math.min(8.5, minimapZoom * 1.12) : Math.max(2, minimapZoom / 1.12);
    settings.zoom = minimapZoom;
  }, { passive: false });

  function worldToMinimap(dx, dz, mapAngle, cx, cy) {
    const cos = Math.cos(mapAngle);
    const sin = Math.sin(mapAngle);
    const rx = dx * cos - dz * sin;
    const rz = dx * sin + dz * cos;
    return { x: cx + rx * minimapZoom, y: cy + rz * minimapZoom };
  }

  /** N/E/S/W stay fixed on the bezel; only the map disc rotates (Rotation on). */
  function updateCompassBadges() {
    const opacity = compassActive ? '1' : '0.35';
    badges.n.style.cssText = `top:2px;left:50%;transform:translateX(-50%);opacity:${opacity};color:#fca5a5`;
    badges.e.style.cssText = `right:2px;top:50%;transform:translateY(-50%);opacity:${opacity}`;
    badges.s.style.cssText = `bottom:2px;left:50%;transform:translateX(-50%);opacity:${opacity}`;
    badges.w.style.cssText = `left:2px;top:50%;transform:translateY(-50%);opacity:${opacity}`;
  }

  function render(timeSec) {
    if (!visible) return;
    const player = getPlayer();
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const radius = w / 2 - 4;
    const viewH = player.viewHeading ?? player.heading;
    const mapAngle = autoRotate ? -viewH : 0;

    const arrowDeg = autoRotate ? 0 : (player.heading * 180) / Math.PI;
    playerArrow.style.transform = `translate(-50%, -58%) rotate(${arrowDeg}deg)`;

    updateCompassBadges();
    mctx.clearRect(0, 0, w, h);
    mctx.save();
    mctx.beginPath();
    mctx.arc(cx, cy, radius, 0, Math.PI * 2);
    mctx.clip();
    mctx.fillStyle = '#101612';
    mctx.fillRect(0, 0, w, h);

    mctx.save();
    mctx.translate(cx, cy);
    mctx.rotate(mapAngle);
    mctx.scale(minimapZoom, minimapZoom);
    mctx.translate(-player.x, -player.z);
    drawMapLayer(mctx, timeSec);
    if (pingTarget) {
      mctx.strokeStyle = '#38bdf8';
      mctx.lineWidth = 0.7;
      mctx.beginPath();
      mctx.arc(pingTarget.x, pingTarget.z, 2.2 + Math.sin(timeSec * 6) * 0.7, 0, Math.PI * 2);
      mctx.stroke();
    }

    mctx.restore();

    const coneR = Math.min(24, 210 / minimapZoom);
    mctx.save();
    mctx.translate(cx, cy);
    if (!autoRotate) mctx.rotate(player.heading);
    const sweep = mctx.createRadialGradient(0, 0, 0.5, 0, 0, coneR);
    sweep.addColorStop(0, 'rgba(74, 222, 128, 0.32)');
    sweep.addColorStop(1, 'rgba(74, 222, 128, 0)');
    mctx.fillStyle = sweep;
    mctx.beginPath();
    mctx.moveTo(0, 0);
    mctx.arc(0, 0, coneR, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
    mctx.closePath();
    mctx.fill();
    mctx.restore();

    for (const poi of pois) {
      const pt = worldToMinimap(poi.x - player.x, poi.z - player.z, mapAngle, cx, cy);
      if (poi.radius) {
        const pulse = 0.15 + 0.08 * Math.sin(timeSec * 3.5);
        mctx.fillStyle = `rgba(239, 68, 68, ${pulse})`;
        mctx.beginPath();
        mctx.arc(pt.x, pt.y, poi.radius * minimapZoom, 0, Math.PI * 2);
        mctx.fill();
      }
      drawPOIIcon(mctx, poi, pt.x, pt.y);
    }

    const vig = mctx.createRadialGradient(cx, cy, radius * 0.65, cx, cy, radius);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.55)');
    mctx.fillStyle = vig;
    mctx.fillRect(0, 0, w, h);
    mctx.restore();

    const faceDeg = normDeg(player.heading);
    onCoordLine?.(
      `POS: X ${player.x.toFixed(1)} | Z ${player.z.toFixed(1)} • FACING: ${String(faceDeg).padStart(3, '0')}° ${cardinalLabel(faceDeg)} • N↑`,
    );
  }

  canvas.addEventListener('mousemove', (e) => {
    if (!visible) return;
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const my = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const player = getPlayer();
    const viewH = player.viewHeading ?? player.heading;
    const mapAngle = autoRotate ? -viewH : 0;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    let hit = null;
    for (const poi of pois) {
      const pt = worldToMinimap(poi.x - player.x, poi.z - player.z, mapAngle, cx, cy);
      if (Math.hypot(pt.x - mx, pt.y - my) < 20) { hit = poi; break; }
    }
    if (hit) {
      const dist = Math.round(Math.hypot(hit.x - player.x, hit.z - player.z));
      tip.style.display = 'block';
      tip.style.left = `${e.clientX}px`;
      tip.style.top = `${e.clientY}px`;
      tip.innerHTML = `${hit.name}<span>${hit.category} • ${dist}m</span>`;
    } else tip.style.display = 'none';
  });
  canvas.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
  canvas.addEventListener('click', (e) => {
    const player = getPlayer();
    const rx = (((e.clientX - canvas.getBoundingClientRect().left) / canvas.clientWidth) * canvas.width - canvas.width / 2) / minimapZoom;
    const ry = (((e.clientY - canvas.getBoundingClientRect().top) / canvas.clientHeight) * canvas.height - canvas.height / 2) / minimapZoom;
    const viewH = player.viewHeading ?? player.heading;
    const mapAngle = autoRotate ? -viewH : 0;
    const cos = Math.cos(-mapAngle);
    const sin = Math.sin(-mapAngle);
    const wx = player.x + (rx * cos - ry * sin);
    const wz = player.z + (rx * sin + ry * cos);
    pingTarget = { x: wx, z: wz };
    onPing?.(wx, wz);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey) {
      visible = !visible;
      settings.enabled = visible;
      applyVisible();
      saveConfig();
    }
  });

  return {
    update: render,
    setVisible(v) { visible = v; settings.enabled = v; applyVisible(); },
    setPing(x, z) { pingTarget = x == null ? null : { x, z }; },
  };
}

export function ensureTacticalHud(cfg) {
  if (!cfg.tacticalHud) {
    cfg.tacticalHud = { enabled: true, autoRotate: true, compass: true, zoom: 4.2 };
  }
  return cfg.tacticalHud;
}