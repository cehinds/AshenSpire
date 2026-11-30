// The target aura's matchup under the stance triangle, read the way the live hit reads it
// (profileDamageOffense): the card's stance against the target's defending row, outcome from
// TriangleActionEffect. Null off the triangle, so the maneuvers matchup table stays.
import { configuredStance } from '../../model/profileStance.js';
import {
  IsNoEffect,
  TriangleActionEffect,
  TriangleBeats,
  TriangleRules,
} from '../../model/stanceTriangle.js';
import { defensiveCombatStance } from '../../engine/concurrentStances.js';

// The aura ids TARGET_HUD_AURA colours.
const ADVANTAGE = 'advantage';
const DISADVANTAGE = 'disadvantage';
const NEUTRAL = 'neutral';

function matchupOf(rules, acting, opposing, effect)
{
  if (IsNoEffect(effect))
  {
    return NEUTRAL;
  }
  return TriangleBeats(rules, acting, opposing)
    ? ADVANTAGE
    : DISADVANTAGE;
}

/** `{ matchup, effect, acting, opposing }` for `card` aimed at `target`, or null off the triangle. */
export function TriangleHudMatchup(combat, card, target)
{
  const rules = TriangleRules(combat);
  if (!rules || !card || !target)
  {
    return null;
  }
  const acting = configuredStance(card, combat);
  const defenseRow = defensiveCombatStance(combat, target, card);
  const opposing = configuredStance(defenseRow, combat);
  const effect = TriangleActionEffect(rules, acting, opposing);
  return {
    matchup: matchupOf(rules, acting, opposing, effect),
    effect,
    acting,
    opposing,
  };
}
