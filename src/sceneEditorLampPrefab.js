import * as THREE from 'three/webgpu';

export const DEFAULT_LAMP_PREFAB_MASTER_ID = 'lamp_3';

export function getLampDecorChildren(lamp) {
  if (!lamp?.children) return [];
  return lamp.children.filter((c) => !c.userData?.editorLampCore);
}

export function cloneLampDecorNode(src) {
  const clone = src.clone(true);
  clone.traverse((c) => {
    c.userData.lampDecorClone = true;
    delete c.userData.editorId;
    delete c.userData.editorLabel;
    delete c.userData.editorKind;
    delete c.userData.shapeType;
  });
  clone.userData.lampDecorClone = true;
  return clone;
}

export function rebuildLampDecorClones(entries, masterId, disposeObject3D) {
  const masterEntry = entries.get(masterId);
  if (!masterEntry || masterEntry.kind !== 'lamp') return;
  const decor = getLampDecorChildren(masterEntry.object);
  entries.forEach((e, id) => {
    if (e.kind !== 'lamp' || id === masterId) return;
    for (const ch of [...e.object.children]) {
      if (ch.userData?.lampDecorClone) {
        e.object.remove(ch);
        disposeObject3D(ch);
      }
    }
    for (const src of decor) {
      e.object.add(cloneLampDecorNode(src));
    }
  });
}

export function syncLampDecorTransforms(entries, masterId) {
  const masterEntry = entries.get(masterId);
  if (!masterEntry || masterEntry.kind !== 'lamp') return;
  const decor = getLampDecorChildren(masterEntry.object);
  entries.forEach((e, id) => {
    if (e.kind !== 'lamp' || id === masterId) return;
    const clones = getLampDecorChildren(e.object);
    decor.forEach((src, i) => {
      const dst = clones[i];
      if (!dst) return;
      dst.position.copy(src.position);
      dst.rotation.copy(src.rotation);
      dst.scale.copy(src.scale);
      if (src.material?.color && dst.material?.color) dst.material.color.copy(src.material.color);
    });
  });
}

export function isDecorOnLamp(object, lampObject) {
  if (!object || !lampObject) return false;
  return object.parent === lampObject && !object.userData?.editorLampCore;
}