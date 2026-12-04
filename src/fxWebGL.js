/**
 * WebGL fallback — three.js RenderPixelatedPass (webgl_postprocessing_pixel parity).
 * Import map must resolve three/webgpu → three.module.js (see game-webgl.html).
 */
import * as THREE from 'three/webgpu';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPixelatedPass } from 'three/addons/postprocessing/RenderPixelatedPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export function createPipelineWebGL(renderer, scene, camera, cfg) {
  const composer = new EffectComposer(renderer);
  const pixelPass = new RenderPixelatedPass(
    Math.max(1, cfg.pixelate.pixelSize ?? 6),
    scene,
    camera,
  );
  pixelPass.normalEdgeStrength = cfg.pixelate.normalEdgeStrength ?? 0.3;
  pixelPass.depthEdgeStrength = cfg.pixelate.depthEdgeStrength ?? 0;
  composer.addPass(pixelPass);
  composer.addPass(new OutputPass());

  const syncPixel = (px) => {
    const on = px.enabled !== false;
    const size = Math.max(1, Math.round(px.scenePixelSize ?? px.pixelSize ?? 6));
    pixelPass.setPixelSize(on ? size : 1);
    pixelPass.normalEdgeStrength = on ? (px.normalEdgeStrength ?? 0.3) : 0;
    pixelPass.depthEdgeStrength = on ? (px.depthEdgeStrength ?? 0) : 0;
  };

  return {
    post: composer,
    pixelPass,
    lensUniforms: null,
    update() {},
    syncPixel,
    setScreenSize(w, h) {
      composer.setSize(w, h);
    },
    render() {
      composer.render();
    },
  };
}