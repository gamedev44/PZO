import * as THREE from 'three/webgpu';
import { Fn, float, vec2, vec3, vec4, uniform, uv, pass, max, min, length, floor, sin, abs, dot, clamp, normalize, positionLocal, positionWorld, normalWorld, cameraPosition, screenCoordinate, time, step, mix, smoothstep, pow, sqrt } from 'three/tsl';
import { ign } from './tsl.js';
import { SHAFT_RENDER_PRESETS } from './config.js';

export const ROOF_Y = 4.96;
export const SKYLIGHT_ANCHORS = [
  [-5.6, 0.2], [-6.2, -2.6], [-3.6, -0.4], [-2.6, -3.2],
  [0.6, -2.4], [3.6, -1.6], [4.6, -3.0],
];
const ANCHORS = SKYLIGHT_ANCHORS;
const UP = new THREE.Vector3(0, 1, 0);
const FROM = new THREE.Vector3(0, -1, 0);
const CROSS_PLANES = 3;
const GODRAY_WINDOWS = 8;

function shaftOpacityNodes(intensity, ditherU, axialPow, normalPow, isoBoost, meshLike = false) {
  return Fn(() => {
    const dist = clamp(float(0.5).sub(positionLocal.y), 0, 1);
    const axial = float(1).sub(dist).pow(axialPow).mul(float(1).sub(dist.mul(0.5)));
    const view = normalize(cameraPosition.sub(positionWorld));
    const n = normalize(normalWorld);
    let soft = axial;
    if (meshLike) {
      const across = abs(positionLocal.x);
      const maxW = mix(float(0.06), float(0.48), dist);
      const taper = float(1).sub(smoothstep(maxW, maxW.add(0.14), across));
      const rim = abs(dot(n, view)).pow(normalPow).mul(0.32).add(0.68);
      soft = axial.mul(taper).mul(rim);
    } else {
      soft = axial.mul(abs(dot(n, view)).pow(normalPow).mul(0.35).add(0.65));
    }
    const drift = float(0.6).add(float(0.4).mul(sin(positionWorld.x.mul(6).add(time.mul(0.35))).mul(sin(positionWorld.z.mul(5).sub(time.mul(0.25))))));
    soft = soft.mul(drift).mul(intensity).mul(isoBoost);
    const dithered = step(ign(screenCoordinate), soft);
    return mix(soft, soft.mul(dithered), ditherU.mul(0.45));
  });
}

function addShaftDust(group, beams, B, cfg) {
  const N = B.dust | 0;
  if (N <= 0) return { dust: null, dustGeo: null, dustMat: null, along: null, angle: null, radial: null, beamOf: null, positions: null };
  const along = new Float32Array(N);
  const angle = new Float32Array(N);
  const radial = new Float32Array(N);
  const beamOf = new Uint16Array(N);
  for (let i = 0; i < N; i++) {
    along[i] = Math.random();
    angle[i] = Math.random() * Math.PI * 2;
    radial[i] = Math.sqrt(Math.random());
    beamOf[i] = i % beams.length;
  }
  const positions = new Float32Array(N * 3);
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: '#ffe3a8', size: cfg.shafts.dustSize, sizeAttenuation: true, transparent: true,
    opacity: cfg.shafts.dustOpacity, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  group.add(dust);
  return { dust, dustGeo, dustMat, along, angle, radial, beamOf, positions };
}

function tickDust(dt, s, beams, travel, dustState) {
  const { dustGeo, dustMat, along, angle, radial, beamOf, positions } = dustState;
  if (!positions || !dustGeo) return;
  if (dustMat) {
    dustMat.size = s.dustSize;
    dustMat.opacity = s.dustOpacity;
  }
  const step2 = dt * s.dustSpeed * 1.2;
  for (let i = 0; i < along.length; i++) {
    let f = along[i] + step2;
    if (f > 1) {
      f -= 1;
      angle[i] = Math.random() * Math.PI * 2;
      radial[i] = Math.sqrt(Math.random());
    }
    along[i] = f;
    const b = beams[beamOf[i]];
    const rad = THREE.MathUtils.lerp(0.25, 0.9, f) * 0.9 * radial[i];
    const c = Math.cos(angle[i]) * rad;
    const sn = Math.sin(angle[i]) * rad;
    const d = f * b.len;
    positions[i * 3] = b.top.x + travel.x * d + b.u.x * c + b.v.x * sn;
    positions[i * 3 + 1] = b.top.y + travel.y * d + b.u.y * c + b.v.y * sn;
    positions[i * 3 + 2] = b.top.z + travel.z * d + b.u.z * c + b.v.z * sn;
  }
  dustGeo.attributes.position.needsUpdate = true;
}

/** Potato / Low: crossed planes + basic opacity (no selective lights). */
function createMeshShafts(scene, cfg, B) {
  const group = new THREE.Group();
  scene.add(group);

  const intensity = uniform(cfg.shafts.intensity);
  const ditherU = uniform(cfg.shafts.ditherStrength);
  const axialPow = uniform(cfg.shafts.axialFalloff ?? 1.45);
  const normalPow = uniform(cfg.shafts.normalFalloff ?? 1.35);
  const isoBoost = uniform(1);

  const beamMat = new THREE.MeshBasicNodeMaterial();
  beamMat.colorNode = vec3(1.0, 0.86, 0.6);
  beamMat.opacityNode = shaftOpacityNodes(intensity, ditherU, axialPow, normalPow, isoBoost, true)();
  beamMat.transparent = true;
  beamMat.depthWrite = false;
  beamMat.blending = THREE.AdditiveBlending;
  beamMat.side = THREE.DoubleSide;

  const beamGeo = new THREE.PlaneGeometry(1, 1, 1, 6);
  const beams = ANCHORS.map(([x, z]) => ({
    top: new THREE.Vector3(x, ROOF_Y, z),
    u: new THREE.Vector3(1, 0, 0),
    v: new THREE.Vector3(0, 0, 1),
    len: 1,
  }));

  const beamMesh = new THREE.InstancedMesh(beamGeo, beamMat, beams.length * CROSS_PLANES);
  beamMesh.frustumCulled = false;
  group.add(beamMesh);

  const dustState = addShaftDust(group, beams, B, cfg);
  const dummy = new THREE.Object3D();

  function update(dt, travel, s, isIso = false) {
    intensity.value = s.intensity;
    ditherU.value = s.ditherStrength;
    axialPow.value = s.axialFalloff ?? 1.45;
    normalPow.value = s.normalFalloff ?? 1.35;
    isoBoost.value = isIso ? (s.isoBoost ?? 1.45) : 1;

    for (let i = 0; i < beams.length; i++) {
      const b = beams[i];
      const len = Math.max(0.5, -b.top.y / Math.min(-0.05, travel.y));
      b.len = len;
      dummy.position.copy(b.top).addScaledVector(travel, len / 2);
      dummy.scale.set(1, len, 1);
      for (let c = 0; c < CROSS_PLANES; c++) {
        dummy.quaternion.setFromUnitVectors(FROM, travel);
        dummy.rotateY((c * Math.PI) / CROSS_PLANES);
        dummy.updateMatrix();
        beamMesh.setMatrixAt(i * CROSS_PLANES + c, dummy.matrix);
      }
      b.u.crossVectors(travel, UP);
      if (b.u.lengthSq() < 1e-4) b.u.set(1, 0, 0);
      b.u.normalize();
      b.v.crossVectors(travel, b.u).normalize();
    }
    beamMesh.instanceMatrix.needsUpdate = true;
    tickDust(dt, s, beams, travel, dustState);
  }

  function setBeamVisible(on) {
    beamMesh.visible = on;
    if (dustState.dust) dustState.dust.visible = on;
  }
  setBeamVisible(true);

  return { group, update, setBeamVisible };
}

/** Medium+ / High: Glasshouse cones at roof anchors + real down spotlights (lit room + visible shafts). */
function createCustomShafts(scene, cfg, B) {
  const group = new THREE.Group();
  scene.add(group);

  const intensity = uniform(cfg.shafts.intensity);
  const ditherU = uniform(cfg.shafts.ditherStrength);
  const axialPow = uniform(cfg.shafts.axialFalloff ?? 1.45);
  const normalPow = uniform(cfg.shafts.normalFalloff ?? 1.35);
  const isoBoost = uniform(1);

  const beamMat = new THREE.MeshBasicNodeMaterial();
  beamMat.colorNode = vec3(1.0, 0.86, 0.6);
  beamMat.opacityNode = shaftOpacityNodes(intensity, ditherU, axialPow, normalPow, isoBoost, false)();
  beamMat.transparent = true;
  beamMat.depthWrite = false;
  beamMat.blending = THREE.AdditiveBlending;
  beamMat.side = THREE.DoubleSide;

  const seg = B.shaftSegments ?? 22;
  const coneGeo = new THREE.CylinderGeometry(0.25, 0.9, 1, seg, 1, true);
  const dist = cfg.lamps.skylightDistance ?? 11;
  const beams = [];

  for (const [x, z] of ANCHORS) {
    const top = new THREE.Vector3(x, ROOF_Y, z);
    const spot = new THREE.SpotLight(0xffe8c8, 0, dist, Math.PI / 4.8, 0.38, 1.1);
    spot.position.copy(top);
    spot.target.position.set(x, 0, z);
    spot.castShadow = false;
    group.add(spot, spot.target);

    const mesh = new THREE.Mesh(coneGeo, beamMat);
    group.add(mesh);
    beams.push({
      mesh, spot, top,
      u: new THREE.Vector3(1, 0, 0),
      v: new THREE.Vector3(0, 0, 1),
      len: 1,
    });
  }

  const dustState = addShaftDust(group, beams, B, cfg);

  function updateSpotIntensities(s) {
    const on = cfg.lamps.skylights && s.enabled;
    const base = cfg.lamps.skylightIntensity ?? 6.5;
    const li = on ? base * (s.intensity / 1.48) : 0;
    for (const b of beams) b.spot.intensity = li;
  }

  function update(dt, travel, s, isIso = false) {
    intensity.value = s.intensity;
    ditherU.value = s.ditherStrength;
    axialPow.value = s.axialFalloff ?? 1.45;
    normalPow.value = s.normalFalloff ?? 1.35;
    isoBoost.value = isIso ? (s.isoBoost ?? 1.45) : 1;
    updateSpotIntensities(s);

    for (const b of beams) {
      const len = Math.max(0.5, -b.top.y / Math.min(-0.05, travel.y));
      b.len = len;
      b.mesh.quaternion.setFromUnitVectors(FROM, travel);
      b.mesh.scale.set(1, len, 1);
      b.mesh.position.copy(b.top).addScaledVector(travel, len / 2);
      b.spot.position.copy(b.top);
      b.spot.target.position.copy(b.top).addScaledVector(travel, len);
      b.u.crossVectors(travel, UP);
      if (b.u.lengthSq() < 1e-4) b.u.set(1, 0, 0);
      b.u.normalize();
      b.v.crossVectors(travel, b.u).normalize();
    }
    tickDust(dt, s, beams, travel, dustState);
  }

  function setBeamVisible(on) {
    for (const b of beams) b.mesh.visible = on;
    if (dustState.dust) dustState.dust.visible = on;
  }

  function setAnchorLightsVisible(on) {
    const use = on && cfg.lamps.skylights;
    for (const b of beams) b.spot.visible = use;
  }

  setBeamVisible(true);
  setAnchorLightsVisible(true);

  return { group, update, setBeamVisible, setAnchorLightsVisible };
}

export function createShafts(scene, cfg, B) {
  const tier = cfg.buildPreset || (SHAFT_RENDER_PRESETS[cfg.quality] ? cfg.quality : 'high');
  const mode = cfg.shafts.renderMode || SHAFT_RENDER_PRESETS[tier] || 'custom';
  if (mode === 'custom') return createCustomShafts(scene, cfg, B);
  return createMeshShafts(scene, cfg, B);
}


export function createPipeline(renderer, scene, camera, cfg, lens = null) {
  const post = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const sceneTex = scenePass.getTextureNode();
  const playerPass = lens?.playerCamera ? pass(scene, lens.playerCamera) : null;
  if (playerPass) {
    playerPass.clear = true;
    if (playerPass.clearColor) playerPass.clearColor.set(0x000000);
    if ('clearAlpha' in playerPass) playerPass.clearAlpha = 0;
  }
  const playerTex = playerPass?.getTextureNode();

  const lensCenter = uniform(new THREE.Vector2(0.5, 0.5));
  const lensRadius = uniform(0.1);
  const lensAspect = uniform(new THREE.Vector2(0.09, 0.13));
  const lensStrength = uniform(0);
  const lensEdge = uniform(0.02);
  const lensDither = uniform(0.75);
  const lensRimDark = uniform(0.38);
  const lensUniforms = playerTex
    ? {
      center: lensCenter, radius: lensRadius, aspect: lensAspect, strength: lensStrength,
      edge: lensEdge, dither: lensDither, rimDark: lensRimDark,
    }
    : null;

  const sunUV = uniform(new THREE.Vector2(0.5, 0.5));
  const visible = uniform(0);
  const gIntensity = uniform(cfg.godRays.intensity);
  const gDecay = uniform(cfg.godRays.decay);
  const gDensity = uniform(cfg.godRays.density);
  const gThreshold = uniform(cfg.godRays.threshold);
  const gLevels = uniform(cfg.godRays.levels);
  const gDither = uniform(cfg.godRays.dither);
  const gColor = uniform(new THREE.Color(cfg.godRays.color));
  const gReach = uniform(cfg.godRays.reach);
  const gWinMix = uniform(cfg.godRays.windowRays ? 1 : 0);
  const gSunMix = uniform(cfg.godRays.sunRays ? 1 : 0);
  const gMarchSteps = uniform(8);
  const gGlassMin = uniform(1.02);
  const excludeUV = uniform(new THREE.Vector2(-10, -10));
  const excludeR = uniform(0.11);
  const winUV = Array.from({ length: GODRAY_WINDOWS }, () => uniform(new THREE.Vector2(0.5, 0.5)));
  const winActive = uniform(0);
  const pxEnabled = uniform(cfg.pixelate.enabled ? 1 : 0);
  const pxSizeScene = uniform(Math.max(1, cfg.pixelate.pixelSizeNear ?? cfg.pixelate.pixelSize));
  const pxSizeLight = uniform(Math.max(1, cfg.pixelate.lightPixelSize ?? 4.5));
  const pxLightLumaMin = uniform(cfg.pixelate.lightLumaMin ?? 0.34);
  const pxNormalEdge = uniform(cfg.pixelate.normalEdgeStrength);
  const pxDepthEdge = uniform(cfg.pixelate.depthEdgeStrength);
  const pxEdgeSkipLuma = uniform(cfg.pixelate.edgeSkipLuma ?? 0.42);
  const pxScreen = uniform(new THREE.Vector2(window.innerWidth, window.innerHeight));
  let built = 0;
  let builtStyle = 'none';

  const portalMaskAt = Fn(([coord]) => {
    const d = coord.sub(lensCenter);
    const r = sqrt(pow(d.x.div(lensAspect.x), 2).add(pow(d.y.div(lensAspect.y), 2)));
    const hole = float(1).sub(smoothstep(lensRadius.sub(lensEdge), lensRadius, r));
    return mix(hole, step(ign(screenCoordinate), hole), lensDither).mul(lensStrength);
  });

  const beautyAt = playerTex
    ? Fn(([coord]) => {
      const sceneCol = sceneTex.sample(coord);
      const playerCol = playerTex.sample(coord);
      const hole = portalMaskAt(coord);
      const d = coord.sub(lensCenter);
      const r = sqrt(pow(d.x.div(lensAspect.x), 2).add(pow(d.y.div(lensAspect.y), 2)));
      const rimBand = smoothstep(lensRadius.sub(lensEdge.mul(float(1.4))), lensRadius.sub(lensEdge.mul(0.35)), r)
        .mul(float(1).sub(smoothstep(lensRadius.sub(lensEdge), lensRadius, r)));
      const lum = dot(playerCol.rgb, vec3(0.2126, 0.7152, 0.0722));
      const playerMask = hole.mul(max(playerCol.a, smoothstep(float(0.04), float(0.16), lum)));
      const sceneDim = sceneCol.mul(float(1).sub(hole.mul(lensRimDark)));
      const rimCol = vec3(0.12, 0.09, 0.06).mul(rimBand).mul(lensStrength);
      return mix(sceneDim.add(rimCol), playerCol, playerMask);
    })
    : Fn(([coord]) => sceneTex.sample(coord));

  const applyPixelate = Fn(() => {
    const uvN = uv();
    const on = step(float(0.5), pxEnabled);
    const luma3 = vec3(0.299, 0.587, 0.114);
    const pre = beautyAt(uvN);
    const bright = smoothstep(pxLightLumaMin, float(0.92), dot(pre.rgb, luma3));
    const block = mix(pxSizeScene, pxSizeLight, bright);
    const grid = pxScreen.div(block);
    const cell = floor(uvN.mul(grid)).add(0.5).div(grid);
    const sampleUV = mix(uvN, cell, on);
    const texel = beautyAt(sampleUV);
    const edgeOn = on.mul(step(float(0.001), max(pxDepthEdge, pxNormalEdge)));
    const px = vec2(1, 1).div(grid);
    const c = dot(texel.rgb, luma3);
    const l = dot(beautyAt(sampleUV.sub(vec2(px.x, 0))).rgb, luma3);
    const r = dot(beautyAt(sampleUV.add(vec2(px.x, 0))).rgb, luma3);
    const u = dot(beautyAt(sampleUV.add(vec2(0, px.y))).rgb, luma3);
    const d = dot(beautyAt(sampleUV.sub(vec2(0, px.y))).rgb, luma3);
    const dei = smoothstep(float(0.03), float(0.1), abs(c.sub(l)).add(abs(c.sub(r))).add(abs(c.sub(u))).add(abs(c.sub(d))));
    const nei = smoothstep(float(0.06), float(0.14), abs(c.sub(l)).add(abs(c.sub(r))));
    const depthTerm = float(1).sub(pxDepthEdge.mul(dei));
    const normalTerm = float(1).add(pxNormalEdge.mul(nei));
    let edgeStrength = mix(float(1), depthTerm.mul(normalTerm), edgeOn);
    const skip = smoothstep(pxEdgeSkipLuma.sub(float(0.12)), pxEdgeSkipLuma.add(float(0.18)), c);
    edgeStrength = mix(edgeStrength, float(1), skip);
    return texel.mul(edgeStrength);
  });

  const beautyOnly = Fn(() => beautyAt(uv()));

  const buildNoRays = () => {
    post.outputNode = applyPixelate();
    post.needsUpdate = true;
    built = 0;
    builtStyle = 'none';
  };

  const buildClassic = (n) => {
    const uvN = uv();
    const jitter = ign(screenCoordinate);
    const baseTex = applyPixelate();
    const sunOn = gSunMix;
    const dv = uvN.sub(sunUV).mul(gDensity);
    const len = max(length(dv), float(0.0001));
    const stepV = dv.mul(min(len, gReach).div(len)).div(float(n));
    let acc = vec3(0);
    let weight = float(1);
    let weightSum = float(0);
    for (let i = 0; i < n; i++) {
      const p = uvN.sub(stepV.mul(float(i).add(jitter)));
      acc = acc.add(max(sceneTex.sample(p).rgb.sub(vec3(gThreshold)), vec3(0)).mul(weight));
      weightSum = weightSum.add(weight);
      weight = weight.mul(gDecay);
    }
    let rays = acc.div(weightSum).mul(gColor).mul(gIntensity).mul(visible).mul(sunOn);
    for (let w = 0; w < GODRAY_WINDOWS; w++) {
      const on = step(float(w), winActive).mul(gWinMix);
      const dvw = uvN.sub(winUV[w]).mul(gDensity);
      const lenW = max(length(dvw), float(0.0001));
      const stepW = dvw.mul(min(lenW, gReach).div(lenW)).div(float(n));
      let accW = vec3(0);
      let wt = float(1);
      let wtSum = float(0);
      for (let i = 0; i < n; i++) {
        const p = uvN.sub(stepW.mul(float(i).add(jitter)));
        accW = accW.add(max(sceneTex.sample(p).rgb.sub(vec3(gThreshold)), vec3(0)).mul(wt));
        wtSum = wtSum.add(wt);
        wt = wt.mul(gDecay);
      }
      rays = rays.add(accW.div(wtSum).mul(gColor).mul(gIntensity).mul(on));
    }
    const quantised = floor(rays.mul(gLevels).add(vec3(ign(screenCoordinate).mul(gDither)))).div(gLevels);
    post.outputNode = baseTex.add(vec4(quantised, 0));
    post.needsUpdate = true;
    built = n;
    builtStyle = 'classic';
  };

  const buildGood = (nTotal) => {
    gMarchSteps.value = Math.max(6, Math.min(28, Math.floor(nTotal * 0.55)));
    const uvN = uv();
    const jitter = ign(screenCoordinate);
    const baseTex = applyPixelate();
    const steps = gMarchSteps;

    const marchFrom = Fn(([origin]) => {
      const glassLum = dot(sceneTex.sample(origin).rgb, vec3(0.299, 0.587, 0.114));
      const gate = smoothstep(gGlassMin, gGlassMin.add(float(0.22)), glassLum);
      const dv = uvN.sub(origin);
      const len = max(length(dv), float(0.0001));
      const stepV = dv.mul(min(len.mul(gDensity), gReach)).div(len).div(steps);
      let acc = vec3(0);
      let weight = float(1);
      let weightSum = float(0);
      for (let i = 0; i < 40; i++) {
        const active = step(float(i), steps);
        const p = origin.add(stepV.mul(float(i).add(jitter)));
        const awayPlayer = float(1).sub(smoothstep(float(0), excludeR, length(p.sub(excludeUV))));
        const samp = max(sceneTex.sample(p).rgb.sub(vec3(gThreshold)), vec3(0)).mul(awayPlayer);
        acc = acc.add(samp.mul(weight).mul(active));
        weightSum = weightSum.add(weight.mul(active));
        weight = weight.mul(gDecay);
      }
      return acc.div(max(weightSum, float(0.0001))).mul(gate);
    });

    let rays = marchFrom(sunUV).mul(visible).mul(gSunMix);
    for (let w = 0; w < GODRAY_WINDOWS; w++) {
      const on = step(float(w), winActive).mul(gWinMix);
      rays = rays.add(marchFrom(winUV[w]).mul(on));
    }
    rays = rays.mul(gColor).mul(gIntensity);
    const quantised = floor(rays.mul(gLevels).add(vec3(ign(screenCoordinate).mul(gDither)))).div(gLevels);
    post.outputNode = baseTex.add(vec4(quantised, 0));
    post.needsUpdate = true;
    built = nTotal;
    builtStyle = 'good';
  };

  const bootGod = cfg.godRays;
  if (bootGod.enabled && bootGod.style === 'good') buildGood(Math.max(8, bootGod.samples | 0));
  else if (bootGod.enabled && bootGod.samples > 0) buildClassic(Math.max(1, Math.floor(bootGod.samples)));
  else buildNoRays();

  const dirToSun = new THREE.Vector3();
  const far = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const proj = new THREE.Vector3();

  function update(travel, g, px, windowPoints = [], camera, excludeWorld = null) {
    const wantGood = g.enabled && g.style === 'good';
    const wantClassic = g.enabled && g.style !== 'good' && g.samples > 0;
    const mode = wantGood ? 'good' : (wantClassic ? 'classic' : 'none');
    const n = wantGood ? Math.max(8, g.samples | 0) : (wantClassic ? Math.max(1, Math.floor(g.samples)) : 0);
    if (mode !== builtStyle || n !== built) {
      if (mode === 'none') buildNoRays();
      else if (mode === 'good') buildGood(n);
      else buildClassic(n);
    }
    gWinMix.value = g.windowRays ? 1 : 0;
    gSunMix.value = g.sunRays ? 1 : 0;
    if (g.windowRays && camera && windowPoints.length) {
      const count = Math.min(GODRAY_WINDOWS, windowPoints.length);
      winActive.value = count;
      for (let i = 0; i < GODRAY_WINDOWS; i++) {
        if (i < count) {
          proj.copy(windowPoints[i]).project(camera);
          winUV[i].value.set(proj.x * 0.5 + 0.5, proj.y * 0.5 + 0.5);
        }
      }
    } else {
      winActive.value = 0;
    }
    if (excludeWorld && camera) {
      proj.copy(excludeWorld).project(camera);
      excludeUV.value.set(proj.x * 0.5 + 0.5, proj.y * 0.5 + 0.5);
    } else {
      excludeUV.value.set(-10, -10);
    }
    pxEnabled.value = px.enabled ? 1 : 0;
    pxSizeScene.value = Math.max(1, px.scenePixelSize ?? px.pixelSizeNear ?? px.pixelSize);
    pxSizeLight.value = Math.max(1, px.lightPixelSize ?? 4.5);
    pxLightLumaMin.value = px.lightLumaMin ?? 0.34;
    pxNormalEdge.value = px.normalEdgeStrength;
    pxDepthEdge.value = px.depthEdgeStrength;
    pxEdgeSkipLuma.value = px.edgeSkipLuma ?? 0.42;
    gIntensity.value = g.intensity;
    gDecay.value = g.decay;
    gDensity.value = g.density;
    gThreshold.value = g.threshold;
    gLevels.value = Math.max(2, g.levels);
    gDither.value = g.dither;
    gColor.value.set(g.color);
    gReach.value = g.reach;
    gGlassMin.value = g.glassMin ?? 1.02;

    // The sun sits far away along -travel. Project it to find where the rays converge.
    dirToSun.copy(travel).negate();
    far.copy(camera.position).addScaledVector(dirToSun, 300).project(camera);
    camera.getWorldDirection(forward);
    const facing = forward.dot(dirToSun) > 0 ? 1 : 0;
    const off = Math.max(Math.abs(far.x), Math.abs(far.y));
    const fade = THREE.MathUtils.clamp(1 - (off - 1) * 0.25, 0, 1);
    sunUV.value.set(far.x * 0.5 + 0.5, far.y * 0.5 + 0.5);
    visible.value = g.enabled ? facing * fade : 0;
  }

  function setScreenSize(w, h) {
    pxScreen.value.set(w, h);
  }

  const render = () => {
    if (playerPass && lensUniforms) {
      const active = lensUniforms.strength.value > 0.002;
      if ('enabled' in playerPass) playerPass.enabled = active;
      else if ('visible' in playerPass) playerPass.visible = active;
    }
    post.render();
  };

  return { post, update, render, lensUniforms, setScreenSize };
}
