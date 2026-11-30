// Two tags of one family on one carrier never throw: the authored rule in
// balance.tagMechanics.identityConflicts picks the winner, and every tag stays on the carrier.
import { balance } from '../content/balance.js';

const IdentityConflicts = balance.tagMechanics.identityConflicts;
const FirstAuthoredWins = 'first';

// The authored value that wins when the family has no list or lists none of the values.
function unlistedWinner(values)
{
  return IdentityConflicts.unlistedWinner === FirstAuthoredWins
    ? values[0]
    : values[values.length - 1];
}

/** The value of `family` (no colon) a carrier with these values takes; null when it has none. */
export function ResolveTagConflict(values, family)
{
  if (!values.length)
  {
    return null;
  }
  if (values.length === 1)
  {
    return values[0];
  }
  const precedence = IdentityConflicts.precedence?.[family] || [];
  const listed = precedence.find(value => values.includes(value));
  return listed ?? unlistedWinner(values);
}

/** True when an authored attack source and damage components outrank its source: and damage: tags. */
export function AuthoredAttackWins()
{
  return IdentityConflicts.authoredAttackWins !== false;
}
