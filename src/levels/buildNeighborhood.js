/**
 * Suburban Knox block — same world contract as buildRoom (colliders, glow, probes).
 */
import * as THREE from 'three/webgpu';

import {
  NEIGHBORHOOD_GLOW_CENTER, NEIGHBORHOOD_HOUSES, NEIGHBORHOOD_TREES, NEIGHBORHOOD_ROAD_ANGLE,
  neighborhoodStreetLampsLocal,
} from './neighborhoodLayout.js';

export { NEIGHBORHOOD_ROAD_ANGLE, NEIGHBORHOOD_GLOW_CENTER } from './neighborhoodLayout.js';

function makeNoiseTexture(baseRGB, grain, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(256, 256);
  let seed = baseRGB[0] * 97 + baseRGB[1] * 31 + baseRGB[2] * 13 + grain;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < img.data.length; i += 4) {
    const delta = (rand() - 0.5) * grain;
    img.data[i] = Math.max(0, Math.min(255, baseRGB[0] + delta));
    img.data[i + 1] = Math.max(0, Math.min(255, baseRGB[1] + delta));
    img.data[i + 2] = Math.max(0, Math.min(255, baseRGB[2] + delta));
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function pushBox(boxes, x, z, hw, hd) {
  boxes.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd });
}

export const STREET_LAMP_TWEAK_GROUP = 'tg-street-lamps';

export function buildNeighborhood(scene, { cfg, B, fluffy = null }) {
  const roadAngle = NEIGHBORHOOD_ROAD_ANGLE;
  const world = {
    colliders: { boxes: [], circles: [] },
    planterTops: [],
    cutaway: [],
    godrayWindows: [],
    occluders: [],
    roof: new THREE.Group(),
    tableTop: null,
    plants: null,
    glowCenter: NEIGHBORHOOD_GLOW_CENTER,
    glowRadius: 2.8,
    roadAngle,
    editables: [],
    paint: () => {},
  };

  function registerEditable(id, label, object, kind = 'level') {
    if (!object) return;
    world.editables.push({ id, label, object, kind });
    object.userData.editorId = id;
    object.userData.editorLabel = label;
    object.userData.editorKind = kind;
  }
  world.roof.visible = false;
  scene.add(world.roof);

  const { boxes } = world.colliders;
  const grassTex = makeNoiseTexture([31, 44, 32], 24, 28, 28);
  const roadTex = makeNoiseTexture([46, 52, 61], 28, 22, 2);
  const roofTex = makeNoiseTexture([24, 28, 36], 18, 4, 4);
  const sidingTex = makeNoiseTexture([128, 136, 146], 18, 3, 2);
  const concreteTex = makeNoiseTexture([102, 108, 114], 20, 4, 2);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 180),
    new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.94, metalness: 0.04 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = 'NeighborhoodGround';
  scene.add(ground);
  world.ground = ground;

  const roadGroup = new THREE.Group();
  roadGroup.position.set(0, 0.03, 0);
  roadGroup.rotation.y = roadAngle;
  const asphalt = new THREE.Mesh(
    new THREE.BoxGeometry(140, 0.08, 8.6),
    new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.86, metalness: 0.08 }),
  );
  asphalt.position.y = 0.04;
  asphalt.receiveShadow = true;
  roadGroup.add(asphalt);
  const curbMat = new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.88 });
  [-4.45, 4.45].forEach((zOff) => {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(140, 0.14, 0.35), curbMat);
    curb.position.set(0, 0.07, zOff);
    roadGroup.add(curb);
  });
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xc5b87c, transparent: true, opacity: 0.55 });
  for (let x = -56; x <= 56; x += 7.5) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.09, 0.16), dashMat);
    dash.position.set(x, 0.05, 0);
    roadGroup.add(dash);
  }
  scene.add(roadGroup);
  world.walkSurfaces = [ground, asphalt];

  world.streetLampMounts = [];
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, metalness: 0.65, roughness: 0.35 });
  const lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xfff3c9 });
  const cR = Math.cos(roadAngle);
  const sR = Math.sin(roadAngle);
  function createStreetLamp(localX, localZ, armYaw) {
    const wx = localX * cR - localZ * sR;
    const wz = localX * sR + localZ * cR;
    const lamp = new THREE.Group();
    lamp.position.set(wx, 0, wz);
    lamp.rotation.y = armYaw;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 4.8, 8), lampMat);
    post.position.y = 2.6;
    post.castShadow = true;
    post.userData.editorLampCore = true;
    lamp.add(post);
    const headMount = new THREE.Object3D();
    headMount.position.set(0, 4.7, 0.85);
    headMount.name = 'LampSporeMount';
    headMount.userData.editorLampCore = true;
    lamp.add(headMount);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.52), lampBulbMat);
    head.position.set(0, 0.22, 0);
    head.userData.editorLampCore = true;
    headMount.add(head);
    const street = new THREE.PointLight(0xffdf9e, 11, 17, 1.65);
    street.position.set(0, 0, 0);
    street.castShadow = false;
    headMount.add(street);
    street.userData.editorStreetLamp = true;
    const pick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.42, 5.4, 10),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.001,
        depthWrite: false,
      }),
    );
    pick.position.y = 2.65;
    pick.userData.editorPick = true;
    pick.userData.editorLampCore = true;
    lamp.add(pick);
    scene.add(lamp);
    lamp.updateWorldMatrix(true, false);
    world.streetLampMounts.push(headMount);
    return lamp;
  }

  neighborhoodStreetLampsLocal().forEach(({ localX, localZ }, i) => {
    const armYaw = localZ < 0 ? roadAngle + Math.PI / 2 : roadAngle - Math.PI / 2;
    const lamp = createStreetLamp(localX, localZ, armYaw);
    lamp.userData.tweakGroupId = STREET_LAMP_TWEAK_GROUP;
    registerEditable(`lamp_${i}`, `Street lamp ${i + 1}`, lamp, 'lamp');
  });

  function createFull3DHouse({ x, z, rotY, width, depth, wallHeight, roofHeight, sidingColor, trimColor, roofColor, hasPorch }) {
    const house = new THREE.Group();
    house.position.set(x, 0, z);
    house.rotation.y = rotY;
    const sidingMat = new THREE.MeshStandardMaterial({ map: sidingTex, color: sidingColor, roughness: 0.82, metalness: 0.06 });
    const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.65, metalness: 0.1 });
    const shingleMat = new THREE.MeshStandardMaterial({ map: roofTex, color: roofColor, roughness: 0.78, metalness: 0.12 });
    const glassLitMat = new THREE.MeshStandardMaterial({ color: 0xffe09e, emissive: 0xffaa33, emissiveIntensity: 0.65, roughness: 0.15 });
    const glassDarkMat = new THREE.MeshStandardMaterial({ color: 0x1b2631, emissive: 0x09131d, emissiveIntensity: 0.25, roughness: 0.15, metalness: 0.5 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x3f2e24, roughness: 0.72 });
    const walls = new THREE.Mesh(new THREE.BoxGeometry(width, wallHeight, depth), sidingMat);
    walls.position.y = 0.35 + wallHeight / 2;
    walls.castShadow = true;
    walls.receiveShadow = true;
    house.add(walls);
    world.occluders.push(walls);
    pushBox(boxes, x, z, width / 2 + 0.2, depth / 2 + 0.2);

    const halfW = width / 2 + 0.35;
    const baseRoofY = 0.35 + wallHeight;
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-halfW, 0);
    gableShape.lineTo(halfW, 0);
    gableShape.lineTo(0, roofHeight);
    gableShape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(gableShape, { depth: depth + 0.7, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 });
    roofGeo.translate(0, 0, -(depth + 0.7) / 2);
    const roof = new THREE.Mesh(roofGeo, shingleMat);
    roof.position.y = baseRoofY;
    roof.castShadow = true;
    house.add(roof);

    const wy = 0.35 + wallHeight * 0.52;
    const fz = depth / 2 + 0.04;
    const sx = width / 2 + 0.04;
    const addWin = (lx, ly, lz, rot, lit) => {
      const g = new THREE.Group();
      g.position.set(lx, ly, lz);
      g.rotation.y = rot;
      g.add(new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.36, 0.18), trimMat));
      g.add(new THREE.Mesh(new THREE.BoxGeometry(1.08, 1.08, 0.21), lit ? glassLitMat : glassDarkMat));
      house.add(g);
    };
    addWin(-width * 0.24, wy, fz, 0, true);
    const doorG = new THREE.Group();
    doorG.position.set(width * 0.14, 0.35 + 1.15, fz);
    doorG.add(new THREE.Mesh(new THREE.BoxGeometry(1.32, 2.35, 0.2), trimMat));
    doorG.add(new THREE.Mesh(new THREE.BoxGeometry(1.06, 2.2, 0.23), doorMat));
    house.add(doorG);
    addWin(width * 0.34, wy, fz, 0, false);
    if (hasPorch) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.35, 1.1), curbMat);
      step.position.set(width * 0.14, 0.175, fz + 0.55);
      house.add(step);
    }
    scene.add(house);
    return house;
  }

  NEIGHBORHOOD_HOUSES.forEach((h) => {
    const house = createFull3DHouse({
      x: h.x, z: h.z, rotY: h.rotY, width: h.width, depth: h.depth,
      wallHeight: h.wallHeight, roofHeight: h.roofHeight,
      sidingColor: h.sidingColor, trimColor: h.trimColor, roofColor: h.roofColor, hasPorch: h.hasPorch,
    });
    registerEditable(h.id, h.name, house);
  });

  const treeScales = [1.05, 0.95, 1.0, 0.88, 1.12, 1.0, 0.92, 1.08];
  const treeSpots = NEIGHBORHOOD_TREES.map((t, i) => ({
    x: t.x, z: t.z, rotY: (i * 0.65) % 6.28, scale: treeScales[i] ?? 1,
  }));

  function placeLegacyPine(tx, tz) {
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x1d3824, roughness: 0.85 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b281c, roughness: 0.92 });
    const t = new THREE.Group();
    t.position.set(tx, 0, tz);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 1.7, 7), trunkMat);
    trunk.position.y = 0.85;
    t.add(trunk);
    const tier1 = new THREE.Mesh(new THREE.ConeGeometry(1.65, 2.7, 8), pineMat);
    tier1.position.y = 2.45;
    t.add(tier1);
    scene.add(t);
  }

  if (fluffy?.placeTree) {
    const tcfg = cfg.foliage?.trees;
    const smin = tcfg?.placeScaleMin ?? 0.85;
    const smax = tcfg?.placeScaleMax ?? 1.15;
    const gMul = tcfg?.globalScale ?? 1;
    treeSpots.forEach(({ x, z, rotY, scale }, i) => {
      const base = scale * (smin + Math.random() * (smax - smin));
      const tree = fluffy.placeTree(scene, x, z, { rotY, scale: base * gMul, baseScale: base });
      registerEditable(`tree_${i}`, `Tree ${i + 1}`, tree);
      pushBox(boxes, x, z, 1.6, 1.6);
    });
  } else {
    treeSpots.slice(0, 3).forEach(({ x, z }) => {
      placeLegacyPine(x, z);
      pushBox(boxes, x, z, 1.2, 1.2);
    });
  }

  return world;
}