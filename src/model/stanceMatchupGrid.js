// Stance matchup grid model: reads and writes the existing triangle.stances list (who beats whom)
// and the triangle.outcomes "winner>loser" maps, so Studio's grid and the stance rules picker
// edit the same data. Leaf: imports the stance list, the triangle's own key names and the
// module's matchup cell defaults.
import stanceDefaults from '../../games/ashenspire/modules/stances/defaults.json' with { type: 'json' };
import {
  StanceListEngineKeys,
  StanceListFromRules,
} from './stanceList.js';
import {
  BONUS_SIDE,
  EFFECT_FLAT,
  EFFECT_MULTIPLIER,
  EFFECT_STACKS,
  NEUTRAL_AMOUNT,
  OutcomeSideKeys,
  PENALTY_SIDE,
  TrianglePairKey,
} from './stanceTriangle.js';

const NO_TEXT = '';
const SIDES = Object.freeze([
  BONUS_SIDE,
  PENALTY_SIDE,
]);
const SIDE_DEFAULT_TYPE = Object.freeze({ ...stanceDefaults.matchupCell.defaultTypeBySide });
const SIDE_KEYS = Object.freeze({
  [BONUS_SIDE]: OutcomeSideKeys(BONUS_SIDE),
  [PENALTY_SIDE]: OutcomeSideKeys(PENALTY_SIDE),
});
const OUTCOME_KEYS = SIDES.flatMap(side => Object.values(SIDE_KEYS[side]));

/** Canonical flat-map key for a directed stance matchup ("winner>loser"). */
export const MatchupPairKey = TrianglePairKey;

const FLAT_RULE_KEYS = Object.freeze(Object.keys(StanceListEngineKeys([])));

function isRecord(value)
{
  return value !== null && Object(value) === value && !Array.isArray(value);
}

function hasStances(triangle)
{
  return Array.isArray(triangle?.stances) && triangle.stances.length > 0;
}

function flatRulesOf(triangle)
{
  return hasStances(triangle)
    ? StanceListEngineKeys(triangle.stances)
    : triangle || {};
}

// The engine deep-merges a triangle over its base: records merge by key, anything else replaces.
function mergedRule(baseValue, ownValue)
{
  if (ownValue === undefined)
  {
    return baseValue;
  }
  return isRecord(baseValue) && isRecord(ownValue)
    ? {
      ...baseValue,
      ...ownValue,
    }
    : ownValue;
}

function mergedFlatRules(triangle, baseTriangle)
{
  const base = flatRulesOf(baseTriangle);
  return Object.fromEntries(FLAT_RULE_KEYS.map(key => [
    key,
    mergedRule(base[key], triangle[key]),
  ]));
}

function hasOwnFlatRules(triangle)
{
  return FLAT_RULE_KEYS.some(key => triangle?.[key] !== undefined);
}

// Own stances list, else own flat rules over the base's, else the base: what the engine reads.
function effectiveStanceList(triangle, baseTriangle)
{
  if (hasStances(triangle))
  {
    return triangle.stances;
  }
  if (hasOwnFlatRules(triangle))
  {
    return StanceListFromRules(mergedFlatRules(triangle, baseTriangle));
  }
  if (hasStances(baseTriangle))
  {
    return baseTriangle.stances;
  }
  return StanceListFromRules(baseTriangle || {});
}

/** Enabled stances shown as grid rows and columns, in list order (tags and disabled left out). */
export function GridStances(triangle, baseTriangle = null)
{
  const list = effectiveStanceList(triangle, baseTriangle);
  const keys = StanceListEngineKeys(list);
  return keys.include.map(id => ({
    id,
    name: keys.labels[id] || id,
    icon: keys.icons[id] || NO_TEXT,
    neutral: keys.neutral.includes(id),
  }));
}

function readMapValue(triangle, baseTriangle, mapKey, pairKey)
{
  const own = triangle?.outcomes?.[mapKey];
  if (own && Object.hasOwn(own, pairKey))
  {
    return own[pairKey];
  }
  return baseTriangle?.outcomes?.[mapKey]?.[pairKey];
}

function baseHasSide(baseTriangle, side, pairKey)
{
  const outcomes = baseTriangle?.outcomes;
  return Object.values(SIDE_KEYS[side]).some(mapKey => outcomes?.[mapKey]?.[pairKey] !== undefined);
}

function winnerBeatsLoser(triangle, baseTriangle, winner, loser)
{
  const list = effectiveStanceList(triangle, baseTriangle);
  const neutralIds = list.filter(entry => entry.neutral).map(entry => entry.id);
  if (neutralIds.includes(winner) || neutralIds.includes(loser))
  {
    return false;
  }
  const entry = list.find(item => item.id === winner);
  const beats = Array.isArray(entry?.beats)
    ? entry.beats
    : triangle?.beats?.[winner] ?? baseTriangle?.beats?.[winner] ?? [];
  return beats.includes(loser);
}

// The winner's multiplier comes from the triangle block, then the base one; none means neutral.
function winnerMultiplierOf(triangle, baseTriangle)
{
  return triangle?.winnerMultiplier
    ?? baseTriangle?.winnerMultiplier
    ?? NEUTRAL_AMOUNT[EFFECT_MULTIPLIER];
}

/** Default bonus/penalty values for a newly checked matchup cell. */
export function DefaultMatchupCell(triangle, baseTriangle = null)
{
  return {
    beats: false,
    bonusType: SIDE_DEFAULT_TYPE[BONUS_SIDE],
    bonusAmount: winnerMultiplierOf(triangle, baseTriangle),
    bonusStatus: NO_TEXT,
    hasPenalty: false,
    penaltyType: SIDE_DEFAULT_TYPE[PENALTY_SIDE],
    penaltyAmount: NEUTRAL_AMOUNT[SIDE_DEFAULT_TYPE[PENALTY_SIDE]],
    penaltyStatus: NO_TEXT,
  };
}

// A side the maps already name resolves like the engine's outcomeSide (missing type is a
// multiplier, missing amount is that type's neutral); an unnamed side takes the new-cell defaults.
function sideValues(context, side, fallback)
{
  const { triangle, baseTriangle, pairKey } = context;
  const keys = SIDE_KEYS[side];
  const type = readMapValue(triangle, baseTriangle, keys.type, pairKey);
  const amount = readMapValue(triangle, baseTriangle, keys.amount, pairKey);
  const status = readMapValue(triangle, baseTriangle, keys.status, pairKey);
  const present = type != null || amount != null || status != null;
  if (!present)
  {
    return {
      present,
      type: fallback.type,
      amount: fallback.amount,
      status: NO_TEXT,
    };
  }
  const kind = type || EFFECT_MULTIPLIER;
  const neutral = kind === EFFECT_MULTIPLIER
    ? fallback.presentMultiplier
    : NEUTRAL_AMOUNT[kind];
  return {
    present,
    type: kind,
    amount: amount ?? neutral,
    status: status || NO_TEXT,
  };
}

// A penalty the base bundle had, now set to nothing, counts as removed.
function penaltyIsPresent(penalty, baseHadPenalty)
{
  const neutral = penalty.type === EFFECT_FLAT
    && Number(penalty.amount) === NEUTRAL_AMOUNT[EFFECT_FLAT]
    && !penalty.status;
  return penalty.present && !(baseHadPenalty && neutral);
}

/** Reads one cell (row winner vs column loser) from triangle rules with optional base fallback. */
export function ReadMatchupCell(triangle, winner, loser, baseTriangle = null)
{
  const defaults = DefaultMatchupCell(triangle, baseTriangle);
  const context = {
    triangle,
    baseTriangle,
    pairKey: MatchupPairKey(winner, loser),
  };
  const bonus = sideValues(context, BONUS_SIDE, {
    type: defaults.bonusType,
    amount: defaults.bonusAmount,
    presentMultiplier: winnerMultiplierOf(triangle, baseTriangle),
  });
  const penalty = sideValues(context, PENALTY_SIDE, {
    type: defaults.penaltyType,
    amount: defaults.penaltyAmount,
    presentMultiplier: NEUTRAL_AMOUNT[EFFECT_MULTIPLIER],
  });
  const baseHadPenalty = baseHasSide(baseTriangle, PENALTY_SIDE, context.pairKey);
  return {
    beats: winnerBeatsLoser(triangle, baseTriangle, winner, loser),
    bonusType: bonus.type,
    bonusAmount: bonus.amount,
    bonusStatus: bonus.status,
    hasPenalty: penaltyIsPresent(penalty, baseHadPenalty),
    penaltyType: penalty.type,
    penaltyAmount: penalty.amount,
    penaltyStatus: penalty.status,
  };
}

function ensureOutcomes(triangle)
{
  triangle.outcomes ??= {};
  for (const key of OUTCOME_KEYS)
  {
    triangle.outcomes[key] ??= {};
  }
  return triangle.outcomes;
}

// A pair the base bundle names is set to a neutral row, so a deep merge cannot bring it back.
// A base status would come back through deep-merge, so an empty override blanks it.
function blankBaseStatus(outcomes, baseTriangle, statusKey, pairKey)
{
  if (baseTriangle?.outcomes?.[statusKey]?.[pairKey] !== undefined)
  {
    outcomes[statusKey][pairKey] = NO_TEXT;
  }
}

function clearSide(outcomes, baseTriangle, side, pairKey)
{
  const keys = SIDE_KEYS[side];
  for (const mapKey of Object.values(keys))
  {
    delete outcomes[mapKey][pairKey];
  }
  if (!baseHasSide(baseTriangle, side, pairKey))
  {
    return;
  }
  const neutralType = SIDE_DEFAULT_TYPE[side];
  outcomes[keys.type][pairKey] = neutralType;
  outcomes[keys.amount][pairKey] = NEUTRAL_AMOUNT[neutralType];
  blankBaseStatus(outcomes, baseTriangle, keys.status, pairKey);
}

function writeSide(outcomes, baseTriangle, side, pairKey, values)
{
  const keys = SIDE_KEYS[side];
  const type = values.type || EFFECT_MULTIPLIER;
  const numeric = Number(values.amount);
  outcomes[keys.type][pairKey] = type;
  outcomes[keys.amount][pairKey] = Number.isFinite(numeric)
    ? numeric
    : NEUTRAL_AMOUNT[type];
  if (type === EFFECT_STACKS && values.status)
  {
    outcomes[keys.status][pairKey] = values.status;
    return;
  }
  delete outcomes[keys.status][pairKey];
  blankBaseStatus(outcomes, baseTriangle, keys.status, pairKey);
}

function pruneEmptyOutcomeMaps(triangle)
{
  if (!triangle.outcomes)
  {
    return;
  }
  for (const key of OUTCOME_KEYS)
  {
    if (triangle.outcomes[key] && !Object.keys(triangle.outcomes[key]).length)
    {
      delete triangle.outcomes[key];
    }
  }
  if (!Object.keys(triangle.outcomes).length)
  {
    delete triangle.outcomes;
  }
}

// Checking a cell makes both stances non-neutral, as the matchup would never apply otherwise.
function editedEntry(entry, winner, loser, beats)
{
  const edited = { ...entry };
  if (entry.id === winner)
  {
    const others = Array.isArray(entry.beats)
      ? entry.beats.filter(id => id !== loser)
      : [];
    edited.beats = beats
      ? [...others, loser]
      : others;
  }
  if (beats && (entry.id === winner || entry.id === loser) && entry.neutral)
  {
    edited.neutral = false;
  }
  return edited;
}

function updateBeatsOnStances(next, baseTriangle, matchup)
{
  const { winner, loser, beats } = matchup;
  const stances = structuredClone(effectiveStanceList(next, baseTriangle))
    .map(entry => editedEntry(entry, winner, loser, beats));
  next.stances = stances;
  Object.assign(next, StanceListEngineKeys(stances));
  // An empty beats list for a stance the base had beats for clears them in a deep merge.
  for (const id of next.include)
  {
    if (!next.beats[id] && baseTriangle?.beats?.[id]?.length)
    {
      next.beats[id] = [];
    }
  }
}

function writeCellSides(outcomes, baseTriangle, pairKey, cell)
{
  writeSide(outcomes, baseTriangle, BONUS_SIDE, pairKey, {
    type: cell.bonusType,
    amount: cell.bonusAmount,
    status: cell.bonusStatus,
  });
  if (!cell.hasPenalty)
  {
    clearSide(outcomes, baseTriangle, PENALTY_SIDE, pairKey);
    return;
  }
  writeSide(outcomes, baseTriangle, PENALTY_SIDE, pairKey, {
    type: cell.penaltyType,
    amount: cell.penaltyAmount,
    status: cell.penaltyStatus,
  });
}

/**
 * Applies one cell edit to a cloned triangle object, updating stances/beats and outcomes maps.
 * Unchecking a base-bundle pair neutralizes it so deep-merged overrides never revive base rows.
 */
export function ApplyMatchupCell(triangle, winner, loser, cell, baseTriangle = null)
{
  if (!winner || !loser || winner === loser)
  {
    return structuredClone(triangle || {});
  }
  const next = structuredClone(triangle || {});
  const pairKey = MatchupPairKey(winner, loser);
  updateBeatsOnStances(next, baseTriangle, {
    winner,
    loser,
    beats: Boolean(cell.beats),
  });
  const outcomes = ensureOutcomes(next);
  if (cell.beats)
  {
    writeCellSides(outcomes, baseTriangle, pairKey, cell);
  }
  else
  {
    for (const side of SIDES)
    {
      clearSide(outcomes, baseTriangle, side, pairKey);
    }
  }
  pruneEmptyOutcomeMaps(next);
  return next;
}
