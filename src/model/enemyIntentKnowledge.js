import { fixCoreEnabled, FixCorePerceptionRollOff } from './fixCoreMechanics.js';
import { fixCoreRules } from './fixCoreRulesCache.js';
import { AttributeHeir, AttributeShortLabel } from './attributeCatalog.js';

const PERCEPTION_SOURCE_ATTRIBUTE = 'wisdom';
const INSIGHT_SOURCE_ATTRIBUTE = 'intelligence';
const IDENTIFICATION_SOURCES = [
  { attribute: PERCEPTION_SOURCE_ATTRIBUTE, weightKey: 'wisdom' },
  { attribute: INSIGHT_SOURCE_ATTRIBUTE, weightKey: 'intelligence' },
];

// The authority creates a read once. UI/preview callers only project it.
export const PREDICTION_CHOICES = Object.freeze(['Attack', 'Smash', 'Sweep', 'Ranged', 'Defend', 'Counter', 'Spell', 'Casting', 'Preparing']);
export const HIDDEN_INTENT_LABELS = Object.freeze(['?', 'Attack?', 'Magic?', 'Preparing?']);
const nonnegative = value => Number.isFinite(value) ? Math.max(0, value) : 0;
// Each old attribute's weight lands on its heir, so a shared heir is read once with the summed weight.
function attributeContribution(row, attributes, kind)
{
  const weights = new Map();
  for (const { attribute, weightKey } of IDENTIFICATION_SOURCES)
  {
    const heir = AttributeHeir(attribute);
    weights.set(heir, (weights.get(heir) || 0) + row[`${weightKey}${kind}`]);
  }
  let total = 0;
  for (const [heir, weight] of weights)
  {
    total += nonnegative(Number(attributes[heir])) * weight;
  }
  return total;
}
export function identificationChance(rules, attributes = {}, level = 1, perception = 0, kind = 'Exact') {
  const row = rules.reads;
  const value = row[`base${kind}`] + attributeContribution(row, attributes, kind)
    + Math.max(0, nonnegative(level) - 1) * row[`level${kind}`] + nonnegative(perception) * row[`perception${kind}`];
  return Math.max(row[`minimum${kind}`], Math.min(row[`maximum${kind}`], value));
}
export function predictionCategory(intent = {}, profile = intent.profile || {}, { charging = false } = {}) {
  if (intent.kind === 'staggered') return 'Staggered';
  const maneuver = profile.maneuver || intent.maneuver;
  if (maneuver === 'defend' || ['block', 'defend'].includes(intent.kind)) return 'Defend';
  if (maneuver === 'counter' || intent.kind === 'counter') return 'Counter';
  if (charging || intent.kind === 'casting') return 'Casting';
  if (['spell', 'spells', 'magic'].includes(profile.camp)) return 'Spell';
  const physical = { attack: 'Attack', smash: 'Smash', sweep: 'Sweep', ranged: 'Ranged' };
  if (Object.hasOwn(physical, maneuver)) return physical[maneuver];
  if (['attack', 'attackDebuff'].includes(intent.kind)) return 'Attack';
  return 'Preparing';
}
export function broadIntentLabel(category) {
  if (['Attack', 'Smash', 'Sweep', 'Ranged'].includes(category)) return 'Attack?';
  return category === 'Spell' ? 'Magic?' : 'Preparing?';
}
export function rollKnowledgeRead(rng, rules, observer, category, { ctx = null, target = {} } = {}) {
  if (fixCoreEnabled(ctx)) {
    const cfg = fixCoreRules(ctx, observer.entity).perception;
    // Owner, 2026-11-14: every intent is exact. No die is drawn from either intent stream, and no perception check is logged.
    if (FixCorePerceptionRollOff({ perception: cfg })) return { visibility: 'exact', label: null, prediction: null, resolved: false, correct: null, credited: false };
    const roll = 1 + Math.floor(rng.float('enemyIntentVisibility') * 20);
    // Keep the legacy clue stream deterministic without exposing a failed exact check.
    rng.float('enemyIntentClue');
    const mentalAttr = AttributeHeir(PERCEPTION_SOURCE_ATTRIBUTE, ctx?.registries);
    const mentalLabel = AttributeShortLabel(mentalAttr, ctx?.registries);
    const wisdom = Number(observer.attributes?.[mentalAttr]) || 0;
    const bonus = (cfg.bonuses || []).reduce((sum, value) => sum + (Number(value) || 0), 0);
    const targetMental = Number(target.attributes?.[mentalAttr]) || 0;
    const dc = cfg.baseDC + targetMental + bonus;
    const total = roll + wisdom, passed = total >= dc;
    return {visibility:passed ? 'exact' : 'unknown',label:passed ? null : '?',
      perception:{roll,wisdom,dc,total,passed,
        dcParts:[{label:'base',value:cfg.baseDC},{label:mentalLabel,value:targetMental},...(bonus ? [{label:'bonus',value:bonus}] : [])]},prediction:null,resolved:false,correct:null,credited:false};
  }
  // Both draws are unconditional; an exact success never shifts future clues.
  const exact = rng.float('enemyIntentVisibility');
  const clue = rng.float('enemyIntentClue');
  const args = [rules, observer.attributes, observer.level, observer.perception];
  const visibility = category === 'Staggered' || exact < identificationChance(...args) ? 'exact'
    : clue < identificationChance(...args, 'Clue') ? 'clue' : 'unknown';
  return { visibility, label: visibility === 'unknown' ? '?' : visibility === 'clue' ? broadIntentLabel(category) : null,
    prediction: null, resolved: false, correct: null, credited: false };
}
export function concealKnowledgeIntent(read, serial) {
  const label = read?.visibility === 'clue' && HIDDEN_INTENT_LABELS.includes(read.label) ? read.label : '?';
  return { kind: 'unknown', hidden: true, revealed: false, stance: 'unknown', moveId: null,
    label, knowledgeRead: read?.visibility === 'clue' ? 'clue' : 'unknown', actionSerial: serial };
}
