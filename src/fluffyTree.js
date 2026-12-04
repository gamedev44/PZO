/**
 * Fluffy tree materials — ported from fluffytree-threejs (MIT, Leonardo Soares Gonçalves).
 * https://github.com/leoawen/fluffytree-threejs
 */
import * as THREE from 'three/webgpu';

const CANOPY_PREFIXES = ['NOVA COPA', 'NOVA_COPA'];

const globalShaderUniforms = { uShadowDarkness: { value: 0.2 } };
const tmpLeafColor = new THREE.Color();
const tmpLeafA = new THREE.Color();
const tmpLeafB = new THREE.Color();
const tmpBarkA = new THREE.Color();
const tmpBarkB = new THREE.Color();

export const defaultTreePalette = {
  leafA: '#3d7a48',
  leafB: '#6eb878',
  litColor: '#21ff08',
  shadowColor: '#001d33',
  highlightColor: '#8cff00',
  gradientStart: -1,
  gradientEnd: 2.7,
  highlightStart: 0.5,
  highlightEnd: 1.8,
  leafShadowDarkness: 0.2,
  barkA: '#3b281c',
  barkB: '#5c4030',
  shadowDarkness: 0.2,
  globalShadowDarkness: 0.2,
  windStrength: 0.05,
  windFrequency: 5,
  windSpeed: 0.4,
  canopyRoughness: 0.84,
  canopyMetalness: 0.02,
  globalScale: 1,
  placeScaleMin: 0.85,
  placeScaleMax: 1.15,
};

let treePalette = { ...defaultTreePalette };
const lastSunDir = new THREE.Vector3(0.35, 0.85, 0.37).normalize();
const tmpShadow = new THREE.Color();
const tmpHighlight = new THREE.Color();
const tmpCenter = new THREE.Vector3();
const tmpFrom = new THREE.Vector3();
/** @type {{ mesh: THREE.Mesh, phase: number, baseRotX: number, baseRotZ: number }[]} */
const windEntries = [];

export function setTreePalette(patch) {
  Object.assign(treePalette, patch);
  const globalDark = patch.globalShadowDarkness ?? patch.shadowDarkness;
  if (globalDark != null) globalShaderUniforms.uShadowDarkness.value = globalDark;
}

function registerCanopyWind(mesh) {
  windEntries.push({
    mesh,
    phase: Math.random() * 12,
    baseRotX: mesh.rotation.x,
    baseRotZ: mesh.rotation.z,
  });
}

function hash2(x, z) {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** WebGPU-safe foliage: volumetric-ish vertex gradient from sun alignment + variant tints. */
function applyLeafVertexColors(geometry, palette = treePalette, sunDir = lastSunDir) {
  const pos = geometry.attributes.position;
  const lit = tmpLeafA.set(palette.litColor ?? palette.leafA ?? defaultTreePalette.litColor);
  const shad = tmpShadow.set(palette.shadowColor ?? defaultTreePalette.shadowColor);
  const hi = tmpHighlight.set(palette.highlightColor ?? palette.leafB ?? defaultTreePalette.highlightColor);
  const variantA = tmpLeafB.set(palette.leafA ?? defaultTreePalette.leafA);
  const variantB = new THREE.Color(palette.leafB ?? defaultTreePalette.leafB);
  const gs = palette.gradientStart ?? defaultTreePalette.gradientStart;
  const ge = palette.gradientEnd ?? defaultTreePalette.gradientEnd;
  const hs = palette.highlightStart ?? defaultTreePalette.highlightStart;
  const he = palette.highlightEnd ?? defaultTreePalette.highlightEnd;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  geometry.boundingBox.getCenter(tmpCenter);
  const colors = geometry.attributes.color?.array ?? new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    tmpFrom.set(x - tmpCenter.x, y - tmpCenter.y, z - tmpCenter.z);
    if (tmpFrom.lengthSq() < 1e-6) tmpFrom.set(0, 1, 0);
    else tmpFrom.normalize();
    const lightAlign = tmpFrom.dot(sunDir);
    const baseT = THREE.MathUtils.smoothstep(lightAlign, gs, ge);
    tmpLeafColor.copy(shad).lerp(lit, baseT);
    const hiT = THREE.MathUtils.smoothstep(lightAlign, hs, he);
    tmpLeafColor.lerp(hi, hiT);
    const n1 = hash2(x, z);
    const n2 = hash2(x * 1.37 + 2.1, z * 1.09 - 1.4);
    tmpLeafColor.lerp(variantA, n1 * 0.12).lerp(variantB, n2 * 0.08);
    if (n1 < 0.28) tmpLeafColor.multiplyScalar(1 - (palette.leafShadowDarkness ?? 0.2) * 0.35);
    colors[i * 3] = tmpLeafColor.r;
    colors[i * 3 + 1] = tmpLeafColor.g;
    colors[i * 3 + 2] = tmpLeafColor.b;
  }
  if (!geometry.attributes.color) {
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  } else {
    geometry.attributes.color.needsUpdate = true;
  }
}

function createBarkMaterial(palette = treePalette) {
  const barkA = tmpBarkA.set(palette.barkA ?? defaultTreePalette.barkA);
  const barkB = tmpBarkB.set(palette.barkB ?? defaultTreePalette.barkB);
  const base = barkA.clone().lerp(barkB, 0.35);
  return new THREE.MeshStandardMaterial({
    color: base,
    roughness: 0.92,
    metalness: 0.03,
  });
}

export function refreshTreeMaterials(root, palette = treePalette) {
  if (!root) return;
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (isFluffyCanopyName(o.name)) {
      applyLeafVertexColors(o.geometry, palette);
      o.material = createCanopyMaterial(o);
    } else if (/^Tronco/i.test(o.name)) {
      const bark = createBarkMaterial(palette);
      modifyMaterialForShadows(bark);
      o.material = bark;
    }
  });
}

export function applyTreeScalesToScene(scene, treesCfg = treePalette) {
  const gMul = treesCfg.globalScale ?? 1;
  scene.traverse((o) => {
    if (!o.isGroup || o.userData.treeBaseScale == null) return;
    const base = o.userData.treeBaseScale;
    o.scale.setScalar(base * gMul);
  });
}

export function applyTreePaletteToScene(scene, palette = treePalette) {
  scene.traverse((o) => {
    if (!o.isGroup) return;
    const hasCanopy = o.children?.some?.((c) => c.isMesh && isFluffyCanopyName(c.name));
    if (hasCanopy) refreshTreeMaterials(o, palette);
  });
}

function createCanopyMaterial(mesh) {
  const src = mesh.material;
  const tex = src?.map ?? src?.alphaMap ?? null;
  applyLeafVertexColors(mesh.geometry);
  return new THREE.MeshStandardMaterial({
    map: tex,
    alphaMap: tex,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    vertexColors: true,
    color: 0xffffff,
    roughness: treePalette.canopyRoughness ?? 0.84,
    metalness: treePalette.canopyMetalness ?? 0.02,
    envMapIntensity: 0.8,
  });
}

export function isFluffyCanopyName(name) {
  return CANOPY_PREFIXES.some((p) => name.startsWith(p));
}

export function isFluffyTreePartName(name) {
  if (!name) return false;
  if (isFluffyCanopyName(name)) return true;
  return /^Tronco/i.test(name);
}

function modifyMaterialForShadows(material) {
  if (!material || material.userData.isModifiedForShadows) return;
  // WebGPU node materials ignore onBeforeCompile; custom GLSL breaks the pipeline.
  if (material.isMeshStandardNodeMaterial) {
    material.userData.isModifiedForShadows = true;
    return;
  }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uShadowDarkness = globalShaderUniforms.uShadowDarkness;
    shader.fragmentShader = `
      uniform float uShadowDarkness;
      ${shader.fragmentShader}
    `.replace(
      '#include <tonemapping_fragment>',
      `
      float shadow = 1.0;
      #if ( NUM_DIR_LIGHT_SHADOWS > 0 )
        shadow = getShadow(
          directionalShadowMap[ 0 ],
          directionalLightShadows[ 0 ].shadowMapSize,
          directionalLightShadows[ 0 ].shadowBias,
          directionalLightShadows[ 0 ].shadowRadius,
          vDirectionalShadowCoord[ 0 ]
        );
      #endif
      vec3 colorAfterHDRI = gl_FragColor.rgb;
      vec3 finalColor = mix(colorAfterHDRI * uShadowDarkness, colorAfterHDRI, shadow);
      gl_FragColor.rgb = finalColor;
      #include <tonemapping_fragment>
      `,
    );
  };
  material.userData.isModifiedForShadows = true;
}

function assignMeshMaterial(mesh) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (isFluffyCanopyName(mesh.name)) {
    mesh.material = createCanopyMaterial(mesh);
  } else if (/^Tronco/i.test(mesh.name)) {
    const bark = createBarkMaterial();
    modifyMaterialForShadows(bark);
    mesh.material = bark;
  } else if (mesh.material) {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => modifyMaterialForShadows(m));
    mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
  }
}

/**
 * Load landscape-glb once; place wind-lit anime trees on the neighborhood map.
 */
export function createFluffyTreeKit(gltf) {
  const sourceMeshes = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((object) => {
    if (!object.isMesh || !isFluffyTreePartName(object.name)) return;
    sourceMeshes.push(object);
  });
  if (!sourceMeshes.length) return null;

  const bounds = new THREE.Box3();
  sourceMeshes.forEach((m) => bounds.expandByObject(m));
  const baseY = bounds.min.y;
  const centerX = (bounds.min.x + bounds.max.x) * 0.5;
  const centerZ = (bounds.min.z + bounds.max.z) * 0.5;
  const height = Math.max(0.01, bounds.max.y - baseY);
  const targetHeight = 5.4;
  const normScale = targetHeight / height;

  const proto = new THREE.Group();
  proto.name = 'FluffyTreePrototype';
  const tmp = new THREE.Matrix4();

  for (const src of sourceMeshes) {
    src.updateWorldMatrix(true, false);
    const mesh = new THREE.Mesh(src.geometry, src.material);
    tmp.copy(src.matrixWorld);
    tmp.premultiply(new THREE.Matrix4().makeTranslation(-centerX, -baseY, -centerZ));
    mesh.applyMatrix4(tmp);
    mesh.name = src.name;
    mesh.applyMatrix4(new THREE.Matrix4().makeScale(normScale, normScale, normScale));
    assignMeshMaterial(mesh);
    proto.add(mesh);
  }

  setTreePalette({ ...treePalette });

  return {
    setPalette(patch) {
      setTreePalette(patch);
    },
    applyPaletteToScene(scene) {
      applyTreePaletteToScene(scene, treePalette);
    },
    placeTree(scene, x, z, { rotY = 0, scale = 1, baseScale = scale } = {}) {
      const g = proto.clone(true);
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      g.scale.setScalar(scale);
      g.userData.treeBaseScale = baseScale;
      g.updateMatrixWorld(true);
      g.traverse((o) => {
        if (o.isMesh && isFluffyCanopyName(o.name)) {
          o.material = createCanopyMaterial(o);
          registerCanopyWind(o);
        }
      });
      scene.add(g);
      return g;
    },
    update(t, sunDir) {
      if (sunDir?.isVector3) lastSunDir.copy(sunDir).normalize();
      const ws = treePalette.windStrength ?? 0.05;
      const wsp = treePalette.windSpeed ?? 0.4;
      const wf = treePalette.windFrequency ?? 5;
      for (const e of windEntries) {
        const { mesh } = e;
        if (!mesh.parent?.visible) continue;
        const wp = mesh.getWorldPosition(tmpCenter);
        const noise = Math.sin(t * wsp + wp.x * wf * 0.08 + e.phase)
          + Math.sin(t * wsp * 0.73 + wp.z * wf * 0.06 + e.phase * 1.3);
        const disp = noise * ws * 0.5;
        mesh.rotation.x = e.baseRotX + disp * 0.35;
        mesh.rotation.z = e.baseRotZ + disp * 0.22;
      }
    },
  };
}