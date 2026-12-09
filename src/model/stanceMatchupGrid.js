// Stance matchup grid model: reads and writes the existing triangle.stances, triangle.beats,
// and triangle.outcomes ("winner>loser" flat maps). Shared by Studio and the in-game screen.
import { StanceListEngineKeys } from './stanceList.js';

const KIND_TAG = 'tag';
const PAIR_SEPARATOR = '>';
const TYPE_MULTIPLIER = 'multiplier';
const TYPE_FLAT = 'flat';
const TYPE_STACKS = 'stacks';
const DEFAULT_WINNER_MULTIPLIER = 1.25;
const NEUTRAL_MULTIPLIER = 1;
const NEUTRAL_FLAT = 0;
const OUTCOME_KEYS = Object.freeze([
    'bonusType',
    'bonusAmount',
    'bonusStatus',
    'penaltyType',
    'penaltyAmount',
    'penaltyStatus',
]);
const SIDE_KEYS = Object.freeze({
    bonus: {
        type: 'bonusType',
        amount: 'bonusAmount',
        status: 'bonusStatus',
    },
    penalty: {
        type: 'penaltyType',
        amount: 'penaltyAmount',
        status: 'penaltyStatus',
    },
});

/** Canonical flat-map key for a directed stance matchup ("winner>loser"). */
export function MatchupPairKey(winner, loser)
{
    return `${winner}${PAIR_SEPARATOR}${loser}`;
}

function isEnabledStance(entry)
{
    return entry && entry.kind !== KIND_TAG && entry.enabled !== false;
}

function effectiveStanceList(triangle, baseTriangle)
{
    if (Array.isArray(triangle?.stances) && triangle.stances.length)
    {
        return triangle.stances;
    }
    if (Array.isArray(baseTriangle?.stances) && baseTriangle.stances.length)
    {
        return baseTriangle.stances;
    }
    const ids = triangle?.include || baseTriangle?.include || [];
    return ids.map((id) => ({
        id,
        kind: 'stance',
        enabled: true,
        name: triangle?.labels?.[id] || baseTriangle?.labels?.[id] || id,
        icon: triangle?.icons?.[id] || baseTriangle?.icons?.[id],
        neutral: (triangle?.neutral || baseTriangle?.neutral || []).includes(id),
        beats: triangle?.beats?.[id] || baseTriangle?.beats?.[id] || [],
    }));
}

/** Enabled stances shown as grid rows and columns, in list order. */
export function GridStances(triangle, baseTriangle = null)
{
    return effectiveStanceList(triangle, baseTriangle)
        .filter(isEnabledStance)
        .map((entry) => ({
            id: entry.id,
            name: entry.name || entry.id,
            icon: entry.icon || '',
            neutral: Boolean(entry.neutral),
        }));
}

function readMapValue(
    triangle,
    baseTriangle,
    mapKey,
    pairKey,
)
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
    const keys = SIDE_KEYS[side];
    const outcomes = baseTriangle?.outcomes;
    if (!outcomes)
    {
        return false;
    }
    return outcomes[keys.type]?.[pairKey] !== undefined
        || outcomes[keys.amount]?.[pairKey] !== undefined
        || outcomes[keys.status]?.[pairKey] !== undefined;
}

function winnerBeatsLoser(
    triangle,
    baseTriangle,
    winner,
    loser,
)
{
    const list = effectiveStanceList(triangle, baseTriangle);
    const neutral = list.filter((entry) => entry.neutral).map((entry) => entry.id);
    if (neutral.includes(winner) || neutral.includes(loser))
    {
        return false;
    }
    const entry = list.find((item) => item.id === winner);
    const beats = Array.isArray(entry?.beats)
        ? entry.beats
        : triangle?.beats?.[winner] ?? baseTriangle?.beats?.[winner] ?? [];
    return beats.includes(loser);
}

/** Default bonus/penalty values for a newly checked matchup cell. */
export function DefaultMatchupCell(triangle, baseTriangle = null)
{
    const fallbackMultiplier = triangle?.winnerMultiplier
        ?? baseTriangle?.winnerMultiplier
        ?? DEFAULT_WINNER_MULTIPLIER;
    return {
        beats: false,
        bonusType: TYPE_MULTIPLIER,
        bonusAmount: fallbackMultiplier,
        bonusStatus: '',
        hasPenalty: false,
        penaltyType: TYPE_FLAT,
        penaltyAmount: NEUTRAL_FLAT,
        penaltyStatus: '',
    };
}

function sideValues(
    triangle,
    baseTriangle,
    side,
    pairKey,
    fallbackType,
    fallbackAmount,
)
{
    const keys = SIDE_KEYS[side];
    const type = readMapValue(triangle, baseTriangle, keys.type, pairKey);
    const amount = readMapValue(triangle, baseTriangle, keys.amount, pairKey);
    const status = readMapValue(triangle, baseTriangle, keys.status, pairKey);
    const present = type !== undefined || amount !== undefined || status !== undefined;
    return {
        present,
        type: type || fallbackType,
        amount: amount ?? fallbackAmount,
        status: status || '',
    };
}

/** Reads one cell (row winner vs column loser) from triangle rules with optional base fallback. */
export function ReadMatchupCell(
    triangle,
    winner,
    loser,
    baseTriangle = null,
)
{
    const defaults = DefaultMatchupCell(triangle, baseTriangle);
    const key = MatchupPairKey(winner, loser);
    const beats = winnerBeatsLoser(triangle, baseTriangle, winner, loser);
    const bonus = sideValues(
        triangle,
        baseTriangle,
        'bonus',
        key,
        defaults.bonusType,
        defaults.bonusAmount,
    );
    const penalty = sideValues(
        triangle,
        baseTriangle,
        'penalty',
        key,
        defaults.penaltyType,
        defaults.penaltyAmount,
    );
    const baseHadPenalty = baseHasSide(baseTriangle, 'penalty', key);
    const penaltyNeutral = penalty.type === TYPE_FLAT
        && Number(penalty.amount) === NEUTRAL_FLAT
        && !penalty.status;
    return {
        beats,
        bonusType: bonus.type,
        bonusAmount: bonus.amount,
        bonusStatus: bonus.status,
        hasPenalty: penalty.present && !(baseHadPenalty && penaltyNeutral),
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

function clearSide(outcomes, baseTriangle, side, pairKey)
{
    const keys = SIDE_KEYS[side];
    delete outcomes[keys.type][pairKey];
    delete outcomes[keys.amount][pairKey];
    delete outcomes[keys.status][pairKey];
    if (!baseHasSide(baseTriangle, side, pairKey))
    {
        return;
    }
    outcomes[keys.type][pairKey] = side === 'bonus'
        ? TYPE_MULTIPLIER
        : TYPE_FLAT;
    outcomes[keys.amount][pairKey] = side === 'bonus'
        ? NEUTRAL_MULTIPLIER
        : NEUTRAL_FLAT;
}

function writeSide(
    outcomes,
    baseTriangle,
    side,
    pairKey,
    type,
    amount,
    status,
)
{
    const keys = SIDE_KEYS[side];
    const resolvedType = type || TYPE_MULTIPLIER;
    const numeric = Number(amount);
    const neutral = resolvedType === TYPE_MULTIPLIER
        ? NEUTRAL_MULTIPLIER
        : NEUTRAL_FLAT;
    outcomes[keys.type][pairKey] = resolvedType;
    outcomes[keys.amount][pairKey] = Number.isFinite(numeric)
        ? numeric
        : neutral;
    if (resolvedType === TYPE_STACKS && status)
    {
        outcomes[keys.status][pairKey] = status;
        return;
    }
    delete outcomes[keys.status][pairKey];
    if (baseTriangle?.outcomes?.[keys.status]?.[pairKey] !== undefined)
    {
        outcomes[keys.status][pairKey] = '';
    }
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

function updateBeatsOnStances(
    next,
    baseTriangle,
    winner,
    loser,
    beats,
)
{
    const stances = structuredClone(effectiveStanceList(next, baseTriangle));
    for (const entry of stances)
    {
        if (entry.id === winner)
        {
            const current = Array.isArray(entry.beats)
                ? entry.beats.filter((id) => id !== loser)
                : [];
            entry.beats = beats
                ? [...current, loser]
                : current;
            if (beats && entry.neutral)
            {
                entry.neutral = false;
            }
        }
        if (beats && entry.id === loser && entry.neutral)
        {
            entry.neutral = false;
        }
    }
    next.stances = stances;
    const derived = StanceListEngineKeys(stances);
    Object.assign(next, derived);
    // Preserve empty beats arrays for stances that had base beats so deep-merge clears them.
    for (const entry of stances.filter(isEnabledStance))
    {
        if (!next.beats[entry.id] && baseTriangle?.beats?.[entry.id]?.length)
        {
            next.beats[entry.id] = [];
        }
    }
}

/**
 * Applies one cell edit to a cloned triangle object, updating stances/beats and outcomes maps.
 * Unchecking a base-bundle pair neutralizes it so deep-merged overrides never revive base rows.
 */
export function ApplyMatchupCell(
    triangle,
    winner,
    loser,
    cell,
    baseTriangle = null,
)
{
    if (!winner || !loser || winner === loser)
    {
        return structuredClone(triangle || {});
    }
    const next = structuredClone(triangle || {});
    const pairKey = MatchupPairKey(winner, loser);
    updateBeatsOnStances(next, baseTriangle, winner, loser, Boolean(cell.beats));
    const outcomes = ensureOutcomes(next);
    if (!cell.beats)
    {
        clearSide(outcomes, baseTriangle, 'bonus', pairKey);
        clearSide(outcomes, baseTriangle, 'penalty', pairKey);
        pruneEmptyOutcomeMaps(next);
        return next;
    }
    writeSide(
        outcomes,
        baseTriangle,
        'bonus',
        pairKey,
        cell.bonusType,
        cell.bonusAmount,
        cell.bonusStatus,
    );
    if (cell.hasPenalty)
    {
        writeSide(
            outcomes,
            baseTriangle,
            'penalty',
            pairKey,
            cell.penaltyType,
            cell.penaltyAmount,
            cell.penaltyStatus,
        );
    }
    else
    {
        clearSide(outcomes, baseTriangle, 'penalty', pairKey);
    }
    pruneEmptyOutcomeMaps(next);
    return next;
}
