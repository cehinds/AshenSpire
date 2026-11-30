// Names a fight's triangle stances by the part they play, read from its stances.triangle config,
// so no test spells a stance id that is also a card id (testsNameNoCards).

const ROLE_SEPARATOR = '>';

function triangleOf(subject)
{
  const modules = subject.gameProfile.modules;
  return modules.stances.triangle;
}

// A cast role's stance; an unknown role fails loudly instead of reading undefined.
function castRole(cast, role)
{
  if (!(role in cast))
  {
    throw new Error(`No triangle stance role ${role}`);
  }
  return cast[role];
}

/**
 * The triangle stances of `subject` (a fight or bound registries) by role.
 */
export function StanceCast(subject)
{
  const triangle = triangleOf(subject);
  const guard = triangle.blockBonus.stances[0];
  const breaker = Object.keys(triangle.beats)
    .find(stance => triangle.beats[stance].includes(guard));
  return {
    // The stance whose Block takes the winner bonus.
    guard,
    // The stance the guard beats.
    hitter: triangle.beats[guard][0],
    // The stance that beats the guard.
    breaker,
    // The stance that never wins and never loses.
    idle: triangle.neutral[0],
  };
}

/** A PickCard pick whose `maneuverRole` names a cast role, turned into that stance's maneuver. */
export function CastPick(cast, pick)
{
  if (!pick.maneuverRole)
  {
    return pick;
  }
  const { maneuverRole, ...rest } = pick;
  return {
    ...rest,
    maneuver: castRole(cast, maneuverRole),
  };
}

/** A role name's stance, for fixtures that name stances by role. */
export function CastStance(cast, role)
{
  return castRole(cast, role);
}

/** A "role>role" pair key, turned into the "stance>stance" key the triangle tables use. */
export function CastPairKey(cast, roleKey)
{
  return roleKey
    .split(ROLE_SEPARATOR)
    .map(role => castRole(cast, role))
    .join(ROLE_SEPARATOR);
}
