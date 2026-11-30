// The stance triangle (stances.ruleset triangle): the stance a card or enemy move plays and who
// wins a matchup, read from the stances.triangle block. Leaf: imports only the flags.
import { TriangleRules } from './simpleCombatFlags.js';

const BY_EFFECT = 'byEffect';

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
  return lookOf(TriangleRules(subject), stance, 'icons', 'labels');
}

/** How a stance tag shows beside the stance (triangle.tagIcons, triangle.tagLabels), else null. */
export function TriangleTagDisplay(subject, tag)
{
  if (!tag)
  {
    return null;
  }
  return lookOf(TriangleRules(subject), tag, 'tagIcons', 'tagLabels');
}
