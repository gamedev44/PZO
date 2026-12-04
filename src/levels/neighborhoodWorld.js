/**
 * Isometric suburban neighborhood (Engine v4) — extracted from standalone HTML showcase.
 */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/loaders/GLTFLoader.js';
import { CONFIG, loadSavedConfig, getPlayerCharacter } from '../config.js';
import { assetUrl } from '../paths.js';
import { createNeighborhoodPlayer } from './neighborhoodPlayer.js';
import Stats from 'https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/libs/stats.module.js';

export async function initNeighborhoodWorld(canvas, options = {}) {
  if (!canvas) return null;
  const coordReadout = options.coordReadout ?? null;
  loadSavedConfig();
  const cfg = options.config ?? CONFIG;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0f14);
  scene.fog = new THREE.FogExp2(0x0b0f14, 0.0095);

  let frustumSize = 28;
  const getAspect = () => window.innerWidth / window.innerHeight;
  const camera = new THREE.OrthographicCamera(
    (-frustumSize * getAspect()) / 2,
    (frustumSize * getAspect()) / 2,
    frustumSize / 2,
    -frustumSize / 2,
    0.1,
    260,
  );

  const camState = {
    targetX: -2,
    targetZ: 1,
    yaw: Math.PI / 4,
    pitch: Math.atan(1 / Math.sqrt(2)),
    distance: 48,
  };

  const stats = new Stats();
  stats.dom.style.display = cfg?.stats ? '' : 'none';
  document.body.appendChild(stats.dom);

  const preset = getPlayerCharacter();
  let survivor = null;
  if (coordReadout) coordReadout.textContent = 'Loading survivor model…';
  try {
    const gltf = await new GLTFLoader().loadAsync(assetUrl(preset.url));
    survivor = createNeighborhoodPlayer(scene, gltf, cfg, preset);
    camState.targetX = survivor.position.x;
    camState.targetZ = survivor.position.z;
  } catch (err) {
    console.warn('[PZO neighborhood] Player model failed.', err);
    throw err;
  }

  function updateCamera() {
    const cosPitch = Math.cos(camState.pitch);
    const sinPitch = Math.sin(camState.pitch);
    const cx = camState.targetX + camState.distance * cosPitch * Math.sin(camState.yaw);
    const cy = camState.distance * sinPitch;
    const cz = camState.targetZ + camState.distance * cosPitch * Math.cos(camState.yaw);
    camera.position.set(cx, cy, cz);
    camera.lookAt(camState.targetX, 1.2, camState.targetZ);
  }
  updateCamera();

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
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.lineWidth = 1.2;
    for (let k = 0; k < 14; k++) {
      let x = rand() * 256;
      let y = rand() * 256;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        x += (rand() - 0.5) * 18;
        y += (rand() - 0.5) * 18;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const grassTex = makeNoiseTexture([31, 44, 32], 24, 28, 28);
  const roadTex = makeNoiseTexture([46, 52, 61], 28, 22, 2);
  const roofTex = makeNoiseTexture([24, 28, 36], 18, 4, 4);
  const sidingTex = makeNoiseTexture([128, 136, 146], 18, 3, 2);
  const concreteTex = makeNoiseTexture([102, 108, 114], 20, 4, 2);

  scene.add(new THREE.HemisphereLight(0x5a7699, 0x151c17, 0.92));
  const moonLight = new THREE.DirectionalLight(0xa8c8ff, 1.35);
  moonLight.position.set(26, 44, 22);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  moonLight.shadow.camera.near = 4;
  moonLight.shadow.camera.far = 140;
  const sBound = 46;
  moonLight.shadow.camera.left = -sBound;
  moonLight.shadow.camera.right = sBound;
  moonLight.shadow.camera.top = sBound;
  moonLight.shadow.camera.bottom = -sBound;
  moonLight.shadow.bias = -0.0005;
  scene.add(moonLight);

  const groundMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 180),
    new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.94, metalness: 0.04 }),
  );
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);

  const roadAngle = -0.56;
  const frameHooks = [];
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

  [{ x: -11, z: -7.6, w: 5.2, d: 6.4 }, { x: 11, z: -7.2, w: 5.2, d: 5.8 }, { x: 4, z: 7.4, w: 5.6, d: 6.2 }].forEach((dv) => {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(dv.w, 0.06, dv.d), curbMat);
    pad.position.set(dv.x, 0.03, dv.z);
    pad.receiveShadow = true;
    roadGroup.add(pad);
  });
  scene.add(roadGroup);

  const fenceMat = new THREE.MeshStandardMaterial({ color: 0x3b2d22, roughness: 0.92 });
  function buildFenceRun(x1, z1, x2, z2, height = 2.0) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const run = new THREE.Group();
    run.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
    run.rotation.y = yaw;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.16, height, len), fenceMat);
    panel.position.y = height / 2;
    panel.castShadow = true;
    run.add(panel);
    scene.add(run);
  }
  buildFenceRun(-23, -8, -15, -18);
  buildFenceRun(-15, -18, -4, -13);
  buildFenceRun(-4, -13, -7, -5);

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

    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.35, 0.35, depth + 0.35),
      new THREE.MeshStandardMaterial({ map: concreteTex, color: 0x4b525a, roughness: 0.9 }),
    );
    plinth.position.y = 0.175;
    house.add(plinth);

    const walls = new THREE.Mesh(new THREE.BoxGeometry(width, wallHeight, depth), sidingMat);
    walls.position.y = 0.35 + wallHeight / 2;
    walls.castShadow = true;
    walls.receiveShadow = true;
    house.add(walls);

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

    function addWindow(lx, ly, lz, rotYLocal, lit = false) {
      const winGroup = new THREE.Group();
      winGroup.position.set(lx, ly, lz);
      winGroup.rotation.y = rotYLocal;
      winGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.36, 0.18), trimMat));
      winGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1.08, 1.08, 0.21), lit ? glassLitMat : glassDarkMat));
      house.add(winGroup);
    }
    function addDoor(lx, ly, lz, rotYLocal) {
      const doorGroup = new THREE.Group();
      doorGroup.position.set(lx, ly, lz);
      doorGroup.rotation.y = rotYLocal;
      doorGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1.32, 2.35, 0.2), trimMat));
      doorGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1.06, 2.2, 0.23), doorMat));
      house.add(doorGroup);
    }

    const wy = 0.35 + wallHeight * 0.52;
    const fz = depth / 2 + 0.04;
    const sx = width / 2 + 0.04;
    addWindow(-width * 0.24, wy, fz, 0, true);
    addDoor(width * 0.14, 0.35 + 1.15, fz, 0);
    addWindow(width * 0.34, wy, fz, 0, false);
    addWindow(-width * 0.25, wy, -fz, Math.PI, false);
    addWindow(width * 0.25, wy, -fz, Math.PI, true);
    addWindow(-sx, wy, -depth * 0.18, -Math.PI / 2, true);
    addWindow(sx, wy, depth * 0.22, Math.PI / 2, true);
    if (hasPorch) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.35, 1.1), curbMat);
      step.position.set(width * 0.14, 0.175, fz + 0.55);
      house.add(step);
    }
    scene.add(house);
  }

  createFull3DHouse({ x: -11.5, z: -6.5, rotY: roadAngle + Math.PI / 2, width: 9.2, depth: 7.4, wallHeight: 3.4, roofHeight: 2.3, sidingColor: 0x9aa4b0, trimColor: 0xd8dee6, roofColor: 0x3b434e, hasPorch: true });
  createFull3DHouse({ x: 5.5, z: -16.5, rotY: roadAngle + Math.PI / 2, width: 8.6, depth: 7.0, wallHeight: 3.2, roofHeight: 2.1, sidingColor: 0x86909c, trimColor: 0xcbd5e1, roofColor: 0x343c46, hasPorch: false });
  createFull3DHouse({ x: 2.5, z: 11.2, rotY: roadAngle - Math.PI / 2, width: 9.8, depth: 7.8, wallHeight: 3.5, roofHeight: 2.4, sidingColor: 0x77828e, trimColor: 0xc2ccd6, roofColor: 0x1d232b, hasPorch: true });

  function createFull3DCar({ x, z, rotY, paintColor, trimColor = 0xcbd5e1 }) {
    const car = new THREE.Group();
    car.position.set(x, 0, z);
    car.rotation.y = rotY;
    const bodyMat = new THREE.MeshStandardMaterial({ color: paintColor, roughness: 0.42, metalness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x17222d, roughness: 0.14, metalness: 0.7 });
    const bumperMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.5, metalness: 0.45 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x121518, roughness: 0.9 });
    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.78, 4.5), bodyMat);
    lower.position.y = 0.76;
    lower.castShadow = true;
    car.add(lower);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.68, 2.15), glassMat);
    cabin.position.set(0, 1.46, -0.18);
    car.add(cabin);
    [-2.28, 2.28].forEach((bz) => {
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.28, 0.18), bumperMat);
      bumper.position.set(0, 0.56, bz);
      car.add(bumper);
    });
    const wheelGeo = new THREE.CylinderGeometry(0.39, 0.39, 0.28, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    [[-1.08, 0.39, 1.38], [1.08, 0.39, 1.38], [-1.08, 0.39, -1.38], [1.08, 0.39, -1.38]].forEach(([wx, wy, wz]) => {
      const tire = new THREE.Mesh(wheelGeo, tireMat);
      tire.position.set(wx, wy, wz);
      car.add(tire);
    });
    scene.add(car);
  }

  [
    { x: -11.2, z: -7.5, rotY: roadAngle, paintColor: 0x677563 },
    { x: 11.4, z: -7.0, rotY: roadAngle + 0.04, paintColor: 0x3f4956 },
    { x: -3.2, z: -1.8, rotY: roadAngle - 0.18, paintColor: 0x6b3f3f },
    { x: -2.0, z: 5.2, rotY: roadAngle + 0.08, paintColor: 0x8e99a6 },
    { x: -13.5, z: 6.2, rotY: roadAngle, paintColor: 0x747d87 },
    { x: -16.2, z: 9.8, rotY: roadAngle + 0.05, paintColor: 0x6e4747 },
  ].forEach((c) => createFull3DCar(c));

  const lampMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, metalness: 0.65, roughness: 0.35 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff3c9 });
  function createStreetLamp(x, z, armYaw) {
    const lamp = new THREE.Group();
    lamp.position.set(x, 0, z);
    lamp.rotation.y = armYaw;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 4.8, 8), lampMat);
    post.position.y = 2.6;
    lamp.add(post);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.52), bulbMat);
    lens.position.set(0, 4.92, 0.85);
    lamp.add(lens);
    const pt = new THREE.PointLight(0xffdf9e, 14, 18, 1.7);
    pt.position.set(0, 4.7, 0.85);
    lamp.add(pt);
    scene.add(lamp);
  }
  createStreetLamp(-7.2, -3.5, roadAngle + Math.PI / 2);
  createStreetLamp(6.8, 4.2, roadAngle - Math.PI / 2);
  createStreetLamp(16.5, -10.5, roadAngle + Math.PI / 2);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b281c, roughness: 0.92 });
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x1d3824, roughness: 0.85 });
  const autumnMat = new THREE.MeshStandardMaterial({ color: 0x7a4b24, roughness: 0.84 });
  function createPineTree(x, z, scale = 1, mat = pineMat) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(scale);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 1.7, 7), trunkMat);
    trunk.position.y = 0.85;
    g.add(trunk);
    const tier1 = new THREE.Mesh(new THREE.ConeGeometry(1.65, 2.7, 8), mat);
    tier1.position.y = 2.45;
    g.add(tier1);
    const tier2 = new THREE.Mesh(new THREE.ConeGeometry(1.25, 2.3, 8), pineMat);
    tier2.position.y = 3.85;
    g.add(tier2);
    scene.add(g);
  }
  const treeList = [
    [-21, -2, 1.15], [-24, 3, 1.25], [-19, 7, 0.95, autumnMat],
    [14, -14, 1.15, autumnMat], [19, -8, 1.25], [18, 6, 1.15],
  ];
  treeList.forEach((t) => createPineTree(t[0], t[1], t[2], t[3]));

  function createFigure(x, z, shirtColor, rotY) {
    const fig = new THREE.Group();
    fig.position.set(x, 0, z);
    fig.rotation.y = rotY;
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x262f3a, roughness: 0.85 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.8 });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.68, 0.28), shirtMat);
    torso.position.y = 1.04;
    torso.castShadow = true;
    fig.add(torso);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.32, 0.3), new THREE.MeshStandardMaterial({ color: 0x9aa3ad }));
    head.position.y = 1.56;
    fig.add(head);
    scene.add(fig);
  }
  createFigure(2.2, -1.2, 0x5c6b7a, 0.8);
  createFigure(-6.8, -0.4, 0x75544b, -1.1);

  const held = new Set();
  const moveKeys = [0, 0, 0];
  const readKeys = () => {
    const h = (...codes) => codes.some((c) => held.has(c));
    moveKeys[0] = (h('ArrowUp', 'KeyW', 'KeyZ') ? -1 : 0) + (h('ArrowDown', 'KeyS') ? 1 : 0);
    moveKeys[1] = (h('ArrowRight', 'KeyD') ? 1 : 0) + (h('ArrowLeft', 'KeyA', 'KeyQ') ? -1 : 0);
    moveKeys[2] = h('ShiftLeft', 'ShiftRight') ? 1 : 0;
  };
  const typing = (e) => /INPUT|SELECT|TEXTAREA/.test(e.target?.tagName);

  window.addEventListener('keydown', (e) => {
    if (typing(e)) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    held.add(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyR') {
      survivor.position.set(-2, 0, 1);
      survivor.group.rotation.set(0, preset.groupYaw, 0);
      camState.targetX = -2;
      camState.targetZ = 1;
      camState.yaw = Math.PI / 4;
      frustumSize = 28;
      resizeCamera();
    }
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());

  let isDragging = false;
  let dragMode = 'orbit';
  let prevX = 0;
  let prevY = 0;
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('mousedown', (e) => {
    isDragging = true;
    prevX = e.clientX;
    prevY = e.clientY;
    if (e.button !== 2 && e.button !== 1) {
      isDragging = false;
      return;
    }
    dragMode = 'orbit';
  });
  window.addEventListener('mouseup', () => { isDragging = false; });
  window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const dx = e.clientX - prevX;
    const dy = e.clientY - prevY;
    prevX = e.clientX;
    prevY = e.clientY;
    camState.yaw -= dx * 0.008;
    camState.pitch = Math.max(0.25, Math.min(1.25, camState.pitch + dy * 0.006));
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    frustumSize = Math.max(12, Math.min(54, frustumSize + e.deltaY * 0.018));
    resizeCamera();
  }, { passive: false });

  function resizeCamera() {
    const a = getAspect();
    camera.left = (-frustumSize * a) / 2;
    camera.right = (frustumSize * a) / 2;
    camera.top = frustumSize / 2;
    camera.bottom = -frustumSize / 2;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    resizeCamera();
  });

  let lastTime = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    readKeys();
    survivor.update(dt, moveKeys, 1);
    camState.targetX = survivor.position.x;
    camState.targetZ = survivor.position.z;
    moonLight.position.set(survivor.position.x + 26, 44, survivor.position.z + 22);
    moonLight.target.position.set(survivor.position.x, 0, survivor.position.z);
    moonLight.target.updateMatrixWorld();
    stats.update();

    updateCamera();
    const timeSec = now / 1000;
    for (const hook of frameHooks) hook(timeSec, dt);
    const deg = (((Math.round((survivor.heading * 180) / Math.PI)) % 360) + 360) % 360;
    const zoomFactor = (28 / frustumSize).toFixed(1);
    if (coordReadout && !options.suppressCoord) {
      coordReadout.textContent = `SURVIVOR: X ${survivor.position.x.toFixed(1)} | Z ${survivor.position.z.toFixed(1)} • HDG: ${deg}° • ZOOM: ${zoomFactor}x • M minimap`;
    }
    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);

  const zoomControl = {
    get orthoZoom() { return frustumSize; },
    set orthoZoom(v) {
      frustumSize = v;
      resizeCamera();
    },
  };

  const api = {
    survivor,
    roadAngle,
    camState,
    statsDom: stats.dom,
    zoomControl,
    resizeCamera,
    addFrameHook(fn) { frameHooks.push(fn); },
    get player() {
      return {
        x: survivor.position.x,
        z: survivor.position.z,
        heading: survivor.heading,
      };
    },
    setPlayerPosition(x, z) {
      survivor.position.set(x, 0, z);
      camState.targetX = x;
      camState.targetZ = z;
    },
  };
  return api;
}