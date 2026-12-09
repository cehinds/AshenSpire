// The stance triangle (stances.ruleset triangle): the stance a card or enemy move plays and who
// wins a matchup, read from the stances.triangle block. Leaf: imports only the flags.
import { TriangleRules } from './simpleCombatFlags.js';

const BY_EFFECT = 'byEffect';
const ICONS_KEY = 'icons';
const LABELS_KEY = 'labels';
const TAG_ICONS_KEY = 'tagIcons';
const TAG_LABELS_KEY = 'tagLabels';
// The old Counter maneuver: the engine's id for the Counter mechanic, which a tag may carry.
export const COUNTER_MANEUVER = 'counter';
// An outcomes key names the winner, then the loser: "attack>smash".
const PAIR_SEPARATOR = '>';
const EFFECT_MULTIPLIER = 'multiplier';
const EFFECT_FLAT = 'flat';
const EFFECT_STACKS = 'stacks';
const BONUS_SIDE = 'bonus';
const PENALTY_SIDE = 'penalty';
const TYPE_SUFFIX = 'Type';
const AMOUNT_SUFFIX = 'Amount';
const STATUS_SUFFIX = 'Status';
const NO_EFFECT = Object.freeze({
  multiplier: 1,
  flat: 0,
  stacks: null,
});

export { TriangleRules };

function registryCard(subject, cardId)
{
  const cards = subject?.registries?.cards;
  if (!cardId || !cards?.has?.(cardId))
  {
    return null;
  }
  return cards.get(cardId);
}

function registryMove(subject, enemyId, moveId)
{
  const enemies = subject?.registries?.enemies;
  if (!enemyId || !moveId || !enemies?.has?.(enemyId))
  {
    return null;
  }
  return enemies.get(enemyId)?.moves?.[moveId] || null;
}

// A play carrier holds no effects of its own; its card or enemy move in the registries does.
function effectSource(subject, carrier, rules)
{
  const keys = rules.flatMap(rule => rule.keys || []);
  const ownEffects = Array.isArray(carrier?.effects) || keys.some(key => carrier?.[key] != null);
  if (ownEffects)
  {
    return carrier;
  }
  return registryCard(subject, carrier?.cardId)
    || registryMove(subject, carrier?.enemyId, carrier?.moveId)
    || carrier;
}

function matchesRule(source, rule)
{
  const ops = rule.ops || [];
  const keys = rule.keys || [];
  const hasOp = (source?.effects || []).some(effect => ops.includes(effect?.op));
  return hasOp || keys.some(key => source?.[key] != null);
}

function stanceByEffect(subject, carrier, byEffect)
{
  const rules = byEffect?.rules || [];
  const source = effectSource(subject, carrier, rules);
  const match = rules.find(rule => matchesRule(source, rule));
  return match
    ? match.stance
    : byEffect?.fallback;
}

/**
 * The triangle stance for a carrier whose maneuver resolved to `legacyId` (null: no maneuver).
 * A triangle stance or an id the map does not name (neutral, staggered) passes through.
 */
export function TriangleStance(subject, carrier, legacyId)
{
  const rules = TriangleRules(subject);
  const cardId = carrier?.cardId ?? carrier?.id;
  const override = cardId
    ? rules.overrides?.[cardId]
    : null;
  if (override)
  {
    return override;
  }
  if (legacyId && rules.include.includes(legacyId))
  {
    return legacyId;
  }
  const mapped = legacyId
    ? rules.map[legacyId] ?? legacyId
    : rules.noManeuver;
  return mapped === BY_EFFECT
    ? stanceByEffect(subject, carrier, rules.byEffect)
    : mapped;
}

/** Whether `attacking` beats `defending` under the triangle; a neutral one never wins or loses. */
export function TriangleBeats(rules, attacking, defending)
{
  const neutral = rules?.neutral || [];
  if (!rules || neutral.includes(attacking) || neutral.includes(defending))
  {
    return false;
  }
  return !!rules.include?.includes(attacking) && !!rules.beats?.[attacking]?.includes(defending);
}

/** The tag an old maneuver keeps under the triangle (triangle.tags), else null. */
export function TriangleTag(rules, legacyId)
{
  if (!rules || !legacyId)
  {
    return null;
  }
  return rules.tags?.[legacyId] ?? null;
}

/**
 * Whether a held stance row stands in old maneuver `legacyId`: its own id, or under the
 * triangle the tag that maneuver became. Maneuvers rows carry no tag, so nothing changes there.
 */
export function HoldsManeuver(subject, row, legacyId)
{
  if (!row)
  {
    return false;
  }
  if (row.maneuver === legacyId)
  {
    return true;
  }
  const tag = TriangleTag(TriangleRules(subject), legacyId);
  return tag != null && row.tag === tag;
}

/** The stance a held row reads its bonus row from: its tag under the triangle, else its id. */
export function RowBenefitStance(row)
{
  return row?.tag || row?.maneuver;
}

/** The defensive family under the triangle (triangle.defensiveFamily), else null. */
export function TriangleDefensiveFamily(subject)
{
  return TriangleRules(subject)?.defensiveFamily || null;
}

// One look row: its icon (an action sigil id) and label, from two flat maps of the triangle.
function lookOf(rules, id, iconKey, labelKey)
{
  const icon = rules?.[iconKey]?.[id];
  const label = rules?.[labelKey]?.[id];
  if (!icon && !label)
  {
    return null;
  }
  return { icon: icon || null, label: label || null };
}

/**
 * How a triangle stance shows (triangle.icons, triangle.labels), or null when neither names
 * it, so the old presentation stays.
 */
export function TriangleDisplay(subject, stance)
{
  return lookOf(TriangleRules(subject), stance, ICONS_KEY, LABELS_KEY);
}

/** How a stance tag shows beside the stance (triangle.tagIcons, triangle.tagLabels), else null. */
export function TriangleTagDisplay(subject, tag)
{
  if (!tag)
  {
    return null;
  }
  return lookOf(TriangleRules(subject), tag, TAG_ICONS_KEY, TAG_LABELS_KEY);
}

function pairKey(winner, loser)
{
  return `${winner}${PAIR_SEPARATOR}${loser}`;
}

/** The outcomes key of a directed matchup ("winner>loser"). */
export const TrianglePairKey = pairKey;

/** The three outcomes map names of one side ("bonus" or "penalty"): type, amount, status. */
export function OutcomeSideKeys(side)
{
  return {
    type: `${side}${TYPE_SUFFIX}`,
    amount: `${side}${AMOUNT_SUFFIX}`,
    status: `${side}${STATUS_SUFFIX}`,
  };
}

// Every edge in `beats` gives the winner winnerMultiplier unless outcomes names its own bonus.
function defaultBonus(rules)
{
  return {
    type: EFFECT_MULTIPLIER,
    amount: rules.winnerMultiplier,
  };
}

// One side of a pair's outcome from the flat outcomes maps (bonusType, bonusAmount, bonusStatus;
// the same for penalty), or null when that side names nothing.
// An amount a row leaves out changes nothing: x1, +0, or no stacks.
const NEUTRAL_AMOUNT = Object.freeze({
  [EFFECT_MULTIPLIER]: 1,
  [EFFECT_FLAT]: 0,
  [EFFECT_STACKS]: 0,
});

export {
  BONUS_SIDE,
  EFFECT_FLAT,
  EFFECT_MULTIPLIER,
  EFFECT_STACKS,
  NEUTRAL_AMOUNT,
  PENALTY_SIDE,
};

function outcomeSide(outcomes, side, key, fallbackMultiplier = NEUTRAL_AMOUNT[EFFECT_MULTIPLIER])
{
  const type = outcomes?.[`${side}${TYPE_SUFFIX}`]?.[key];
  const amount = outcomes?.[`${side}${AMOUNT_SUFFIX}`]?.[key];
  const status = outcomes?.[`${side}${STATUS_SUFFIX}`]?.[key];
  if (type == null && amount == null && status == null)
  {
    return null;
  }
  const kind = type || EFFECT_MULTIPLIER;
  const neutral = kind === EFFECT_MULTIPLIER
    ? fallbackMultiplier
    : NEUTRAL_AMOUNT[kind];
  return {
    type: kind,
    amount: amount ?? neutral,
    status,
  };
}

/**
 * What happens when `winner` beats `loser` (triangle.outcomes, keyed "winner>loser"): the
 * winner's bonus (default winnerMultiplier) and the loser's optional penalty. Null when
 * `winner` does not beat `loser`.
 */
export function TriangleOutcome(rules, winner, loser)
{
  if (!TriangleBeats(rules, winner, loser))
  {
    return null;
  }
  const key = pairKey(winner, loser);
  const bonus = outcomeSide(rules.outcomes, BONUS_SIDE, key, rules.winnerMultiplier);
  return {
    bonus: bonus || defaultBonus(rules),
    penalty: outcomeSide(rules.outcomes, PENALTY_SIDE, key),
  };
}

// One outcome row as the three ways it can change an action.
function effectOf(row)
{
  if (!row)
  {
    return NO_EFFECT;
  }
  if (row.type === EFFECT_FLAT)
  {
    return { ...NO_EFFECT, flat: row.amount };
  }
  if (row.type === EFFECT_STACKS)
  {
    return { ...NO_EFFECT, stacks: { status: row.status, amount: row.amount } };
  }
  return { ...NO_EFFECT, multiplier: row.amount };
}

/**
 * The matchup's effect on an action of stance `acting` against `opposing`: the winner's bonus,
 * or the loser's penalty, or nothing. Stacks go to the actor in both cases.
 */
export function TriangleActionEffect(rules, acting, opposing)
{
  const won = TriangleOutcome(rules, acting, opposing);
  if (won)
  {
    return effectOf(won.bonus);
  }
  const lost = TriangleOutcome(rules, opposing, acting);
  return effectOf(lost?.penalty);
}

/** Whether an action effect changes nothing. */
export function IsNoEffect(effect)
{
  return !effect || effect.multiplier === 1 && !effect.flat && !effect.stacks;
}

/**
 * The old maneuver a held row stands in: under the triangle a tagged row stands in the maneuver
 * its tag came from (triangle.tags), so Counter breaks and casting gear still see it.
 */
export function RowLegacyManeuver(subject, row)
{
  const tags = TriangleRules(subject)?.tags;
  if (!row?.tag || !tags)
  {
    return row?.maneuver;
  }
  const legacy = Object.keys(tags).find(id => tags[id] === row.tag);
  return legacy ?? row.maneuver;
}

/**
 * The matchup's effect on an action of stance `acting` that meets several stances at once: the
 * bonus of the first stance it beats, else the penalty of the first that beats it, else none.
 */
export function TriangleEffectAgainstAny(rules, acting, opposingList)
{
  const beaten = opposingList.find(other => TriangleOutcome(rules, acting, other));
  if (beaten)
  {
    return effectOf(TriangleOutcome(rules, acting, beaten).bonus);
  }
  const winner = opposingList.find(other => TriangleOutcome(rules, other, acting)?.penalty);
  return winner
    ? effectOf(TriangleOutcome(rules, winner, acting).penalty)
    : NO_EFFECT;
}
