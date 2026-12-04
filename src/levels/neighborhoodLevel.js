/** Neighborhood HUD shell only — full game loop lives in main.js (WebGPU). */
import { linkStylesheet } from './neighborhoodHud.js';

export function mountNeighborhoodHud(character) {
  linkStylesheet('src/levels/neighborhood.css');
  linkStylesheet('src/tacticalMinimap.css');
  if (document.getElementById('pzo-neighborhood-shell')) return;

  const wrap = document.createElement('div');
  wrap.id = 'pzo-neighborhood-shell';
  wrap.innerHTML = `
    <nav class="pzo-level-nav">
      <a href="./index.html">Menu</a>
      <span id="survivor-tag">${character?.name ? `${character.name} · ${character.profession || 'Survivor'}` : 'Knox County'}</span>
    </nav>
    <div class="hud-bracket tl"></div>
    <div class="hud-bracket tr"></div>
    <div class="hud-bracket bl"></div>
    <div class="hud-bracket br"></div>
    <div class="engine-header">
      <div class="engine-title">ZOMBOID 3D ENGINE v4</div>
      <div class="engine-sub" id="engine-sub">SUBURBAN NEIGHBORHOOD · ISOMETRIC</div>
    </div>`;
  document.body.appendChild(wrap);
  const sub = document.getElementById('engine-sub');
  if (sub && character?.name) {
    sub.textContent = `${String(character.name).toUpperCase()} — NEIGHBORHOOD · FULL PZO STACK`;
  }
}