import { CardChargeRules } from './chargedCost.js';

export const SPELLCRAFT_SKILL = 'item:magic-focus';
export const MANEUVERS_SKILL = 'combatManeuvers';
export const isAbilitySkill = id => id === SPELLCRAFT_SKILL || id === MANEUVERS_SKILL;
export const abilityKindForSkill = id => id === SPELLCRAFT_SKILL ? 'spell' : id === MANEUVERS_SKILL ? 'maneuver' : null;
export const abilityRules = registries => registries.balance.progression.ability;
export function abilityRankAt(registries, level) {
  return Math.max(0, abilityRules(registries).ranksAt.filter(at => level >= at).length - 1);
}
// Optional face texts a grade row may carry over the card's own.
function gradeTexts(profile)
{
  return {
    ...(profile.textTemplate ? { textTemplate: profile.textTemplate } : {}),
    ...(profile.faceTemplate ? { faceTemplate: profile.faceTemplate } : {}),
  };
}

export function applyAbilityGrade(card, rank, chargeRules = undefined)
{
  if (!Array.isArray(card.gradeProfiles))
  {
    return card;
  }
  const chosen = rank ?? card.abilityRank ?? 0;
  const profile = card.gradeProfiles.find(row => row.rank === chosen);
  if (!profile)
  {
    throw new Error(`${card.id}: missing authored ability grade ${chosen}`);
  }
  // manaAsWritten keeps the card's own manaCost over its grade's (a Studio price pin).
  const manaCost = card.manaAsWritten === true
    ? card.manaCost
    : profile.manaCost;
  // The grade price is the action price, so it goes to the field the action-cost step updates.
  // Pre-filling the charged field here would hide that derived price.
  const actionField = (chargeRules ?? CardChargeRules()).actionCostField;
  return {
    ...card,
    [actionField]: profile.actionCost,
    manaCost,
    effects: profile.effects,
    ...gradeTexts(profile),
    ...(profile.traits || {}),
    abilityRank: chosen,
  };
}
// Migration is authored, never a guessed 1..10 -> 0..5 conversion. An absent
// mapping keeps the old instance and resolves its old printed face.
export function migrateAbilityGrades(registries, run) {
  const snapshot = run.combatEntered?.snapshot;
  const active = snapshot?.piles ? Object.values(snapshot.piles).filter(Array.isArray).flat() : [];
  for (const inst of [...(run.deck || []), ...(run.sideboard || []), ...active]) {
    if (inst.abilityRank !== undefined || !registries.cards.has(inst.cardId)) continue;
    const card = registries.cards.get(inst.cardId);
    const mapped = card.legacyGradeMap?.[inst.rank ?? 1];
    if (Number.isInteger(mapped)) { inst.abilityRank = mapped; delete inst.rank; }
    else if ((run.migratedFromRunSchemaVersion || run.schemaVersion) < 22 && card.gradeProfiles) inst.legacyAbility = true;
  }
}
