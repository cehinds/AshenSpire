// Intent reads never change move selection. Only the engine rolls visibility.
import { combatIntent } from '../content/combatMatchups.js';
import { AttributeHeir } from './attributeCatalog.js';
const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;

const REDUCTION_SOURCES = [
  { attribute: 'wisdom', rule: 'wisdomReduction' },
  { attribute: 'intelligence', rule: 'intelligenceReduction' },
];

// Each retired attribute's rate lands on its heir, so a shared heir is read once with the summed rate.
function reductionPerAttribute(rules)
{
  const rates = new Map();
  for (const { attribute, rule } of REDUCTION_SOURCES)
  {
    const heir = AttributeHeir(attribute);
    rates.set(heir, (rates.get(heir) || 0) + finite(rules[rule], combatIntent[rule]));
  }
  return rates;
}

export function hiddenIntentChance(attributes = {}, rules = {}) {
  const base = finite(rules.baseHiddenChance, combatIntent.baseHiddenChance);
  let chance = base;
  for (const [heir, rate] of reductionPerAttribute(rules))
  {
    chance -= finite(attributes[heir], 0) * rate;
  }
  return Math.max(finite(rules.minimumHiddenChance, combatIntent.minimumHiddenChance),
    Math.min(finite(rules.maximumHiddenChance, combatIntent.maximumHiddenChance), chance));
}

export function combatIntentStance(intent = {}, profile = intent.profile || {}) {
  if (intent.stance) return intent.stance;
  if (intent.kind === 'staggered') return 'staggered';
  if (profile.maneuver === 'counter') return 'countering';
  // Owner 2026-11-01: there is no Evade stance; a move with the evade maneuver stands in Defend and keeps its evade stacks.
  if (profile.maneuver === 'defend' || profile.maneuver === 'evade') return 'defending';
  if (profile.maneuver === 'sweep') return 'sweeping';
  if (profile.camp === 'spell' || profile.camp === 'spells' || profile.camp === 'magic') return 'casting';
  if (profile.maneuver === 'ranged') return 'ranged';
  if (profile.maneuver === 'smash') return 'smashing';
  if (intent.kind === 'block' || intent.kind === 'defend') return 'defending';
  if (profile.maneuver === 'attack' || intent.kind === 'attack' || intent.kind === 'attackDebuff') return 'attacking';
  return 'preparing';
}

// An allowlist protects future fields too: copying an intent and deleting a
// few current fields would reveal new move-specific metadata by accident.
export function concealIntent(intent = {}, profile = intent.profile || {}) {
  const stance = combatIntentStance(intent, profile);
  const kind = stance === 'defending' ? 'block' : stance === 'staggered' ? 'staggered' : 'unknown';
  return {
    kind,
    moveId: null,
    stance,
    hidden: true,
    revealed: false,
    profile: { camp: profile.camp || null, maneuver: profile.maneuver || null },
  };
}
