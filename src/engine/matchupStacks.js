// The stacks a stance matchup outcome grants (stances.triangle.outcomes, type stacks): the
// actor gains them when its hit lands or its Block is gained. Previews never apply them.
import { applyStatus } from './statuses.js';

/** Applies `stacks` ({ status, amount }) to `actor`; returns the stacks applied. */
export function ApplyMatchupStacks(ctx, actor, stacks)
{
  const amount = Math.floor(stacks?.amount || 0);
  if (!actor?.alive || !stacks?.status || !(amount > 0))
  {
    return 0;
  }
  applyStatus(ctx, actor, stacks.status, amount, actor);
  return amount;
}
