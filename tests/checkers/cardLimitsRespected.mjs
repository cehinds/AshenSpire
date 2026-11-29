// tests/checkers/cardLimitsRespected.mjs — no card has more effects or drawbacks than CARD_LIMITS.
// The limits, drawback tables and card files all come from the actionCosts config it is given.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CheckCardLimits } from '../../src/model/cardLimits.js';
import { SingleData } from './load.mjs';

const ACTION_COSTS_CONFIG = 'actionCosts';
const TEXT_ENCODING = 'utf8';
const NAME_SEPARATOR = ' › ';
const DETAIL_JOINER = ' ';

function limitRules(actionCosts)
{
  const limits = actionCosts.CARD_LIMITS;
  return {
    maxEffects: limits.maxEffects,
    maxDrawbacks: limits.maxDrawbacks,
    selfDebuffStatuses: limits.selfDebuffStatuses,
    drawbackOps: actionCosts.DRAWBACK_OPS,
    drawbackKeywordTags: actionCosts.DRAWBACK_KEYWORD_TAGS,
    keywordTags: actionCosts.KEYWORD_TAGS,
    text: limits.text,
    drawbackOpRequires: limits.drawbackOpRequires,
  };
}

function cardResult(file, card, rules)
{
  const problems = CheckCardLimits([card], rules);
  return {
    name: `${file}${NAME_SEPARATOR}${card.id}`,
    ok: problems.length === 0,
    detail: problems.join(DETAIL_JOINER),
  };
}

function fileResults(root, file, rules)
{
  const cards = JSON.parse(readFileSync(resolve(root, file), TEXT_ENCODING));
  return cards.map(card => cardResult(file, card, rules));
}

export function Check({ configs, root })
{
  const actionCosts = SingleData(configs, ACTION_COSTS_CONFIG);
  const rules = limitRules(actionCosts);
  return actionCosts.CARD_LIMITS.cardFiles.flatMap(file => fileResults(root, file, rules));
}
