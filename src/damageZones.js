import * as THREE from 'three/webgpu';
import { inflictWound } from './health.js';

const PARTS_POOL = ['l_leg', 'r_leg', 'l_arm', 'r_arm', 'torso', 'l_hand'];

export function createDamageZones(scene, cfg) {
  const dz = cfg.damageZones || { enabled: true, showMarkers: true, zones: [] };
  const zones = dz.zones || [];
  const group = new THREE.Group();
  group.name = 'damage-zones';
  const editables = [];

  for (const z of zones) {
    const w = (z.hw ?? 1) * 2;
    const d = (z.hd ?? 1) * 2;
    const root = new THREE.Group();
    root.name = `Hazard_${z.id}`;
    root.position.set(z.x, 0, z.z);
    root.userData.editorKind = 'hazard';
    root.userData.hazardZoneId = z.id;

    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({
        color: z.color ?? 0xe85a4f,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = 0.04;
    plane.renderOrder = 2;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(Math.min(w, d) * 0.32, Math.min(w, d) * 0.38, 32),
      new THREE.MeshBasicMaterial({ color: 0xffc9a8, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.045;

    const pick = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.2, d),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.001, depthWrite: false }),
    );
    pick.position.y = 0.05;
    pick.userData.editorPick = true;

    const label = document.createElement('div');
    label.className = 'zone-marker-label';
    label.textContent = z.label || 'Hazard';
    label.dataset.zoneId = z.id;
    document.body.appendChild(label);

    root.add(plane, ring, pick);
    group.add(root);
    z._root = root;
    z._plane = plane;
    z._ring = ring;
    z._label = label;
    z._cooldown = 0;
    z._inside = false;
    editables.push({
      id: `hazard_${z.id}`,
      label: z.label || `Hazard ${z.id}`,
      object: root,
      kind: 'hazard',
    });
  }
  scene.add(group);

  function inZone(px, pz, z) {
    return Math.abs(px - z.x) <= (z.hw ?? 1) && Math.abs(pz - z.z) <= (z.hd ?? 1);
  }

  function pickPart(z) {
    if (z.part) return z.part;
    return PARTS_POOL[Math.floor(Math.random() * PARTS_POOL.length)];
  }

  return {
    group,
    zones,
    editables,
    setVisible(show) {
      group.visible = show;
      for (const z of zones) {
        if (z._label) z._label.style.display = show ? '' : 'none';
      }
    },
    update(dt, playerPos, gameCfg, camera, rendererSize, onHit) {
      if (!gameCfg.damageZones?.enabled || !gameCfg.health?.enabled) return;
      const health = gameCfg.health;
      const t = performance.now() * 0.001;
      for (const z of zones) {
        z._cooldown = Math.max(0, z._cooldown - dt);
        const inside = inZone(playerPos.x, playerPos.z, z);
        if (z._plane?.material) {
          z._plane.material.opacity = 0.28 + 0.12 * Math.sin(t * 3 + z.x);
        }
        if (z._ring) z._ring.scale.setScalar(1 + 0.06 * Math.sin(t * 4 + z.z));

        if (z._root) {
          z.x = z._root.position.x;
          z.z = z._root.position.z;
        }
        if (z._label && camera) {
          const v = new THREE.Vector3(z.x, 0.5, z.z).project(camera);
          const show = v.z < 1 && v.z > -1;
          if (show) {
            const x = (v.x * 0.5 + 0.5) * rendererSize.x;
            const y = (-v.y * 0.5 + 0.5) * rendererSize.y;
            z._label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -120%)`;
            z._label.classList.toggle('active', inside);
          }
          z._label.style.opacity = show ? '1' : '0';
        }

        if (inside && z._cooldown <= 0) {
          z._cooldown = z.interval ?? 2.5;
          const part = pickPart(z);
          const woundOpts = {
            bleeding: !!z.bleeding,
            infected: !!z.infected,
            fracture: !!z.fracture,
          };
          if (z.bleedScale != null) woundOpts.bleedScale = z.bleedScale;
          let injury = z.injury || 'laceration';
          if (z.id === 'glass') injury = Math.random() < 0.6 ? 'glass_shard' : 'glass_cut';
          inflictWound(gameCfg, part, injury, woundOpts);
          const trauma = z.hp ?? 0;
          if (trauma > 0) health.overall = Math.max(0, health.overall - trauma);
          onHit?.({ zone: z, part });
        }
        z._inside = inside;
      }
    },
    dispose() {
      group.removeFromParent();
      for (const z of zones) z._label?.remove();
    },
  };
}