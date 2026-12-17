// src/model/validate/entityCross.js — entity cross checks, sigils, consumables and companions.
// Split out of validate.js's collectContentProblems: same errors, same order. `ctx` carries the
// cross-reference data earlier sections built (and the data this one hands on).

import { sigils as shippedSigils } from '../../content/sigils.js';
import { consumables as shippedConsumables } from '../../content/consumables.js';
import { companions as shippedCompanions } from '../../content/companions.js';
import { consumableTableProblems, companionTableProblems } from '../consumables.js';
import { validateEffects, validatePredicate } from './effectGrammar.js';
import { validateCardRamp, validateCardContest, validateCardTemplates, validateRelicTemplate } from './templates.js';
import { relicPropertyTagIndex } from './propertyRules.js';
import { validateSigils } from './sigilRows.js';
import { UPGRADE_OPTION_KINDS } from '../cardUpgradeSteps.js';
import { ITEM_PROPERTIES } from '../../content/itemProperties.js';

const cardPath = (card) => `cards.${card.id}`;

// A card naming a class the game lacks. Off with character creation: the fight's class is fixed.
export function cardClassProblems(b, err, ctx) {
  for (const card of b.cards || []) {
    const known = card.class === 'colorless' || ctx.ids.classes.has(card.class);
    if (typeof card.class === 'string' && !known) {
      err(`${cardPath(card)}.class`, `class '${card.class}' is neither a class id nor 'colorless'`);
    }
  }
}

export function entityCrossProblems(b, err, ctx) {
  const { ids, vctx } = ctx;
  // ---- entity-specific cross checks ----------------------------------------
  for (const card of b.cards || []) {
    const path = cardPath(card);
    validateCardTemplates(card, path, err);
    validateCardRamp(card, path, err);
    validateCardContest(card, path, err);
    if (card.burden) {
      for(const key of ['skipActions','staminaTax','manaTax']) if(card.burden[key]!==undefined && (!Number.isSafeInteger(card.burden[key]) || card.burden[key]<0 || card.burden[key]>10)) err(`${path}.burden.${key}`,'must be bounded nonnegative integer');
    }
    for (const [i, kind] of (Array.isArray(card.upgradeMenu) ? card.upgradeMenu : []).entries()) if (!UPGRADE_OPTION_KINDS.includes(kind)) err(`${path}.upgradeMenu[${i}]`, `unknown upgrade option '${kind}'`);
    for (const [growth, at] of [[card.costGrowth, `${path}.costGrowth`], [card.upgrade?.costGrowth, `${path}.upgrade.costGrowth`]]) {
      if (!growth) continue;
      for (const key of ['stamina','mana']) if (growth[key]!==undefined && (!Number.isSafeInteger(growth[key]) || Math.abs(growth[key])>10)) err(`${at}.${key}`,'must be an integer from -10 to 10');
      for (const key of ['perUse','max']) if (growth[key]!==undefined && (!Number.isSafeInteger(growth[key]) || growth[key]<1 || growth[key]>100)) err(`${at}.${key}`,'must be an integer from 1 to 100');
    }
    for (const [i,variant] of (card.effectVariants || []).entries()) { validatePredicate(variant.if,`${path}.effectVariants[${i}].if`,vctx);validateEffects(variant.effects,`${path}.effectVariants[${i}].effects`,vctx); }
  }

  const relicTagsByRelic = relicPropertyTagIndex(b);
  const propertyRulesByTag = new Map(
    (Array.isArray(b.propertyRules) ? b.propertyRules : [])
      .filter((rule) => rule && typeof rule.tag === 'string')
      .map((rule) => [rule.tag, rule]));
  for (const relic of b.relics || []) {
    validateRelicTemplate(relic, `relics.${relic.id}`, err, propertyRulesByTag, relicTagsByRelic, b);
    if (Array.isArray(relic.triggers) && relic.triggers.length) {
      err(`relics.${relic.id}.triggers`, `authors triggers on the relic, which no longer reads them — a relic's triggers are its property rule now: register a '${relic.id}' tag in games/ashenspire/content/tags.csv with domain 'property', move these to games/ashenspire/content/propertyRuleEffects.json under that tag, and add 'relic,,${relic.id},${relic.id}' to games/ashenspire/content/tagging.csv`);
    }
    const poiseAdd = relic && relic.passives && relic.passives.poiseThresholdAdd;
    if (poiseAdd != null && (!Number.isFinite(poiseAdd) || !Number.isInteger(poiseAdd) || poiseAdd < 0)) {
      err(`relics.${relic.id}.passives.poiseThresholdAdd`, `must be a finite non-negative integer, got ${JSON.stringify(poiseAdd)}`);
    }
    // A relic's authored item properties must name rows of games/ashenspire/content/itemProperties.json.
    for (const [index, id] of (Array.isArray(relic.properties) ? relic.properties : []).entries()) {
      if (!ITEM_PROPERTIES.some((row) => row.id === id)) err(`relics.${relic.id}.properties[${index}]`, `names no item property: '${id}'`);
    }
  }

  // ---- sigils (SPEC §14.3, §15.4): { id, name, rarity, cost?, blurb } --------
  // What a sigil does is its tagging row and that leaf's rule, so a sigil adds
  // nothing to the engine's vocabulary. A legendary sigil is §15.4's: attuned,
  // no cost, never stock, and exactly one property tag.
  validateSigils(b.sigils === undefined ? shippedSigils : b.sigils, vctx, b);

  // ---- consumables and companions (SPEC §14.3, step 5b) ----------------------
  // Whole numbers with a [NOTE] each, a sale never above the price, a skill
  // book's track a derived non-class one; a companion writes no triggers — its
  // property is its tagging.csv row, a leaf under the companion branch.
  consumableTableProblems(b.consumables === undefined ? shippedConsumables : b.consumables, b, err);
  companionTableProblems(b.companions === undefined ? shippedCompanions : b.companions, b, err);
}
