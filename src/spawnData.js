/** Project Zomboid–style occupation + trait definitions and survivor build. */
import { freshSkills } from './skillsTree.js';

const BLOOD = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];

export const PROFESSIONS = [
  {
    id: 'unemployed',
    name: 'Unemployed',
    blurb: 'Well-rounded. +8 trait points.',
    traitPoints: 8,
    skills: {},
    traits: [],
  },
  {
    id: 'fireofficer',
    name: 'Fire Officer',
    blurb: 'Fitness, sprinting, axes.',
    traitPoints: 0,
    skills: { fitness: 2, sprinting: 1, axe: 2, strength: 1 },
    traits: ['Axeman'],
  },
  {
    id: 'policeofficer',
    name: 'Police Officer',
    blurb: 'Marksmanship path; fit and strong.',
    traitPoints: 0,
    skills: { fitness: 2, strength: 1, sprinting: 1 },
    traits: [],
  },
  {
    id: 'burglar',
    name: 'Burglar',
    blurb: 'Sneaking and nimble hands.',
    traitPoints: -2,
    skills: { lightfooted: 3, sprinting: 1 },
    traits: ['Burglar'],
  },
  {
    id: 'chef',
    name: 'Chef',
    blurb: 'Cooking and blade work.',
    traitPoints: 0,
    skills: { cooking: 3, shortblunt: 1, foraging: 1 },
    traits: [],
  },
  {
    id: 'carpenter',
    name: 'Carpenter',
    blurb: 'Woodwork and tools.',
    traitPoints: 0,
    skills: { carpentry: 3, maintenance: 1, strength: 1 },
    traits: [],
  },
  {
    id: 'electrician',
    name: 'Electrician',
    blurb: 'Wiring and repairs.',
    traitPoints: 0,
    skills: { electrical: 3, maintenance: 1 },
    traits: [],
  },
  {
    id: 'veteran',
    name: 'Veteran',
    blurb: 'Combat-ready, desensitized.',
    traitPoints: 0,
    skills: { strength: 2, fitness: 2, axe: 1, spear: 1 },
    traits: ['Desensitized'],
  },
  {
    id: 'lumberjack',
    name: 'Lumberjack',
    blurb: 'Axes and strength.',
    traitPoints: 0,
    skills: { axe: 3, strength: 2, fitness: 1 },
    traits: ['Axeman'],
  },
  {
    id: 'nurse',
    name: 'Nurse',
    blurb: 'Calm under pressure, organized.',
    traitPoints: 0,
    skills: { foraging: 1, cooking: 1 },
    traits: ['First Aid'],
  },
];

/** pointDelta: negative = costs points, positive = grants points (PZ rules). */
export const TRAITS = [
  { id: 'athletic', name: 'Athletic', pointDelta: -4, blurb: 'Greater endurance.', skills: { fitness: 2, sprinting: 1 } },
  { id: 'strong', name: 'Strong', pointDelta: -4, blurb: 'More melee knockback.', skills: { strength: 3 } },
  { id: 'fit', name: 'Fit', pointDelta: -2, blurb: 'Slight fitness boost.', skills: { fitness: 1 } },
  { id: 'organized', name: 'Organized', pointDelta: -4, blurb: 'Container bonus (RP).' },
  { id: 'lucky', name: 'Lucky', pointDelta: -4, blurb: 'Loot luck (RP).' },
  { id: 'resilient', name: 'Resilient', pointDelta: -2, blurb: 'Resists infection (RP).' },
  { id: 'outdoorsman', name: 'Outdoorsman', pointDelta: -2, blurb: 'Weather hardy (RP).' },
  { id: 'fastlearner', name: 'Fast Learner', pointDelta: -6, blurb: 'XP gain (RP).' },
  { id: 'weak', name: 'Weak', pointDelta: 6, blurb: 'Less carry strength.', skills: { strength: -2 } },
  { id: 'feeble', name: 'Feeble', pointDelta: 6, blurb: 'Low strength.', skills: { strength: -1 } },
  { id: 'outofshape', name: 'Out of Shape', pointDelta: 4, blurb: 'Low fitness.', skills: { fitness: -2 } },
  { id: 'obese', name: 'Obese', pointDelta: 6, blurb: 'Slow runner.', skills: { fitness: -2, sprinting: -2 } },
  { id: 'smoker', name: 'Smoker', pointDelta: 2, blurb: 'Nicotine stress (RP).' },
  { id: 'clumsy', name: 'Clumsy', pointDelta: 2, blurb: 'Noisy (RP).' },
  { id: 'cowardly', name: 'Cowardly', pointDelta: 2, blurb: 'Panic faster (RP).' },
  { id: 'slowreader', name: 'Slow Reader', pointDelta: 2, blurb: 'Books take longer (RP).' },
];

export function getProfession(id) {
  return PROFESSIONS.find((p) => p.id === id) || PROFESSIONS[0];
}

export function traitPointsRemaining(professionId, selectedTraitIds) {
  const prof = getProfession(professionId);
  let pool = prof.traitPoints;
  for (const id of selectedTraitIds) {
    const t = TRAITS.find((x) => x.id === id);
    if (t) pool += t.pointDelta;
  }
  return pool;
}

export function canBeginSpawn(professionId, selectedTraitIds) {
  if (!professionId) return false;
  const rem = traitPointsRemaining(professionId, selectedTraitIds);
  return rem === 0;
}

function clampLevel(n) {
  return Math.max(0, Math.min(10, n));
}

function pickBlood() {
  return BLOOD[Math.floor(Math.random() * BLOOD.length)];
}

export function buildCharacterFromDraft(draft) {
  const prof = getProfession(draft.professionId);
  const skills = freshSkills();
  const applySkillDelta = (skillId, delta) => {
    if (!skills[skillId] || !delta) return;
    skills[skillId].level = clampLevel(skills[skillId].level + delta);
  };
  for (const [sid, delta] of Object.entries(prof.skills || {})) applySkillDelta(sid, delta);
  for (const tid of draft.traitIds || []) {
    const tr = TRAITS.find((x) => x.id === tid);
    if (!tr) continue;
    for (const [sid, delta] of Object.entries(tr.skills || {})) applySkillDelta(sid, delta);
  }

  const picked = (draft.traitIds || [])
    .map((id) => TRAITS.find((t) => t.id === id)?.name)
    .filter(Boolean);

  const bandageStart = prof.id === 'nurse' ? 10 : prof.id === 'fireofficer' ? 6 : 4;

  return {
    character: {
      activeTab: 'vitals',
      bloodType: pickBlood(),
      name: (draft.name || 'Survivor').trim().slice(0, 32) || 'Survivor',
      profession: prof.name,
      professionId: prof.id,
      professionLevel: 0,
      professionXP: 0,
      traits: [...(prof.traits || []), ...picked],
      weightKg: draft.traitIds?.includes('obese') ? 95 : 78,
      skillPoints: 0,
      globalXP: 0,
      skills,
      temperatureUnit: draft.temperatureUnit === 'C' ? 'C' : 'F',
      temperature: { bodyC: 36.8, ambientC: 21, wetness: 0, wind: 0 },
      stats: { hoursSurvived: 0, zombieKills: 0, distanceKm: 0 },
      _ehrSelected: 'r-hand',
    },
    playerModel: draft.playerModel || 'soldier',
    bandageStart,
  };
}