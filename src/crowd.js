import * as THREE from 'three/webgpu';
import { Fn, add, attributeArray, instanceIndex, storage, transformNormal, transformNormalToView, uint, uniform, vec4, vertexIndex, mat3 } from 'three/tsl';

// GPU-skinned instanced crowd, the webgpu_skinning_instancing_individual technique: one compute pass
// skins every instance. Each instance has its own body proportions, belly weight and time offset.
export function createCrowd(scene, gltf, cfg, B, center) {
  const root = gltf.scene;
  const count = Math.max(1, B.crowd);
  const clip = gltf.animations[0];
  const duration = clip.duration;
  const skinnedMeshes = [];
  root.traverse((child) => {
    if (child.isSkinnedMesh === true) skinnedMeshes.push(child);
  });
  const ref = skinnedMeshes[0];
  const skeleton = ref.skeleton;
  const getBone = (name) => skeleton.bones.find((bone) => bone.name.endsWith(name));
  const targets = [
    getBone('Head'), getBone('Spine'), getBone('Spine2'),
    getBone('LeftArm'), getBone('RightArm'), getBone('LeftForeArm'), getBone('RightForeArm'),
    getBone('LeftUpLeg'), getBone('RightUpLeg'), getBone('LeftLeg'), getBone('RightLeg'),
  ];
  const proportion = {
    head: targets[0],
    belly: targets[1],
    chest: targets[2],
    arms: targets.slice(3, 7),
    legs: targets.slice(7),
    base: targets.map((bone) => bone.scale.clone()),
  };
  const feet = [getBone('LeftFoot'), getBone('RightFoot')];
  const leftFoot = new THREE.Vector3();
  const rightFoot = new THREE.Vector3();

  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  root.position.set(center.x, 0, center.z);

  const bodyTypes = [
    { width: 0.92, height: 1.09, depth: 0.92, belly: 0, headScale: 0.96, bellyWidth: 0.98, chestWidth: 0.98, armLength: 1.03, legLength: 1.04 },
    { width: 1.0, height: 1.05, depth: 0.99, belly: 0, headScale: 0.98, bellyWidth: 1.0, chestWidth: 1.03, armLength: 1.02, legLength: 1.02 },
    { width: 1.0, height: 1.0, depth: 1.0, belly: 0, headScale: 1.0, bellyWidth: 1.0, chestWidth: 1.0, armLength: 1.0, legLength: 1.0 },
    { width: 1.08, height: 0.9, depth: 1.1, belly: 0.75, headScale: 1.06, bellyWidth: 1.12, chestWidth: 1.0, armLength: 0.9, legLength: 0.9 },
    { width: 1.2, height: 0.8, depth: 1.22, belly: 1.6, headScale: 1.12, bellyWidth: 1.24, chestWidth: 1.04, armLength: 0.72, legLength: 0.7 },
  ];

  const bellyWeights = new THREE.StorageBufferAttribute(count, 1);
  const instanceMatrices = new THREE.StorageBufferAttribute(count, 16);
  const bellyWeightsNode = storage(bellyWeights, 'float', count).toReadOnly();
  const instanceMatricesNode = storage(instanceMatrices, 'mat4', count).toReadOnly();

  const timeOffsets = [];
  const variations = [];
  for (let i = 0; i < count; i++) {
    const body = bodyTypes[i % bodyTypes.length];
    const size = i % 2 === 0 ? (i % 4 === 0 ? 0.68 : 0.78) : 1;
    timeOffsets.push(duration * i / count);
    variations.push({ ...body, size, x: 0, y: 0 });
    bellyWeights.array[i] = body.belly;
  }

  // Two rings, one third inner and two thirds outer, like the example.
  function layout() {
    const inner = Math.min(count, Math.max(1, Math.round(count / 3)));
    variations.forEach((v, i) => {
      const isInner = i < inner;
      const idx = isInner ? i : i - inner;
      const n = isInner ? inner : count - inner;
      const a = n > 0 ? (idx / n) * Math.PI * 2 : 0;
      const r = isInner ? cfg.crowd.innerRadius : cfg.crowd.outerRadius;
      v.x = Math.sin(a) * r;
      v.y = Math.cos(a) * r;
    });
  }
  layout();

  const skeletonStates = new Map();
  const computes = [];
  const dummy = new THREE.Object3D();

  function applyProportions(v) {
    const { head, belly, chest, arms, legs, base } = proportion;
    const bones = [head, belly, chest, ...arms, ...legs];
    for (let i = 0; i < bones.length; i++) bones[i].scale.copy(base[i]);
    head.scale.multiplyScalar(v.headScale);
    belly.scale.x *= v.bellyWidth;
    belly.scale.z *= v.bellyWidth;
    chest.scale.x *= v.chestWidth;
    chest.scale.z *= v.chestWidth;
    for (const b of arms) b.scale.y *= v.armLength;
    for (const b of legs) b.scale.y *= v.legLength;
  }

  function getFootCoordinate() {
    feet[0].getWorldPosition(leftFoot);
    feet[1].getWorldPosition(rightFoot);
    ref.worldToLocal(leftFoot);
    ref.worldToLocal(rightFoot);
    return Math.max(leftFoot.z, rightFoot.z);
  }

  let groundFoot = 0;
  function updateInstanceMatrix(index, v) {
    const foot = getFootCoordinate();
    dummy.position.set(v.x, v.y, groundFoot - foot * v.height * v.size);
    dummy.scale.set(v.width, v.depth, v.height).multiplyScalar(v.size);
    dummy.updateMatrix();
    dummy.matrix.toArray(instanceMatrices.array, index * 16);
  }

  function getSkeletonState(skel) {
    let state = skeletonStates.get(skel);
    if (state === undefined) {
      const boneCount = skel.bones.length;
      const boneMatrices = new THREE.StorageBufferAttribute(count * boneCount, 16);
      state = {
        skeleton: skel,
        boneCount,
        boneMatrices,
        boneMatricesNode: storage(boneMatrices, 'mat4', boneMatrices.count).toReadOnly(),
      };
      skeletonStates.set(skel, state);
    }
    return state;
  }

  function createSourceVertexAttribute(geometry) {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const bellyPosition = position.clone();
    const data = new Float32Array(position.count * 12);
    for (let i = 0; i < position.count; i++) {
      const amount = Math.max(0, 1 - Math.abs(position.getY(i) - 0.94) / 0.3) * 0.8;
      bellyPosition.setXYZ(i, position.getX(i) * amount, 0, position.getZ(i) * amount);
      const offset = i * 12;
      data[offset + 0] = position.getX(i);
      data[offset + 1] = position.getY(i);
      data[offset + 2] = position.getZ(i);
      data[offset + 4] = normal.getX(i);
      data[offset + 5] = normal.getY(i);
      data[offset + 6] = normal.getZ(i);
      data[offset + 8] = bellyPosition.getX(i);
      data[offset + 9] = bellyPosition.getY(i);
      data[offset + 10] = bellyPosition.getZ(i);
    }
    return new THREE.StorageBufferAttribute(data, 4);
  }

  function createComputedMesh(source) {
    const geometry = source.geometry.clone();
    const material = source.material.clone();
    const vertexCount = geometry.getAttribute('position').count;
    const skeletonState = getSkeletonState(source.skeleton);

    const sourceVertices = storage(createSourceVertexAttribute(geometry), 'vec4', vertexCount * 3).toReadOnly();
    const skinIndices = storage(new THREE.StorageBufferAttribute(new Uint32Array(geometry.getAttribute('skinIndex').array), 4), 'uvec4', vertexCount).toReadOnly();
    const skinWeights = storage(new THREE.StorageBufferAttribute(geometry.getAttribute('skinWeight').array, 4), 'vec4', vertexCount).toReadOnly();
    const bindMatrix = uniform(source.bindMatrix, 'mat4');
    const bindMatrixInverse = uniform(source.bindMatrixInverse, 'mat4');
    const vertices = attributeArray(count * vertexCount * 2, 'vec4');

    const compute = Fn(() => {
      const sourceVertex = instanceIndex.mod(uint(vertexCount));
      const meshInstance = instanceIndex.div(uint(vertexCount));
      const sourceOffset = sourceVertex.mul(uint(3));
      const targetOffset = instanceIndex.mul(uint(2));
      const boneOffset = meshInstance.mul(uint(skeletonState.boneCount));
      const skinIndex = skinIndices.element(sourceVertex);
      const skinWeight = skinWeights.element(sourceVertex);
      const morphPosition = sourceVertices.element(sourceOffset).xyz.add(sourceVertices.element(sourceOffset.add(uint(2))).xyz.mul(bellyWeightsNode.element(meshInstance)));
      const skinVertex = bindMatrix.mul(morphPosition);
      const boneMatX = skeletonState.boneMatricesNode.element(boneOffset.add(skinIndex.x));
      const boneMatY = skeletonState.boneMatricesNode.element(boneOffset.add(skinIndex.y));
      const boneMatZ = skeletonState.boneMatricesNode.element(boneOffset.add(skinIndex.z));
      const boneMatW = skeletonState.boneMatricesNode.element(boneOffset.add(skinIndex.w));
      const skinMatrix = add(
        skinWeight.x.mul(boneMatX),
        skinWeight.y.mul(boneMatY),
        skinWeight.z.mul(boneMatZ),
        skinWeight.w.mul(boneMatW),
      );
      const skinPosition = bindMatrixInverse.mul(add(
        boneMatX.mul(skinWeight.x).mul(skinVertex),
        boneMatY.mul(skinWeight.y).mul(skinVertex),
        boneMatZ.mul(skinWeight.z).mul(skinVertex),
        boneMatW.mul(skinWeight.w).mul(skinVertex),
      )).xyz;

      const skinMatrix3 = mat3(bindMatrixInverse.mul(skinMatrix).mul(bindMatrix));
      const skinNormal = skinMatrix3.mul(sourceVertices.element(sourceOffset.add(uint(1))).xyz);
      const instanceMatrix = instanceMatricesNode.element(meshInstance);

      vertices.element(targetOffset).assign(vec4(instanceMatrix.mul(skinPosition).xyz, 1));
      vertices.element(targetOffset.add(uint(1))).assign(vec4(transformNormal(skinNormal, instanceMatrix), 0));
    })().compute(count * vertexCount).setName('Compute Instanced Skinning');
    computes.push(compute);

    const meshVertex = instanceIndex.mul(uint(vertexCount)).add(vertexIndex).mul(uint(2));
    material.positionNode = vertices.element(meshVertex).xyz;
    material.normalNode = transformNormalToView(vertices.element(meshVertex.add(uint(1))).xyz).toVarying();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.count = count;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    source.parent.add(mesh);
    source.visible = false;
  }

  root.updateMatrixWorld(true);
  skeleton.update();
  groundFoot = getFootCoordinate();
  for (const s of skinnedMeshes) createComputedMesh(s);
  scene.add(root);

  return {
    root,
    layout,
    update(renderer, t) {
      if (!root.visible) return;
      for (let i = 0; i < count; i++) {
        mixer.setTime(t + timeOffsets[i]);
        applyProportions(variations[i]);
        root.updateMatrixWorld(true);
        for (const state of skeletonStates.values()) {
          state.skeleton.update();
          state.boneMatrices.array.set(state.skeleton.boneMatrices, i * state.boneCount * 16);
        }
        updateInstanceMatrix(i, variations[i]);
      }
      for (const state of skeletonStates.values()) state.boneMatrices.needsUpdate = true;
      instanceMatrices.needsUpdate = true;
      for (const compute of computes) renderer.compute(compute);
    },
  };
}
