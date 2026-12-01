// Construct only learned facts. Locked facts never enter renderer models.
import { knowledgeProgress, KNOWLEDGE_STAGE_NAMES } from './enemyKnowledgeProfile.js';
import { combatProfileFor } from './combatCardProfile.js';
import { enemyMoveCards } from './enemyMoveCards.js';
import { predictionCategory, broadIntentLabel } from './enemyIntentKnowledge.js';
import { enemyKnowledge } from '../content/enemyKnowledge.js';
import { combatExpansionEquipment } from '../content/combatExpansionEquipment.js';
import { schoolResistanceMultiplier } from './combatRatings.js';
import { weaknessTraitRows } from './enemyWeaknessRules.js';
import { ClueReadLook } from './stanceLook.js';

const CLUE_MARK = '?';
const words = value => String(value || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ').replace(/^./, char => char.toUpperCase());
// A fixed HP (an authored override pins the range) reads as one number, not "50–50".
function baseHpText(range)
{
    const [lowest, highest] = range;
    return lowest === highest
        ? String(lowest)
        : `${lowest}–${highest}`;
}

// A known move's broad word: the stance triangle.reads maps its clue to, else the clue's own word.
function broadDetail(registries, clueLabel)
{
  const look = ClueReadLook(registries, clueLabel);
  return look?.label ?? clueLabel.replace(CLUE_MARK, '');
}

export function learnedEnemyMoveCards(def, stage, { registries = null, combatMatchupRules = null,
  combatExpansionVersion = 1, stanceRules = null } = {}) {
  if (stage < 3) return null;
  if (stage === 3) return Object.entries(def.moves || {}).map(([moveId, move]) => {
    const profile = combatProfileFor({ ...move, enemyId: def.id, moveId });
    const category = predictionCategory({ kind: move.intent }, profile);
    return { id: `${def.id}:${moveId}`, moveId, name: move.name || words(moveId), active: false,
      detail: broadDetail(registries, broadIntentLabel(category)),
      meta: 'Known move',
      tags: [],
      combatTags: [] };
  });
  // Strip phase/repeat/delay/lock rules before the ordinary card projector sees
  // them. Stage four gets authored base effects, with no current enemy scaling.
  const catalog = stage >= 5 ? def : {
    id: def.id,
    moves: Object.fromEntries(Object.entries(def.moves || {}).map(([moveId, move]) => [moveId,
      Object.fromEntries(Object.entries(move).filter(([key]) => ['name', 'intent', 'damage', 'hits', 'block', 'effects', 'tags', 'counterDamage', 'counterPoiseDamage', 'counterPayload'].includes(key)))])),
  };
  return enemyMoveCards(catalog, { registries, combatMatchupRules, combatExpansionVersion, stanceRules });
}

// `weaknesses` (optional): the live enemy's own list. A fight passes it so a non-Core fight, whose enemies carry none, shows none (SPEC 5.3);
// the bestiary omits it and reads the definition's.
export function projectEnemyKnowledge(def, record, { target = enemyKnowledge.bestiary.encountersToMaster, registries = null, combatMatchupRules = null, equipmentRules = combatExpansionEquipment, ratingsRules = null,
  combatExpansionVersion = 1, stanceRules = null, ...extra } = {}) {
  const progress = knowledgeProgress(record, target);
  const stage = progress.stage;
  const defenses = equipmentRules.enemies?.[def.id];
  const stages = KNOWLEDGE_STAGE_NAMES.slice(1).map((label, index) => ({ stage: index + 1, label,
    learned: stage >= index + 1, requiredPoints: [1, Math.ceil(progress.target * .2), Math.ceil(progress.target * .4), Math.ceil(progress.target * .7), progress.target][index] }));
  return {
    id: stage >= 1 ? def.id : null, name: stage >= 1 ? def.name : 'Unknown enemy', progress, stages,
    lore: stage >= 1 ? (Array.isArray(def.lore) ? [...def.lore] : def.lore ? [def.lore] : []) : null,
    role: stage >= 1 ? (def.role || words(def.size)) : null,
    resources: stage >= 2 ? [
      Array.isArray(def.hp) && { label: 'Base HP', value: baseHpText(def.hp) },
      def.poiseMax != null && { label: 'Base Poise', value: String(def.poiseMax) },
      { label: 'Base Ward rating', value: String(def.poiseMax || 1) },
      { label: 'Base armour class', value: words(defenses?.armorClass || 'medium') },
      ...Object.keys(def.damageResistanceBySchool || {}).map(school => ({ label: `${words(school)} resistance`, value: `${Math.round((1 - schoolResistanceMultiplier({ ratingsRules }, def, school)) * 100)}%` })),
      ...Object.entries(defenses?.flat || {}).map(([type, amount]) => ({ label: `${words(type)} flat resistance`, value: `${amount} point${amount === 1 ? '' : 's'}` })),
      ...Object.entries(defenses?.weak || {}).map(([type, amount]) => ({ label: `${words(type)} weakness`, value: `${amount}%` })),
      ...Object.entries(defenses?.resist || {}).map(([type, amount]) => ({ label: `${words(type)} resistance`, value: `${amount}%` })),
    ].filter(Boolean) : null,
    traits: stage >= 2 ? [
      ...weaknessTraitRows(Object.hasOwn(extra, 'weaknesses') ? extra.weaknesses : def.weaknesses),
      ...(def.traits || []).map(trait => typeof trait === 'string' ? { name: words(trait) } : { name: trait.name, detail: trait.detail || '' }),
      ...Object.entries(defenses?.traits || {}).filter(([, value]) => value === true || (value && typeof value === 'object')).map(([name, value]) => ({ name: words(name), detail: value === true ? '' : Object.entries(value).map(([type, amount]) => `${words(type)}: ${amount}%`).join(', ') })),
    ] : null,
    moveCards: learnedEnemyMoveCards(def, stage, { registries, combatMatchupRules, combatExpansionVersion, stanceRules }),
  };
}
