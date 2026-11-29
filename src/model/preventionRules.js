// How Invulnerability and Decoy meet a hit, authored in combatExpansionMatchups.json (prevention):
// the spend order against Evade, and whether each status spends a stack per hit or per action.
import { combatExpansionMatchups } from '../content/combatMatchups.js';

export const PreventionOrder = Object.freeze({
  evadeFirst: 'evadeFirst',
  preventionFirst: 'preventionFirst',
});

export const PreventionSpend = Object.freeze({
  perHit: 'perHit',
  perAction: 'perAction',
});

const ORDER_VALUES = Object.values(PreventionOrder);
const SPEND_VALUES = Object.values(PreventionSpend);

function isRecord(value)
{
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// A run saved before these rules carries no block, so it reads the shipped one.
export function PreventionRules(ctx)
{
  const carried = ctx?.combatExpansionRules?.matchups || ctx?.combatExpansionMatchupRules;
  return carried?.prevention ?? combatExpansionMatchups.prevention;
}

export function PreventionFirst(ctx)
{
  return PreventionRules(ctx).order === PreventionOrder.preventionFirst;
}

// A status the rules do not list keeps the one-stack-per-action rule of its tooltip.
export function SpendsPerHit(ctx, status)
{
  const spend = PreventionRules(ctx).spend ?? {};
  return spend[status] === PreventionSpend.perHit;
}

/** Problems with a carried prevention block; an absent block is fine (the shipped one applies). */
export function PreventionRulesProblems(rules, path)
{
  if (rules === undefined)
  {
    return [];
  }
  if (!isRecord(rules))
  {
    return [`${path} must be an object`];
  }
  const problems = [];
  if (!ORDER_VALUES.includes(rules.order))
  {
    problems.push(`${path}.order must be one of ${ORDER_VALUES.join(', ')}`);
  }
  if (!isRecord(rules.spend))
  {
    return [
      ...problems,
      `${path}.spend must be an object`,
    ];
  }
  for (const [status, spend] of Object.entries(rules.spend))
  {
    if (!SPEND_VALUES.includes(spend))
    {
      problems.push(`${path}.spend.${status} must be one of ${SPEND_VALUES.join(', ')}`);
    }
  }
  return problems;
}
