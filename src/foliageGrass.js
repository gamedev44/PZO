/**
 * Instanced painted grass — tapered blades, base-pinned wind, full style config.
 */
import * as THREE from 'three/webgpu';

const tmpColor = new THREE.Color();
const tmpM = new THREE.Matrix4();
const tmpP = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpS = new THREE.Vector3(1, 1, 1);
const axisY = new THREE.Vector3(0, 1, 0);
const axisX = new THREE.Vector3(1, 0, 0);

function makeGrassAlphaMap() {
  const w = 64;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.02);
  ctx.bezierCurveTo(w * 0.78, h * 0.22, w * 0.82, h * 0.55, w * 0.62, h * 0.94);
  ctx.quadraticCurveTo(w * 0.5, h * 0.99, w * 0.38, h * 0.94);
  ctx.bezierCurveTo(w * 0.18, h * 0.55, w * 0.22, h * 0.22, w * 0.5, h * 0.02);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, h, 0, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.72, 'rgba(255,255,255,0.88)');
  g.addColorStop(1, 'rgba(255,255,255,0.05)');
  ctx.fillStyle = g;
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function buildBladeGeometry(height, baseHalf, segs) {
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const y0 = t0 * height;
    const y1 = t1 * height;
    const w0 = baseHalf * (1 - t0 ** 1.45);
    const w1 = baseHalf * (1 - t1 ** 1.45);
    const base = positions.length / 3;
    if (w1 < 0.003) {
      positions.push(-w0, y0, 0, w0, y0, 0, 0, height, 0);
      uvs.push(0.08, 1 - t0, 0.92, 1 - t0, 0.5, 0.02);
      indices.push(base, base + 1, base + 2);
    } else {
      positions.push(-w0, y0, 0, w0, y0, 0, w1, y1, 0, -w1, y1, 0);
      uvs.push(0.05, 1 - t0, 0.95, 1 - t0, 0.95, 1 - t1, 0.05, 1 - t1);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.userData.bladeHeight = height;
  return geo;
}

function paintVertexGradient(geometry, baseHex, tipHex) {
  const pos = geometry.attributes.position;
  const colors = geometry.attributes.color ?? new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  const base = new THREE.Color(baseHex);
  const tip = new THREE.Color(tipHex);
  const yMax = geometry.userData.bladeHeight ?? 0.54;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = THREE.MathUtils.clamp(y / yMax, 0, 1);
    const ease = t * t * (3 - 2 * t);
    tmpColor.copy(base).lerp(tip, ease);
    if (t > 0.85) tmpColor.lerp(tip, (t - 0.85) / 0.15);
    colors.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
  }
  if (!geometry.attributes.color) geometry.setAttribute('color', colors);
  colors.needsUpdate = true;
}

function styleFromFoliage(foliage) {
  const g = foliage?.grass ?? {};
  const p = foliage?.painter ?? {};
  return {
    bladeHeight: g.bladeHeight ?? 0.54,
    bladeWidth: g.bladeWidth ?? 0.048,
    bladeSegments: Math.max(3, Math.min(12, g.bladeSegments ?? 7)),
    baseColor: g.baseColor ?? '#1a3d24',
    tipColor: g.tipColor ?? '#4d9a52',
    scaleMin: g.scaleMin ?? 0.72,
    scaleMax: g.scaleMax ?? 1.22,
    heightJitter: g.heightJitter ?? 0.12,
    widthJitter: g.widthJitter ?? 0.08,
    yawJitter: g.yawJitter ?? 0.35,
    minSpacing: g.minSpacing ?? 0.1,
    alphaTest: g.alphaTest ?? 0.38,
    roughness: g.roughness ?? 0.9,
    painter: p,
  };
}

export function createGrassField(scene, config) {
  const gcfg = config.foliage?.grass ?? {};
  const maxInstances = 48000;
  let style = styleFromFoliage(config.foliage);
  let geometry = buildBladeGeometry(style.bladeHeight, style.bladeWidth, style.bladeSegments);
  paintVertexGradient(geometry, style.baseColor, style.tipColor);

  const wind = {
    strength: gcfg.wind ?? 0.022,
    speed: gcfg.windSpeed ?? 1.05,
    flutter: gcfg.windFlutter ?? 0.35,
    dirX: gcfg.windDirX ?? 0.8,
    dirZ: gcfg.windDirZ ?? 0.6,
    shadowDarkness: gcfg.shadowDarkness ?? 0.3,
  };
  const windDir = new THREE.Vector2(wind.dirX, wind.dirZ).normalize();

  let alphaMap = makeGrassAlphaMap();
  const material = new THREE.MeshStandardMaterial({
    map: alphaMap,
    alphaMap,
    alphaTest: style.alphaTest,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: style.roughness,
    metalness: 0,
  });

  const mesh = new THREE.InstancedMesh(geometry, material, maxInstances);
  mesh.name = 'PaintedGrass';
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const group = new THREE.Group();
  group.name = 'GrassField';
  group.add(mesh);
  scene.add(group);

  /** @type {{ x, z, ry, s, phase, hMul, wMul }[]} */
  const blades = [];

  function sampleScale() {
    const t = style.scaleMin + Math.random() * (style.scaleMax - style.scaleMin);
    const wMul = 1 + (Math.random() - 0.5) * 2 * style.widthJitter;
    const hMul = 1 + (Math.random() - 0.5) * 2 * style.heightJitter;
    return { s: t, wMul, hMul };
  }

  function composeBlade(b, i, t) {
    const wave = Math.sin(b.x * 0.45 + t * wind.speed + b.phase)
      + Math.sin(b.z * 0.33 + t * wind.speed * 0.71 + b.phase * 1.3);
    const lean = wave * wind.strength;
    const flutter = Math.sin(t * wind.speed * 2.1 + b.phase * 2) * wind.strength * wind.flutter;

    tmpQ.setFromAxisAngle(axisY, b.ry);
    tmpQ2.setFromAxisAngle(axisX, lean);
    tmpQ.multiply(tmpQ2);
    tmpQ2.setFromAxisAngle(axisY, flutter);
    tmpQ.multiply(tmpQ2);

    const hs = b.s * b.hMul * (0.9 + (i % 6) * 0.012);
    const ws = b.s * b.wMul * 0.92;
    tmpS.set(ws, hs, ws);
    tmpM.compose(tmpP.set(b.x, 0, b.z), tmpQ, tmpS);
    mesh.setMatrixAt(i, tmpM);
  }

  function replaceGeometry() {
    const old = mesh.geometry;
    geometry = buildBladeGeometry(style.bladeHeight, style.bladeWidth, style.bladeSegments);
    paintVertexGradient(geometry, style.baseColor, style.tipColor);
    mesh.geometry = geometry;
    old.dispose();
  }

  function applyFromConfig(foliage) {
    style = styleFromFoliage(foliage);
    const g = foliage?.grass ?? {};
    replaceGeometry();
    material.alphaTest = style.alphaTest;
    material.roughness = style.roughness;
    material.needsUpdate = true;
    wind.strength = g.wind ?? wind.strength;
    wind.speed = g.windSpeed ?? wind.speed;
    wind.flutter = g.windFlutter ?? wind.flutter;
    wind.dirX = g.windDirX ?? wind.dirX;
    wind.dirZ = g.windDirZ ?? wind.dirZ;
    wind.shadowDarkness = g.shadowDarkness ?? wind.shadowDarkness;
    windDir.set(wind.dirX, wind.dirZ).normalize();
    material.userData.shadowDarkness = wind.shadowDarkness;
    rebuildInstances();
  }

  function randomizeBladeStats() {
    for (const b of blades) {
      const samp = sampleScale();
      b.s = samp.s;
      b.wMul = samp.wMul;
      b.hMul = samp.hMul;
      b.ry += (Math.random() - 0.5) * style.yawJitter;
    }
    rebuildInstances();
  }

  function setColors(baseHex, tipHex) {
    style.baseColor = baseHex;
    style.tipColor = tipHex;
    paintVertexGradient(geometry, baseHex, tipHex);
  }

  function setVisible(on) {
    group.visible = !!on;
  }

  function rebuildInstances() {
    const n = Math.min(blades.length, maxInstances);
    mesh.count = n;
    for (let i = 0; i < n; i++) composeBlade(blades[i], i, 0);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.visible = n > 0;
  }

  function addBlade(x, z, opts = {}) {
    if (blades.length >= maxInstances) return false;
    const minDist = style.minSpacing;
    for (let i = blades.length - 1; i >= Math.max(0, blades.length - 24); i--) {
      const b = blades[i];
      const dx = b.x - x;
      const dz = b.z - z;
      if (dx * dx + dz * dz < minDist * minDist) return false;
    }
    const samp = sampleScale();
    const yawJ = (Math.random() - 0.5) * 2 * style.yawJitter;
    blades.push({
      x,
      z,
      ry: opts.ry ?? Math.random() * Math.PI * 2 + yawJ,
      s: opts.s ?? samp.s,
      hMul: opts.hMul ?? samp.hMul,
      wMul: opts.wMul ?? samp.wMul,
      phase: Math.random() * Math.PI * 2,
    });
    return true;
  }

  function paintDisk(cx, cz, radius, count, painter = style.painter) {
    const p = painter ?? {};
    const jitter = p.spacingJitter ?? 0.45;
    const clumpChance = p.clumpChance ?? 0.38;
    const clumpR = p.clumpRadius ?? 0.09;
    const extraMin = p.clumpExtraMin ?? 1;
    const extraMax = p.clumpExtraMax ?? 3;
    const mul = p.patchDensityMul ?? 1;
    const total = Math.max(1, Math.round(count * mul));
    let placed = 0;
    for (let i = 0; i < total; i++) {
      const ang = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius;
      const x = cx + Math.cos(ang) * r + (Math.random() - 0.5) * jitter;
      const z = cz + Math.sin(ang) * r + (Math.random() - 0.5) * jitter;
      if (addBlade(x, z)) {
        placed++;
        if (Math.random() < clumpChance) {
          const extras = extraMin + Math.floor(Math.random() * (extraMax - extraMin + 1));
          for (let k = 0; k < extras; k++) {
            addBlade(
              x + (Math.random() - 0.5) * clumpR,
              z + (Math.random() - 0.5) * clumpR,
              { ry: Math.random() * Math.PI * 2 },
            );
          }
        }
      }
    }
    rebuildInstances();
    return placed;
  }

  function eraseDisk(cx, cz, radius) {
    const r2 = radius * radius;
    const before = blades.length;
    for (let i = blades.length - 1; i >= 0; i--) {
      const b = blades[i];
      const dx = b.x - cx;
      const dz = b.z - cz;
      if (dx * dx + dz * dz <= r2) blades.splice(i, 1);
    }
    rebuildInstances();
    return before - blades.length;
  }

  function scatterRect(cx, cz, halfW, halfD, density, painter) {
    let placed = 0;
    const mul = painter?.patchDensityMul ?? style.painter?.patchDensityMul ?? 1;
    const n = Math.max(1, Math.round(density * mul));
    for (let i = 0; i < n; i++) {
      const x = cx + (Math.random() * 2 - 1) * halfW;
      const z = cz + (Math.random() * 2 - 1) * halfD;
      if (addBlade(x, z)) placed++;
    }
    rebuildInstances();
    return placed;
  }

  function serialize() {
    return blades.map((b) => [
      Math.round(b.x * 100) / 100,
      Math.round(b.z * 100) / 100,
      Math.round(b.ry * 1000) / 1000,
      Math.round(b.s * 100) / 100,
      Math.round((b.hMul ?? 1) * 100) / 100,
      Math.round((b.wMul ?? 1) * 100) / 100,
    ]);
  }

  function applyData(rows) {
    blades.length = 0;
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      if (!Array.isArray(row) || row.length < 2) continue;
      blades.push({
        x: row[0],
        z: row[1],
        ry: row[2] ?? Math.random() * 6.28,
        s: row[3] ?? 1,
        hMul: row[4] ?? 1,
        wMul: row[5] ?? 1,
        phase: Math.random() * Math.PI * 2,
      });
    }
    rebuildInstances();
  }

  function update(t) {
    if (!group.visible || mesh.count === 0 || wind.strength <= 0.0005) return;
    const n = mesh.count;
    for (let i = 0; i < n; i++) {
      const b = blades[i];
      if (!b) continue;
      composeBlade(b, i, t);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  setVisible(gcfg.enabled !== false);

  return {
    group,
    mesh,
    blades,
    addBlade,
    paintDisk,
    eraseDisk,
    scatterRect,
    serialize,
    applyData,
    applyFromConfig,
    randomizeBladeStats,
    setColors,
    setVisible,
    setWind(v) { wind.strength = v; },
    setWindSpeed(v) { wind.speed = v; },
    setWindFlutter(v) { wind.flutter = v; },
    setWindDirection(x, z) {
      wind.dirX = x;
      wind.dirZ = z;
      windDir.set(x, z).normalize();
    },
    setShadowDarkness(v) {
      wind.shadowDarkness = v;
      material.userData.shadowDarkness = v;
    },
    setAlphaMap(tex) {
      if (!tex) return;
      alphaMap = tex;
      material.map = tex;
      material.alphaMap = tex;
      material.needsUpdate = true;
    },
    rebuildInstances,
    update,
  };
}