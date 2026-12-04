import * as THREE from 'three/webgpu';
import { lights, normalView, uniform } from 'three/tsl';
import { LightProbeGrid } from 'three/addons/lighting/LightProbeGrid.js';
import { LightProbeGridHelper } from 'three/addons/helpers/LightProbeGridHelper.js';
import { GLOW_CENTER, instanceSpots, scatterSpots } from './room.js';

const DEG = Math.PI / 180;

// Unit vector for the direction the sun's light travels, from elevation and azimuth in degrees.
export function sunTravel(elevation, azimuth) {
  const e = elevation * DEG;
  const a = azimuth * DEG;
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), -Math.sin(e), Math.cos(a) * Math.cos(e));
}

// Custom lighting model for the bioluminescent fern patch. Direct light comes only from the
// selective spore lights and is shaded with a fixed albedo. Indirect light (probes and the
// environment) keeps the physical model, so the patch never goes pitch black between spores.
export class GlowLightingModel extends THREE.PhysicalLightingModel {
  constructor(albedo) {
    super();
    this.albedo = albedo;
  }
  direct({ lightDirection, lightColor, reflectedLight }) {
    const ndl = normalView.dot(lightDirection).clamp();
    reflectedLight.directDiffuse.addAssign(lightColor.mul(this.albedo).mul(ndl));
  }
}

/** Skylight cones: only assigned spot lights contribute (webgpu_lights_custom pattern). */
export class ShaftLightingModel extends THREE.LightingModel {
  direct({ lightColor, reflectedLight }) {
    reflectedLight.directDiffuse.addAssign(lightColor);
  }
}

export function buildLighting(scene, B, cfg) {
  const L = {
    travel: sunTravel(cfg.sun.elevation, cfg.sun.azimuth),
    probes: { left: null, right: null, helperL: null, helperR: null, streamer: null },
  };

  // Key light and shadow frustum, as in the walk example: both follow the player.
  L.follow = new THREE.Group();
  scene.add(L.follow);
  L.sun = new THREE.DirectionalLight(cfg.sun.color, cfg.sun.intensity);
  L.sun.shadow.mapSize.set(B.shadowMap, B.shadowMap);
  L.follow.add(L.sun, L.sun.target);

  // Floor bulb from the walk example, with its emissive globe.
  L.bulb = new THREE.PointLight(0xffee88, cfg.lamps.bulb, 500, 2);
  L.bulb.position.set(1, 0.1, -3);
  L.bulb.add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.98, 0.8).multiplyScalar(4) })));
  scene.add(L.bulb);

  // Ceiling lamps from the light probe example, one per wing.
  const ceilingLamp = (x, color) => {
    const p = new THREE.PointLight(color, cfg.lamps.ceiling);
    p.position.set(x, 4.5, 0);
    p.shadow.mapSize.setScalar(256);
    p.shadow.radius = 6;
    p.shadow.bias = -0.002;
    p.shadow.normalBias = 0.05;
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 12, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.8) }),
    );
    p.add(bulb);
    scene.add(p);
    return p;
  };
  L.warm = ceilingLamp(-4, cfg.lamps.warm);
  L.cool = ceilingLamp(4, cfg.lamps.cool);

  // Spore lights: small coloured orbiting lights that only feed the custom-lit fern patch.
  L.spores = ['#ffb347', '#47e7ff', '#7dff6a'].map((hex) => {
    const p = new THREE.PointLight(hex, 0, 4, 2);
    p.add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(3) })));
    scene.add(p);
    return p;
  });
  L.glowAlbedo = uniform(new THREE.Color('#2f7a4b'));
  L.glowLights = lights(L.spores).context({ lightingModel: new GlowLightingModel(L.glowAlbedo) });
  L.glowMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0 });
  L.glowMat.color.set('#2f7a4b');
  L.glowMat.lightsNode = L.glowLights;

  updateSun(L, cfg);
  return L;
}

const SPORE_PALETTE_STREET = ['#ffe8b8', '#ffd88a', '#fff0cc'];

function makeSporePoint(parent, hex, { street = false } = {}) {
  const p = new THREE.PointLight(hex, 0, street ? 10 : 6, street ? 1.75 : 1.85);
  if (street) {
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xfff3c9, transparent: true, opacity: 0.92 }),
    );
    p.add(bulb);
  } else {
    p.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(0.035, 10, 6),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(3) }),
      ),
    );
    parent.add(p);
  }
  p.position.set(0, 0, 0);
  p.layers.enable(1);
  return p;
}

/** Neighborhood: parent glow/spore lights to each lamp head mount (moves with the pole). */
export function mountSporesOnStreetLamps(L, scene, mounts) {
  if (!mounts?.length) return;
  for (const p of L.spores) {
    p.removeFromParent();
    if (p.parent === scene) scene.remove(p);
  }
  L.streetLampMounts = mounts;
  L.streetLampAnchors = null;
  L.spores = mounts.map((mount, i) => {
    const hex = SPORE_PALETTE_STREET[i % SPORE_PALETTE_STREET.length];
    const p = makeSporePoint(mount, hex, { street: true });
    mount.add(p);
    return p;
  });
  L.glowLights = lights(L.spores).context({ lightingModel: new GlowLightingModel(L.glowAlbedo) });
  L.glowMat.lightsNode = L.glowLights;
}

/** Player lens pass uses camera layer 1; lights must match or the character renders black. */
export function enableLensLightLayers(scene, L) {
  scene.traverse((o) => {
    if (o.isLight) o.layers.enable(1);
  });
  for (const key of ['left', 'right']) {
    const grid = L.probes[key];
    if (grid) grid.layers.enable(1);
  }
}

function glowCenterOf(world) {
  return world?.glowCenter ?? GLOW_CENTER;
}

export function buildGlowPatch(scene, world, L, B) {
  const gc = glowCenterOf(world);
  const spots = scatterSpots(world, B.glow, { x: gc.x, z: gc.z, radius: world?.glowRadius ?? 1.3 });
  const geo = new THREE.ConeGeometry(0.06, 1, 5);
  geo.translate(0, 0.5, 0);
  const mesh = instanceSpots(spots, geo, L.glowMat, { sMin: 0.6, sMax: 1.2, palette: ['#2f7a4b', '#3f9a5e', '#5fc27a'] });
  scene.add(mesh);
  return mesh;
}

// Places the sun's shadow box and keeps the light's direction in sync with the settings.
export function updateSun(L, cfg) {
  L.travel.copy(sunTravel(cfg.sun.elevation, cfg.sun.azimuth));
  L.sun.position.copy(L.travel).multiplyScalar(-6.16);
  const c = L.sun.shadow.camera;
  const e = cfg.sun.extent;
  if (c.right !== e || c.near !== 3) {
    c.left = c.bottom = -e;
    c.right = c.top = e;
    c.near = 3;
    c.far = 8;
    c.updateProjectionMatrix();
  }
}

// Per-frame lighting state: live colours and intensities, spore orbits, probe visibility.
export function updateLighting(L, cfg, t, glowCenter) {
  const gc = glowCenter ?? L.glowCenter ?? GLOW_CENTER;
  updateSun(L, cfg);
  L.sun.color.set(cfg.sun.color);
  L.sun.intensity = cfg.sun.intensity;
  L.sun.castShadow = cfg.renderer.shadows;

  L.bulb.intensity = cfg.lamps.bulb;
  L.bulb.castShadow = cfg.lamps.shadows;
  for (const lamp of [L.warm, L.cool]) lamp.castShadow = cfg.lamps.shadows;
  L.warm.color.set(cfg.lamps.warm);
  L.cool.color.set(cfg.lamps.cool);
  L.warm.intensity = cfg.lamps.ceiling;
  L.cool.intensity = cfg.lamps.ceiling;

  const on = cfg.glow.enabled ? 1 : 0;
  if (L.streetLampMounts?.length) {
    L.spores.forEach((p, i) => {
      const flick = 1 + Math.sin(t * 2.4 + i * 0.9) * 0.04;
      const glowMul = cfg.glow.intensity * on * flick;
      p.intensity = 1.1 * glowMul + 6 * on;
      const mount = L.streetLampMounts[i];
      if (mount) {
        const street = mount.children.find((c) => c.isPointLight && c !== p);
        if (street) {
          if (street.userData?.editorLampIntensity != null) {
            street.intensity = street.userData.editorLampIntensity;
          } else {
            street.intensity = 8 + 3 * on;
          }
          if (street.userData?.editorLampDistance != null) {
            street.distance = street.userData.editorLampDistance;
          }
        }
      }
    });
  } else {
    const R = cfg.glow.radius;
    L.spores.forEach((p, i) => {
      const ang = t * cfg.glow.speed + i * 2.094;
      p.position.set(gc.x + Math.cos(ang) * R * 0.6, 0.9 + Math.sin(t * 0.9 + i * 1.7) * 0.35, gc.z + Math.sin(ang) * R * 0.6);
      p.intensity = cfg.glow.intensity * on;
    });
  }

  const P = L.probes;
  if (P.streamer) {
    P.streamer.applyConfig(cfg);
  } else if (P.left) {
    P.left.visible = cfg.probes.gi;
    if (P.right) P.right.visible = cfg.probes.gi;
    P.left.intensity = cfg.probes.intensity;
    if (P.right) P.right.intensity = cfg.probes.intensity;
    if (P.helperL) P.helperL.visible = cfg.probes.helper && cfg.probes.gi;
    if (P.helperR) P.helperR.visible = cfg.probes.helper && cfg.probes.gi;
  }
}

export function disposeProbes(L, scene) {
  const P = L.probes;
  for (const key of ['left', 'right', 'helperL', 'helperR']) {
    const node = P[key];
    if (!node) continue;
    scene.remove(node);
    if (typeof node.dispose === 'function') node.dispose();
    P[key] = null;
  }
}

// Light probe bake, following the light probe example: remove, bake each bounce, re-add after
// the direct pass so later bounces see the other wing through the doorway. Heavy, moving
// objects (crowd, lab, shafts) are hidden during the capture and restored afterwards.
/** Single grid filling the level (no streaming / no runtime rebake). */
export async function bakeGlobalProbe(L, renderer, scene, cfg, layout, hide = []) {
  const P = L.probes;
  if (P.streamer) return false;
  const hidden = hide.filter((o) => o && o.visible);
  for (const o of hidden) o.visible = false;

  for (const key of ['left', 'right']) {
    const v = P[key];
    if (v) {
      scene.remove(v);
      v.dispose();
      P[key] = null;
    }
  }
  if (P.helperL) P.helperL.visible = false;
  if (P.helperR) P.helperR.visible = false;

  const [rx, ry, rz] = layout.resolution;
  const grid = new LightProbeGrid(layout.size.x, layout.size.y, layout.size.z, rx, ry, rz);
  grid.position.copy(layout.position);
  grid.intensity = cfg.probes.intensity;
  grid.priority = 10;

  const cubemap = cfg.probes.cubemap ?? 16;
  const far = layout.bakeFar ?? cfg.probes.bakeFar ?? 24;
  const bounces = cfg.probes.bounces ?? 1;

  for (let pass = 0; pass <= bounces; pass++) {
    await grid.bake(renderer, scene, {
      cubemapSize: cubemap,
      near: 0.1,
      far,
      pass,
    });
    if (pass === 0) scene.add(grid);
  }

  P.left = grid;
  P.right = null;
  P.left.visible = cfg.probes.gi;

  if (!P.helperL) {
    P.helperL = new LightProbeGridHelper(P.left);
    scene.add(P.helperL);
    P.helperR = null;
  } else {
    P.helperL.probes = P.left;
    P.helperL.update();
  }
  P.helperL.visible = cfg.probes.helper && cfg.probes.gi;

  for (const o of hidden) o.visible = true;
  return true;
}

export async function bakeProbes(L, renderer, scene, cfg, hide = []) {
  const P = L.probes;
  const res = cfg.probes.resolution;
  const hidden = hide.filter((o) => o && o.visible);
  for (const o of hidden) o.visible = false;

  for (const v of [P.left, P.right]) {
    if (v) {
      scene.remove(v);
      v.dispose();
    }
  }
  if (P.helperL) P.helperL.visible = false;
  if (P.helperR) P.helperR.visible = false;

  P.left = new LightProbeGrid(8, 5, 8, res, res, res);
  const lp = L.probeLeftPos ?? new THREE.Vector3(-4, 2.5, 0);
  const rp = L.probeRightPos ?? new THREE.Vector3(4, 2.5, 0);
  P.left.position.copy(lp);
  P.right = new LightProbeGrid(8, 5, 8, res, res, res);
  P.right.position.copy(rp);
  P.left.intensity = cfg.probes.intensity;
  P.right.intensity = cfg.probes.intensity;

  for (let pass = 0; pass <= cfg.probes.bounces; pass++) {
    const opts = { cubemapSize: cfg.probes.cubemap, near: 0.05, far: 20, pass };
    P.left.bake(renderer, scene, opts);
    P.right.bake(renderer, scene, opts);
    if (pass === 0) {
      scene.add(P.left);
      scene.add(P.right);
    }
  }
  P.left.visible = cfg.probes.gi;
  P.right.visible = cfg.probes.gi;

  if (!P.helperL) {
    P.helperL = new LightProbeGridHelper(P.left);
    P.helperR = new LightProbeGridHelper(P.right);
    scene.add(P.helperL, P.helperR);
  } else {
    P.helperL.probes = P.left;
    P.helperL.update();
    P.helperR.probes = P.right;
    P.helperR.update();
  }
  P.helperL.visible = cfg.probes.helper;
  P.helperR.visible = cfg.probes.helper;

  for (const o of hidden) o.visible = true;
  return true;
}
