import { GUI } from 'https://cdn.jsdelivr.net/npm/three@0.169.0/examples/jsm/libs/lil-gui.module.min.js';
import { PLAYER_CHARACTERS, saveConfig } from '../config.js';

export function mountNeighborhoodDevPanel(CONFIG, api) {
  const gui = new GUI({ title: 'PZO · Dev panel (neighborhood)', width: 330 });
  gui.close();
  const on = (ctrl, after) => ctrl.onChange(() => { saveConfig(); if (after) after(); });
  const reload = () => location.reload();

  const fw = gui.addFolder('World / level');
  fw.add({ level: 'neighborhood' }, 'level').name('Active map').disable();
  fw.add({
    greenhouse: () => {
      CONFIG.world.levelId = 'greenhouse';
      saveConfig();
      reload();
    },
  }, 'greenhouse').name('Switch → Greenhouse (reload)');
  on(fw.add(api.zoomControl, 'orthoZoom', 12, 54, 0.5).name('Ortho zoom'));

  const fp = gui.addFolder('Player (reload for model)');
  const charOpts = Object.fromEntries(Object.entries(PLAYER_CHARACTERS).map(([k, v]) => [v.label, k]));
  on(fp.add(CONFIG.player, 'character', charOpts).name('Character GLB'), reload);
  on(fp.add(CONFIG.player, 'walkVelocity', 0.5, 6, 0.05).name('Walk speed'));
  on(fp.add(CONFIG.player, 'runVelocity', 1, 12, 0.05).name('Run speed'));
  on(fp.add(CONFIG.player, 'rotateSpeed', 0.02, 0.25, 0.005).name('Turn speed'));
  on(fp.add(CONFIG.player, 'skeleton').name('Skeleton helper'), (v) => {
    if (api.survivor?.skeleton) api.survivor.skeleton.visible = v;
  });

  const ft = gui.addFolder('Tactical minimap');
  if (CONFIG.tacticalHud) {
    on(ft.add(CONFIG.tacticalHud, 'enabled').name('Minimap on (M)'), reload);
    on(ft.add(CONFIG.tacticalHud, 'autoRotate').name('Rotate with heading'));
    on(ft.add(CONFIG.tacticalHud, 'compass').name('Compass badges'));
    on(ft.add(CONFIG.tacticalHud, 'zoom', 2, 8.5, 0.1).name('Zoom scale'));
  }

  const fx = gui.addFolder('Display');
  on(fx.add(CONFIG, 'stats').name('Show FPS'), (v) => {
    if (api.statsDom) api.statsDom.style.display = v ? '' : 'none';
  });

  gui.add({ resetSpawn: () => { CONFIG.spawn.ready = false; saveConfig(); reload(); } }, 'resetSpawn').name('Back to spawn setup');
  gui.add({ copy: () => navigator.clipboard?.writeText(JSON.stringify(CONFIG, null, 2)) }, 'copy').name('Copy CONFIG JSON');

  return gui;
}