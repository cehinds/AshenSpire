// The triangle's Block outcome (stances.triangle.blockBonus): a defend card's Block takes its
// matchup bonus when the stance it beats is coming, or its penalty. Pure; previews read it too.
import { configuredStance } from '../model/profileStance.js';
import {
  TriangleRules,
  TriangleActionEffect,
  IsNoEffect,
} from '../model/stanceTriangle.js';

const ANY_ENEMY_INTENT = 'anyEnemyIntent';
const PLAYER_KIND = 'player';

// The player meets every living enemy's telegraphed move.
function enemyIntentStances(ctx)
{
  return (ctx?.enemies || [])
    .filter(enemy => enemy?.alive && enemy.intent)
    .map(enemy => configuredStance(enemy.intent, ctx));
}

// An enemy meets the stance the player holds now.
function playerStances(ctx)
{
  const held = ctx?.player?.combatStance;
  return held
    ? [configuredStance(held, ctx)]
    : [];
}

function opposingStances(ctx, entity)
{
  return entity?.kind === PLAYER_KIND
    ? enemyIntentStances(ctx)
    : playerStances(ctx);
}

/**
 * The matchup's effect on the Block `card` gives `entity`: the bonus when its stance beats a
 * stance it meets, else the penalty when one beats it, else none. Only blockBonus.stances count.
 */
export function TriangleBlockEffect(ctx, entity, card)
{
  const triangle = TriangleRules(ctx);
  const bonus = triangle?.blockBonus;
  if (!card || bonus?.mode !== ANY_ENEMY_INTENT)
  {
    return null;
  }
  const stance = configuredStance(card, ctx);
  if (!bonus.stances?.includes(stance))
  {
    return null;
  }
  const effects = opposingStances(ctx, entity)
    .map(other => TriangleActionEffect(triangle, stance, other))
    .filter(effect => !IsNoEffect(effect));
  const winning = effects.find(effect => effect.multiplier > 1 || effect.flat > 0);
  return winning || effects[0] || null;
}

/** The multiplier on the Block `card` gives `entity` from its matchup, else 1. */
export function TriangleBlockMultiplier(ctx, entity, card)
{
  return TriangleBlockEffect(ctx, entity, card)?.multiplier ?? 1;
}

/** The flat Block the matchup adds to (or takes from) what `card` gives `entity`, else 0. */
export function TriangleBlockFlat(ctx, entity, card)
{
  return TriangleBlockEffect(ctx, entity, card)?.flat || 0;
}
