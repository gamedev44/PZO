/**
 * Dev panel — grass blade/patch/painter + tree canopy/placement controls.
 */
export function bindFoliageDevPanel(gui, {
  CONFIG, on, saveConfig, grassField, fluffyTrees, foliagePainter, applyTreeColors, applyTreeScales, player, scene,
}) {
  if (!CONFIG.foliage) return;

  const ffol = gui.addFolder('Foliage & grass');
  const syncFoliageUi = () => foliagePainter?.syncPickersFromConfig?.();
  const applyGrass = () => {
    grassField?.applyFromConfig?.(CONFIG.foliage);
    saveConfig();
  };
  const grass = CONFIG.foliage.grass;
  const trees = CONFIG.foliage.trees;
  const painter = CONFIG.foliage.painter;
  const scatter = CONFIG.foliage.scatter ?? (CONFIG.foliage.scatter = {
    rectHalfW: 24, rectHalfD: 20, count: 2400,
  });

  const fg = ffol.addFolder('Grass — look');
  on(fg.add(grass, 'enabled').name('Enabled'), (v) => { grassField.setVisible(v); saveConfig(); });
  on(fg.add(grass, 'useGlbBladeTexture').name('GLB blade texture (reload)'));
  on(fg.addColor(grass, 'baseColor').name('Base color'), () => {
    grassField.setColors(grass.baseColor, grass.tipColor);
    syncFoliageUi();
    saveConfig();
  });
  on(fg.addColor(grass, 'tipColor').name('Tip color'), () => {
    grassField.setColors(grass.baseColor, grass.tipColor);
    syncFoliageUi();
    saveConfig();
  });
  on(fg.add(grass, 'bladeHeight', 0.2, 1.4, 0.02).name('Blade height (m)'), applyGrass);
  on(fg.add(grass, 'bladeWidth', 0.02, 0.14, 0.002).name('Blade width (m)'), applyGrass);
  on(fg.add(grass, 'bladeSegments', 3, 12, 1).name('Blade segments'), applyGrass);
  on(fg.add(grass, 'alphaTest', 0.1, 0.7, 0.01).name('Alpha cutout'), applyGrass);
  on(fg.add(grass, 'roughness', 0.4, 1, 0.02).name('Roughness'), applyGrass);
  on(fg.add(grass, 'shadowDarkness', 0, 1, 0.02).name('Shadow intensity'), (v) => {
    grassField.setShadowDarkness(v);
    saveConfig();
  });
  fg.open();

  const fgs = ffol.addFolder('Grass — size & randomness');
  on(fgs.add(grass, 'scaleMin', 0.3, 2, 0.02).name('Scale min'), applyGrass);
  on(fgs.add(grass, 'scaleMax', 0.3, 2.5, 0.02).name('Scale max'), applyGrass);
  on(fgs.add(grass, 'heightJitter', 0, 0.5, 0.01).name('Height jitter'), applyGrass);
  on(fgs.add(grass, 'widthJitter', 0, 0.5, 0.01).name('Width jitter'), applyGrass);
  on(fgs.add(grass, 'yawJitter', 0, 1.2, 0.02).name('Yaw jitter (rad)'), applyGrass);
  on(fgs.add(grass, 'minSpacing', 0.04, 0.35, 0.005).name('Min spacing (m)'), applyGrass);
  fgs.add({ reroll: () => { grassField.randomizeBladeStats(); saveConfig(); } }, 'reroll').name('Re-roll existing blades');
  fgs.open();

  const fgw = ffol.addFolder('Grass — wind');
  on(fgw.add(grass, 'wind', 0, 0.08, 0.001).name('Sway strength'), (v) => { grassField.setWind(v); saveConfig(); });
  on(fgw.add(grass, 'windSpeed', 0, 5, 0.05).name('Speed'), (v) => { grassField.setWindSpeed(v); saveConfig(); });
  on(fgw.add(grass, 'windFlutter', 0, 1, 0.02).name('Flutter'), (v) => { grassField.setWindFlutter(v); saveConfig(); });
  on(fgw.add(grass, 'windDirX', -1, 1, 0.01).name('Dir X'), () => {
    grassField.setWindDirection(grass.windDirX, grass.windDirZ);
    saveConfig();
  });
  on(fgw.add(grass, 'windDirZ', -1, 1, 0.01).name('Dir Z'), () => {
    grassField.setWindDirection(grass.windDirX, grass.windDirZ);
    saveConfig();
  });
  fgw.open();

  const fpatch = ffol.addFolder('Grass — patch / paint');
  on(fpatch.add(painter, 'brush', 0.35, 12, 0.05).name('Brush radius (m)'), () => { syncFoliageUi(); saveConfig(); });
  on(fpatch.add(painter, 'density', 2, 120, 1).name('Blades per dab'), () => { syncFoliageUi(); saveConfig(); });
  on(fpatch.add(painter, 'patchDensityMul', 0.25, 3, 0.05).name('Density multiplier'), () => saveConfig());
  on(fpatch.add(painter, 'spacingJitter', 0, 2, 0.05).name('Position jitter'), () => saveConfig());
  on(fpatch.add(painter, 'scaleJitter', 0, 0.6, 0.02).name('Paint scale jitter'), () => saveConfig());
  on(fpatch.add(painter, 'clumpChance', 0, 1, 0.02).name('Clump chance'), () => saveConfig());
  on(fpatch.add(painter, 'clumpRadius', 0.02, 0.35, 0.01).name('Clump spread (m)'), () => saveConfig());
  on(fpatch.add(painter, 'clumpExtraMin', 0, 8, 1).name('Clump extra min'), () => saveConfig());
  on(fpatch.add(painter, 'clumpExtraMax', 0, 12, 1).name('Clump extra max'), () => saveConfig());
  fpatch.add({ open: () => foliagePainter.setEnabled(true) }, 'open').name('Open painter (P)');
  fpatch.open();

  const fsc = ffol.addFolder('Grass — scatter fill');
  on(fsc.add(scatter, 'rectHalfW', 4, 48, 1).name('Patch half-width'), () => saveConfig());
  on(fsc.add(scatter, 'rectHalfD', 4, 48, 1).name('Patch half-depth'), () => saveConfig());
  on(fsc.add(scatter, 'count', 100, 12000, 50).name('Blades per scatter'), () => saveConfig());
  fsc.add({
    atPlayer: () => {
      grassField.scatterRect(
        player.position.x, player.position.z,
        scatter.rectHalfW ?? 24, scatter.rectHalfD ?? 20,
        scatter.count, painter,
      );
    },
  }, 'atPlayer').name('Scatter patch at player');
  fsc.add({
    defaultLots: () => {
      grassField.scatterRect(-6, 3, scatter.rectHalfW, scatter.rectHalfD ?? 20, scatter.count, painter);
      grassField.scatterRect(14, -8, scatter.rectHalfW * 0.75, scatter.rectHalfD * 0.8, Math.round(scatter.count * 0.6), painter);
    },
  }, 'defaultLots').name('Fill default neighborhood lots');

  const ft = ffol.addFolder('Trees — canopy');
  on(ft.addColor(trees, 'litColor').name('Lit'), () => { applyTreeColors(); syncFoliageUi(); saveConfig(); });
  on(ft.addColor(trees, 'shadowColor').name('Shadow'), () => { applyTreeColors(); syncFoliageUi(); saveConfig(); });
  on(ft.addColor(trees, 'highlightColor').name('Highlight'), () => { applyTreeColors(); syncFoliageUi(); saveConfig(); });
  on(ft.addColor(trees, 'leafA').name('Variant A'), () => { applyTreeColors(); syncFoliageUi(); saveConfig(); });
  on(ft.addColor(trees, 'leafB').name('Variant B'), () => { applyTreeColors(); syncFoliageUi(); saveConfig(); });
  on(ft.add(trees, 'gradientStart', -1, 5, 0.01).name('Grad start'), () => { applyTreeColors(); saveConfig(); });
  on(ft.add(trees, 'gradientEnd', -1, 5, 0.01).name('Grad end'), () => { applyTreeColors(); saveConfig(); });
  on(ft.add(trees, 'highlightStart', -1, 5, 0.01).name('Hi start'), () => { applyTreeColors(); saveConfig(); });
  on(ft.add(trees, 'highlightEnd', -1, 5, 0.01).name('Hi end'), () => { applyTreeColors(); saveConfig(); });
  on(ft.add(trees, 'leafShadowDarkness', 0, 1, 0.02).name('Leaf shadow'), () => { applyTreeColors(); saveConfig(); });
  on(ft.add(trees, 'canopyRoughness', 0.2, 1, 0.02).name('Canopy roughness'), () => { applyTreeColors(); saveConfig(); });
  on(ft.add(trees, 'canopyMetalness', 0, 0.4, 0.01).name('Canopy metalness'), () => { applyTreeColors(); saveConfig(); });
  ft.open();

  const fb = ffol.addFolder('Trees — bark & scale');
  on(fb.addColor(trees, 'barkA').name('Bark dark'), () => { applyTreeColors(); syncFoliageUi(); saveConfig(); });
  on(fb.addColor(trees, 'barkB').name('Bark light'), () => { applyTreeColors(); syncFoliageUi(); saveConfig(); });
  on(fb.add(trees, 'shadowDarkness', 0, 1, 0.02).name('Bark shadow'), () => { applyTreeColors(); saveConfig(); });
  on(fb.add(trees, 'globalShadowDarkness', 0, 1, 0.02).name('Global shadow'), () => { applyTreeColors(); saveConfig(); });
  on(fb.add(trees, 'globalScale', 0.4, 2.2, 0.02).name('Global tree scale'), () => { applyTreeScales?.(); saveConfig(); });
  on(fb.add(trees, 'placeScaleMin', 0.5, 1.5, 0.02).name('New tree scale min (reload)'), () => saveConfig());
  on(fb.add(trees, 'placeScaleMax', 0.5, 2, 0.02).name('New tree scale max (reload)'), () => saveConfig());
  fb.open();

  const ftw = ffol.addFolder('Trees — wind');
  on(ftw.add(trees, 'windStrength', 0, 1, 0.01).name('Strength'), () => saveConfig());
  on(ftw.add(trees, 'windFrequency', 0, 12, 0.05).name('Frequency'), () => saveConfig());
  on(ftw.add(trees, 'windSpeed', 0, 6, 0.05).name('Speed'), () => saveConfig());
  ftw.open();

  ffol.add({ savePaint: () => foliagePainter.panel.querySelector('#fp-save')?.click() }, 'savePaint').name('Save painted grass');
  ffol.open();
}