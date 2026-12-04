import * as THREE from 'three/webgpu';

const PI = Math.PI;
const DOOR = 1.1;                                  // half-width of the front doorway
const WINDOW_X = [-6, -2, 2, 6];                   // arched windows on the back and front walls
export const GLOW_CENTER = { x: -5.0, z: -1.7 };   // bioluminescent fern patch (custom lighting zone)
const PALETTE = ['#2e6b3a', '#4f8a43', '#7fa95a', '#a7bf6a', '#c9b86a'];

function archGeometry(w, h) {
  const shape = new THREE.Shape();
  const r = w / 2;
  shape.moveTo(-r, 0);
  shape.lineTo(r, 0);
  shape.lineTo(r, h - r);
  shape.absarc(0, h - r, r, 0, PI, false);
  shape.lineTo(-r, 0);
  return new THREE.ShapeGeometry(shape, 12);
}

function isFree(world, x, z, pad) {
  if (x < -7.6 || x > 7.6 || z < -3.6 || z > 3.6) return false;
  for (const b of world.colliders.boxes) {
    if (x > b.minX - pad && x < b.maxX + pad && z > b.minZ - pad && z < b.maxZ + pad) return false;
  }
  for (const c of world.colliders.circles) {
    if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + pad) ** 2) return false;
  }
  return true;
}

// Random free spots, on planter tops and on the floor (or inside `area` when one is given).
export function scatterSpots(world, count, area = null) {
  const spots = [];
  for (let guard = 0; spots.length < count && guard < count * 60 + 200; guard++) {
    if (!area && world.planterTops.length && Math.random() < 0.4) {
      const p = world.planterTops[Math.floor(Math.random() * world.planterTops.length)];
      spots.push({ x: p.x + (Math.random() - 0.5) * (p.w - 0.25), y: p.y, z: p.z + (Math.random() - 0.5) * (p.d - 0.25) });
      continue;
    }
    let x, z;
    if (area) {
      const a = Math.random() * PI * 2;
      const r = Math.sqrt(Math.random()) * area.radius;
      x = area.x + Math.cos(a) * r;
      z = area.z + Math.sin(a) * r;
    } else {
      x = (Math.random() - 0.5) * 15;
      z = (Math.random() - 0.5) * 7;
    }
    if (isFree(world, x, z, 0.2)) spots.push({ x, y: 0, z });
  }
  return spots;
}

// One InstancedMesh with a random tilt, scale, and tint per instance.
export function instanceSpots(spots, geometry, material, { sMin = 0.7, sMax = 1.4, palette = PALETTE } = {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, spots.length));
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const swatches = palette.map((hex) => new THREE.Color(hex));
  spots.forEach((s, i) => {
    const sc = THREE.MathUtils.lerp(sMin, sMax, Math.random());
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set((Math.random() - 0.5) * 0.25, Math.random() * PI * 2, (Math.random() - 0.5) * 0.25);
    dummy.scale.set(sc * (0.8 + Math.random() * 0.4), sc, sc * (0.8 + Math.random() * 0.4));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, color.copy(swatches[Math.floor(Math.random() * swatches.length)]).offsetHSL(0, 0, (Math.random() - 0.5) * 0.06));
  });
  if (spots.length === 0) mesh.visible = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Builds the greenhouse. Everything physics-related sits directly under the scene with a
// world position, because the Jolt addon reads mesh.position and mesh.quaternion.
export function buildRoom(scene, { diffuse, normal, cfg, B }) {
  const world = {
    colliders: { boxes: [], circles: [] },
    planterTops: [],
    cutaway: [],
    godrayWindows: [],     // arch centres for screen-space god-ray marches (front + back)
    occluders: [],        // meshes used for player-behind-wall detection (raycast)
    roof: new THREE.Group(),
    tableTop: null,
    plants: null,
    paint: null,
  };
  const { boxes, circles } = world.colliders;
  const walls = [];
  const iron = new THREE.MeshStandardMaterial({ color: '#3f6b4e', roughness: 0.45, metalness: 0.6 });
  const ironFront = () => new THREE.MeshStandardMaterial({ color: '#3f6b4e', roughness: 0.45, metalness: 0.6, transparent: true });
  const wallMat = (cut = false) => {
    const m = new THREE.MeshStandardMaterial({ color: cfg.room.wallColor, roughness: 0.92, side: THREE.DoubleSide, transparent: cut });
    walls.push(m);
    return m;
  };
  const place = (mesh, cut = false) => {
    scene.add(mesh);
    if (cut) world.cutaway.push(mesh);
    world.occluders.push(mesh);
    return mesh;
  };
  const plane = (w, h, mat, x, y, z, ry, cut = false) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.receiveShadow = true;
    return place(m, cut);
  };
  const block = (w, h, d, mat, x, y, z, cut = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    return place(m, cut);
  };

  // Floor: the walk example's checkerboard, repeated to the same tile size, extended outside.
  for (const t of [diffuse, normal]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(16, 16);
    t.anisotropy = 8;
  }
  diffuse.colorSpace = THREE.SRGBColorSpace;
  const floorMat = new THREE.MeshStandardMaterial({ map: diffuse, normalMap: normal, normalScale: new THREE.Vector2(0.5, 0.5), color: cfg.room.floorColor, roughness: 0.85 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(50, 50), floorMat);
  floor.rotation.x = -PI / 2;
  floor.receiveShadow = true;
  floor.name = 'GreenhouseFloor';
  scene.add(floor);
  world.ground = floor;
  world.walkSurfaces = [floor];

  // Walls. The left and right walls keep the probe example's red and blue bleed colours.
  plane(16, 5, wallMat(), 0, 2.5, -4, 0);
  const wingMat = (color) => new THREE.MeshStandardMaterial({
    color, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 1,
  });
  const leftMat = wingMat(cfg.room.leftWall);
  const rightMat = wingMat(cfg.room.rightWall);
  plane(8, 5, leftMat, -8, 2.5, 0, PI / 2, true);
  plane(8, 5, rightMat, 8, 2.5, 0, -PI / 2, true);
  plane(8 - DOOR, 5, wallMat(true), -(8 + DOOR) / 2, 2.5, 4, PI, true);
  plane(8 - DOOR, 5, wallMat(true), (8 + DOOR) / 2, 2.5, 4, PI, true);
  plane(2 * DOOR, 1.6, wallMat(true), 0, 4.2, 4, PI, true);

  // Arched glazing. Brighter than 1.0 on purpose: the god-ray pass thresholds on it.
  const archGeo = archGeometry(1.5, 3.6);
  const glass = (cut) => new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.95, 0.8).multiplyScalar(1.7), side: THREE.DoubleSide, transparent: cut, opacity: 0.96 });
  for (const x of WINDOW_X) {
    const back = new THREE.Mesh(archGeo, glass(false));
    back.position.set(x, 0.8, -3.98);
    scene.add(back);
    world.occluders.push(back);
    const front = new THREE.Mesh(archGeo, glass(true));
    front.position.set(x, 0.8, 3.98);
    front.rotation.y = PI;
    front.userData.godraySource = true;
    place(front, true);
    back.userData.godraySource = true;
    world.godrayWindows.push(
      { x, side: 'front', position: new THREE.Vector3(x, 2.6, 3.98) },
      { x, side: 'back', position: new THREE.Vector3(x, 2.6, -3.98) },
    );
    block(1.5, 0.07, 0.1, iron, x, 2.4, -3.95);
    block(0.06, 3.6, 0.1, iron, x, 2.6, -3.95);
    block(1.5, 0.07, 0.1, ironFront(), x, 2.4, 3.95, true);
    block(0.06, 3.6, 0.1, ironFront(), x, 2.6, 3.95, true);
  }
  for (const x of [-4, 0, 4]) block(0.12, 5, 0.14, iron, x, 2.5, -3.93);
  for (const x of [-4, 4]) block(0.12, 5, 0.14, ironFront(), x, 2.5, 3.93, true);

  // Divider with a doorway, as in the light probe example.
  block(0.3, 5, 2.75, wallMat(true), 0, 2.5, -2.625, true);
  block(0.3, 5, 2.75, wallMat(true), 0, 2.5, 2.625, true);
  block(0.3, 1.2, 2.5, wallMat(true), 0, 4.4, 0, true);

  // Wall colliders sit just inside each wall plane, so the character stops at the glass.
  boxes.push({ minX: -8.2, maxX: 8.2, minZ: -4.2, maxZ: -4.0 });
  boxes.push({ minX: -8.2, maxX: -8.0, minZ: -4.0, maxZ: 4.0 });
  boxes.push({ minX: 8.0, maxX: 8.2, minZ: -4.0, maxZ: 4.0 });
  boxes.push({ minX: -8.2, maxX: -DOOR, minZ: 4.0, maxZ: 4.2 });
  boxes.push({ minX: DOOR, maxX: 8.2, minZ: 4.0, maxZ: 4.2 });
  boxes.push({ minX: -0.15, maxX: 0.15, minZ: -4.0, maxZ: -1.25 });
  boxes.push({ minX: -0.15, maxX: 0.15, minZ: 1.25, maxZ: 4.0 });

  // Glass roof with iron ribs. Hidden in isometric mode so the room stays readable.
  const roofGlass = new THREE.Mesh(new THREE.PlaneGeometry(16, 8), new THREE.MeshStandardMaterial({ color: '#e7f5ea', roughness: 0.15, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
  roofGlass.rotation.x = PI / 2;
  roofGlass.position.set(0, 5, 0);
  world.roof.add(roofGlass);
  for (const x of [-6, -3, 0, 3, 6]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 8), iron);
    rib.position.set(x, 4.98, 0);
    world.roof.add(rib);
  }
  for (const z of [-2.7, 0, 2.7]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(16, 0.12, 0.08), iron);
    rib.position.set(0, 4.98, z);
    world.roof.add(rib);
  }
  scene.add(world.roof);

  // Iron columns.
  const colGeo = new THREE.CylinderGeometry(0.22, 0.22, 5, 14);
  for (const x of [-6, -2, 2, 6]) {
    for (const z of [-2.5, 2.5]) {
      const col = new THREE.Mesh(colGeo, iron);
      col.position.set(x, 2.5, z);
      col.castShadow = true;
      col.receiveShadow = true;
      scene.add(col);
      world.occluders.push(col);
      circles.push({ x, z, r: 0.26 });
    }
  }

  // Planters: stone boxes with a moss top (material index 2 is +Y). Static Jolt bodies.
  const stone = new THREE.MeshStandardMaterial({ color: '#8c8f86', roughness: 0.95 });
  const moss = new THREE.MeshStandardMaterial({ color: '#4c7a3a', roughness: 1 });
  const planter = (x, z, w, d, h) => {
    const m = block(w, h, d, [stone, stone, moss, stone, stone, stone], x, h / 2, z);
    m.userData.physics = { mass: 0 };
    boxes.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    world.planterTops.push({ x, z, w, d, y: h });
  };
  planter(-6.9, 0, 1.4, 2.2, 0.6);
  planter(-3.4, 2.7, 2.2, 0.8, 0.7);
  planter(-3.4, -2.7, 2.2, 0.8, 0.7);
  planter(3.5, -3.0, 2.0, 0.8, 0.7);
  planter(7.2, -0.2, 0.8, 2.4, 0.8);

  // Specimen table with a golden sphere (probe example), and a pedestal with a torus knot.
  const wood = new THREE.MeshStandardMaterial({ color: '#8a6a48', roughness: 0.7 });
  world.tableTop = block(2.4, 0.12, 1.4, wood, -4, 1.0, 0);
  world.tableTop.userData.physics = { mass: 0 };
  for (const x of [-5.05, -2.95]) {
    for (const z of [-0.55, 0.55]) block(0.1, 1, 0.1, wood, x, 0.5, z);
  }
  boxes.push({ minX: -5.2, maxX: -2.8, minZ: -0.7, maxZ: 0.7 });
  const gold = new THREE.Mesh(new THREE.SphereGeometry(0.35, 32, 32), new THREE.MeshStandardMaterial({ color: '#ffd700', metalness: 0.3, roughness: 0.4 }));
  gold.position.set(-4, 1.41, 0);
  gold.castShadow = true;
  gold.receiveShadow = true;
  scene.add(gold);

  const pedestal = block(0.8, 1.2, 0.8, stone, 5.2, 0.6, -1.6);
  pedestal.userData.physics = { mass: 0 };
  boxes.push({ minX: 4.8, maxX: 5.6, minZ: -2.0, maxZ: -1.2 });
  world.knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.3, 0.1, 96, 16), new THREE.MeshStandardMaterial({ color: '#ff4fa3', metalness: 0.2, roughness: 0.45 }));
  world.knot.position.set(5.2, 1.65, -1.6);
  world.knot.castShadow = true;
  scene.add(world.knot);

  const sculpture = new THREE.Mesh(new THREE.ConeGeometry(0.4, 2.5, 5), new THREE.MeshStandardMaterial({ color: '#e9e6d8', roughness: 0.4 }));
  sculpture.position.set(6.5, 1.25, 1.6);
  sculpture.castShadow = true;
  sculpture.receiveShadow = true;
  scene.add(sculpture);
  circles.push({ x: 6.5, z: 1.6, r: 0.42 });

  // Instanced plants: one draw call for all of them.
  const plantGeo = new THREE.ConeGeometry(0.07, 1, 5);
  plantGeo.translate(0, 0.5, 0);
  const plantMat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  world.plants = instanceSpots(scatterSpots(world, B.plants), plantGeo, plantMat, { sMin: 0.7, sMax: 1.5 });
  scene.add(world.plants);

  world.paint = (c) => {
    floorMat.color.set(c.room.floorColor);
    walls.forEach((m) => m.color.set(c.room.wallColor));
    leftMat.color.set(c.room.leftWall);
    rightMat.color.set(c.room.rightWall);
  };
  world.paint(cfg);
  world.editables = [
    { id: 'specimen_table', label: 'Specimen table', object: world.tableTop },
    { id: 'gold_sphere', label: 'Gold sphere', object: gold },
    { id: 'torus_knot', label: 'Torus knot', object: world.knot },
    { id: 'sculpture', label: 'Cone sculpture', object: sculpture },
  ];
  return world;
}
