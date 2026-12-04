/** PZ-style survivalist skill tree (interactive, persisted in CONFIG.character.skills). */

export const SKILL_DEFS = [
  { id: 'strength', title: 'STRENGTH', icon: '💪', top: 150, left: 30, active: true },
  { id: 'fitness', title: 'FITNESS', icon: '🏃', top: 215, left: 30, active: true },
  { id: 'sprinting', title: 'SPRINTING', icon: '🥾', top: 215, left: 230, active: true },
  { id: 'lightfooted', title: 'LIGHTFOOTED', icon: '👟', top: 280, left: 230, active: true },
  { id: 'maintenance', title: 'MAINTENANCE', icon: '🔧', top: 215, left: 530, active: true },
  { id: 'axe', title: 'AXE', icon: '🪓', top: 280, left: 450, active: true },
  { id: 'shortblunt', title: 'SHORT BLUNT', icon: '🪵', top: 350, left: 450, active: true },
  { id: 'spear', title: 'SPEAR', icon: '🍢', top: 435, left: 530, active: false },
  { id: 'carpentry', title: 'CARPENTRY', icon: '🛠️', top: 215, left: 770, active: true },
  { id: 'cooking', title: 'COOKING', icon: '🍳', top: 280, left: 690, active: false },
  { id: 'farming', title: 'FARMING', icon: '🥬', top: 280, left: 850, active: false },
  { id: 'foraging', title: 'FORAGING', icon: '⚡', top: 350, left: 690, active: true },
  { id: 'electrical', title: 'ELECTRICAL', icon: '🔌', top: 350, left: 810, active: false },
  { id: 'metalwork', title: 'METALWORKING', icon: '🔦', top: 435, left: 770, active: false },
];

const CONNECTOR_SVG = `<svg class="skills-connector" viewBox="0 0 1000 585" preserveAspectRatio="xMidYMin meet">
  <defs>
    <marker id="sk-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 2 L 8 5 L 0 8 z" fill="#757575" />
    </marker>
    <marker id="sk-arrow-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 2 L 8 5 L 0 8 z" fill="#44c244" />
    </marker>
  </defs>
  <path d="M 500,36 L 500,75 L 140,75 L 140,115" fill="none" stroke="#e1e19d" stroke-width="3" />
  <path d="M 500,75 L 340,75 L 340,115" fill="none" stroke="#e1e19d" stroke-width="3" />
  <path d="M 500,75 L 610,75 L 610,115" fill="none" stroke="#e1e19d" stroke-width="3" />
  <path d="M 500,75 L 820,75 L 820,115" fill="none" stroke="#e1e19d" stroke-width="3" />
  <path d="M 105,202 L 105,215" fill="none" stroke="#757575" stroke-width="3" marker-end="url(#sk-arrow)" />
  <path d="M 340,135 L 340,175 L 305,175 L 305,215" fill="none" stroke="#44c244" stroke-width="3" marker-end="url(#sk-arrow-active)" />
  <path d="M 305,267 L 305,280" fill="none" stroke="#44c244" stroke-width="3" marker-end="url(#sk-arrow-active)" />
  <path d="M 180,241 L 230,241" fill="none" stroke="#44c244" stroke-width="3" marker-end="url(#sk-arrow-active)" />
  <path d="M 610,135 L 610,215" fill="none" stroke="#44c244" stroke-width="3" marker-end="url(#sk-arrow-active)" />
  <path d="M 605,267 L 605,290 L 600,290 L 600,320 L 525,320 L 525,280" fill="none" stroke="#757575" stroke-width="2.5" marker-end="url(#sk-arrow)" />
  <path d="M 615,267 L 615,355 L 600,355" fill="none" stroke="#44c244" stroke-width="2.5" marker-end="url(#sk-arrow-active)" />
  <path d="M 630,267 L 630,461 L 680,461" fill="none" stroke="#e1e19d" stroke-width="2.5" marker-end="url(#sk-arrow)" />
  <path d="M 230,296 L 205,296 L 205,430 L 440,430" fill="none" stroke="#44c244" stroke-width="3" marker-end="url(#sk-arrow-active)" />
  <path d="M 820,135 L 820,215" fill="none" stroke="#e1e19d" stroke-width="3" marker-end="url(#sk-arrow)" />
  <path d="M 680,241 L 770,241" fill="none" stroke="#44c244" stroke-width="3.5" marker-end="url(#sk-arrow-active)" />
  <path d="M 810,267 L 810,290 L 730,290 L 730,280" fill="none" stroke="#e1e19d" stroke-width="3" marker-end="url(#sk-arrow)" />
  <path d="M 845,267 L 845,290 L 910,290 L 910,280" fill="none" stroke="#e1e19d" stroke-width="3" marker-end="url(#sk-arrow)" />
  <path d="M 755,332 L 755,350" fill="none" stroke="#e1e19d" stroke-width="3" marker-end="url(#sk-arrow)" />
  <path d="M 890,332 L 890,350" fill="none" stroke="#e1e19d" stroke-width="3" marker-end="url(#sk-arrow)" />
  <path d="M 765,402 L 765,420 L 805,420 L 805,435" fill="none" stroke="#e1e19d" stroke-width="2.5" marker-end="url(#sk-arrow)" />
  <path d="M 885,402 L 885,420 L 845,420 L 845,435" fill="none" stroke="#e1e19d" stroke-width="2.5" marker-end="url(#sk-arrow)" />
</svg>`;

export function freshSkills() {
  const skills = {};
  for (const def of SKILL_DEFS) {
    skills[def.id] = { level: 0, xp: 0 };
  }
  return skills;
}

export function defaultSkills() {
  const skills = {};
  const seed = {
    strength: [5, 5], fitness: [6, 5], sprinting: [4, 4], lightfooted: [3, 5],
    maintenance: [8, 9], axe: [5, 9], shortblunt: [4, 4], spear: [3, 3],
    carpentry: [9, 9], cooking: [5, 5], farming: [4, 9], foraging: [4, 3],
    electrical: [3, 3], metalwork: [4, 4],
  };
  for (const def of SKILL_DEFS) {
    const s = seed[def.id] || [0, 0];
    skills[def.id] = { level: s[0], xp: s[1] };
  }
  return skills;
}

const SKILLS_DESIGN_W = 1000;
const SKILLS_DESIGN_H = 585;

export function fitSkillsViewport() {
  const scaleEl = document.getElementById('skills-tree-root');
  const body = document.querySelector('#health-panel .window-body');
  if (!scaleEl || !body) return;

  const footer = document.querySelector('#health-panel .skills-xp-footer');
  const footerH = footer ? footer.offsetHeight : 28;
  const pad = 24;
  const gap = 8;
  const availW = Math.max(1, body.clientWidth - pad);
  const availH = Math.max(1, body.clientHeight - footerH - pad - gap);

  const s = Math.min(availW / SKILLS_DESIGN_W, availH / SKILLS_DESIGN_H);
  scaleEl.style.transform = `scale(${s})`;
}

export function mountSkillsTree(root) {
  if (!root || root.dataset.mounted === '1') return;
  root.dataset.mounted = '1';
  root.innerHTML = `${CONNECTOR_SVG}
    <div class="skills-map">
      <div class="skills-profession">
        <h3 id="skills-prof-title">[PROFESSION: SURVIVALIST]</h3>
        <div class="skills-prof-lvl" id="skills-prof-lvl">(Level 0)</div>
        <div class="skills-bar-bg"><div class="skills-bar-fill" id="skills-prof-bar"></div></div>
      </div>
      <div class="skills-cat" style="top:120px;left:100px">PASSIVE</div>
      <div class="skills-cat" style="top:120px;left:280px">AGILITY</div>
      <div class="skills-cat" style="top:120px;left:510px">COMBAT</div>
      <div class="skills-cat" style="top:120px;left:740px">CRAFTING</div>
      <div id="skills-nodes"></div>
    </div>`;
  const nodes = root.querySelector('#skills-nodes');
  for (const def of SKILL_DEFS) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `skill-node${def.active ? ' active' : ''}`;
    el.dataset.skill = def.id;
    el.style.top = `${def.top}px`;
    el.style.left = `${def.left}px`;
    el.innerHTML = `<span class="node-icon">${def.icon}</span>
      <div class="node-details">
        <span class="node-title">[${def.title}]</span>
        <div class="node-status">
          <span>Level <span class="level-text" data-skill-lvl="${def.id}">0</span></span>
          <span class="xp-text"><span data-skill-xp="${def.id}">0</span>/10</span>
        </div>
        <div class="node-progression"><div class="node-progression-fill" data-skill-prog="${def.id}"></div></div>
      </div>`;
    nodes.appendChild(el);
  }
}

export function renderSkillsTree(cfg) {
  const ch = cfg.character;
  document.getElementById('skills-prof-title')?.replaceChildren(document.createTextNode(`[PROFESSION: ${ch.profession.toUpperCase()}]`));
  const pl = document.getElementById('skills-prof-lvl');
  if (pl) pl.textContent = `(Level ${ch.professionLevel})`;
  const pbar = document.getElementById('skills-prof-bar');
  if (pbar) pbar.style.width = `${Math.min(100, ch.professionXP * 10)}%`;
  const sp = document.getElementById('char-skill-points');
  const gx = document.getElementById('char-global-xp');
  if (sp) sp.textContent = String(ch.skillPoints);
  if (gx) gx.textContent = ch.globalXP.toLocaleString();

  for (const def of SKILL_DEFS) {
    const s = ch.skills[def.id] || { level: 0, xp: 0 };
    const lvl = document.querySelector(`[data-skill-lvl="${def.id}"]`);
    const xp = document.querySelector(`[data-skill-xp="${def.id}"]`);
    const prog = document.querySelector(`[data-skill-prog="${def.id}"]`);
    if (lvl) lvl.textContent = String(s.level);
    if (xp) xp.textContent = String(s.xp);
    if (prog) prog.style.width = `${Math.min(100, s.xp * 10)}%`;
  }
  requestAnimationFrame(fitSkillsViewport);
}

export function gainSkillXP(cfg, skillId, amount = 1, onToast) {
  const ch = cfg.character;
  const s = ch.skills[skillId];
  if (!s) return false;
  s.xp += amount;
  ch.globalXP += Math.floor(40 + Math.random() * 80);
  ch.professionXP = Math.min(10, ch.professionXP + amount * 0.15);
  if (s.xp > 10) {
    if (s.level < 10) {
      s.level += 1;
      s.xp = 1;
      ch.skillPoints += 1;
      onToast?.(`Level up! ${skillId} → ${s.level}`);
    } else {
      s.xp = 10;
    }
  }
  return true;
}

export function bindSkillsTree(root, cfg, { onChange, onToast }) {
  mountSkillsTree(root);
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('.skill-node');
    if (!btn) return;
    const id = btn.dataset.skill;
    if (gainSkillXP(cfg, id, 1, onToast)) {
      onChange?.();
      renderSkillsTree(cfg);
    }
  });
}