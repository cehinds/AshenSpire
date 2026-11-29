// Pure versioned engagement and action quotes. Stances and formation positions
// never own these distances; callers supply the committed contact sources.
import { RANGES } from './combatRanges.js';

const STATE_VERSION = 1;
const MELEE_RANGE = 'melee';
const MELEE_BAND = RANGES.indexOf(MELEE_RANGE);
const REACH_BAND = RANGES.indexOf('reach');
const LAST_BAND = RANGES.length - 1;
const PLAYER_PREFIX = 'player:';
const ENEMY_PREFIX = 'enemy:';
const LONE_PLAYER_KEY = 'player:player';
const LONE_PLAYER_ID = 'player';
const ENEMY_KIND = 'enemy';
const ACTOR_KEY_PATTERN = /^(player|enemy):.+/;
const ROUTE_ADVANCE = 'advance';
const ROUTE_THROW = 'throw';
const ROUTES = [
    ROUTE_ADVANCE,
    ROUTE_THROW,
];
const ONE_BAND_MOVES = [
    1,
    -1,
];
const POLICY_COUNT_FIELDS = [
    'advanceSpPerBand',
    'reachPrecisionBonus',
    'throwPrecisionPenalty',
];
const STATE_FIELDS = [
    'version',
    'policy',
    'engagements',
];
const PLAN_FIELDS = [
    'version',
    'sourceKey',
    'route',
    'available',
    'advanceSp',
    'targets',
    'rootId',
    'paid',
];
const TARGET_FIELDS = [
    'contactId',
    'targetKey',
    'actualBand',
    'band',
    'coverage',
    'weapon',
    'throwCapable',
    'bypass',
    'sourceWeaponId',
    'retreatBands',
    'playerStacks',
    'missingBands',
    'effectiveBand',
    'precisionDelta',
];
const TARGET_BAND_FIELDS = [
    'actualBand',
    'band',
    'coverage',
    'effectiveBand',
];
const TARGET_FLAG_FIELDS = [
    'weapon',
    'throwCapable',
    'bypass',
];
const PAID_FIELDS = [
    'energy',
    'stamina',
    'mana',
];
const PROBLEMS = Object.freeze({
    policy: 'Invalid range policy',
    state: 'Invalid engagement state',
    actors: 'Invalid range actor identities',
    pair: 'Invalid engagement pair',
    missingPair: 'Missing engagement pair',
    startingBand: 'Invalid starting engagement band',
    oneBand: 'Engagement movement requires one band',
    route: 'Unknown range route',
    planInput: 'Invalid engagement plan input',
    contact: 'Invalid range contact',
    unsafePayment: 'Range payment exceeds the safe integer limit',
    plan: 'Invalid range action plan',
    receipt: 'Invalid range contact receipt',
    duplicateContacts: 'Duplicate range contacts',
    payment: 'Invalid range payment receipt',
    frozenQuote: 'Range receipt does not match its frozen quote',
});

function isRecord(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isText(value)
{
    return typeof value === 'string' && value.length > 0;
}

function isBand(value)
{
    return Number.isInteger(value) && value >= 0 && value <= LAST_BAND;
}

function isCount(value)
{
    return Number.isSafeInteger(value) && value >= 0;
}

function hasOnlyFields(value, keys)
{
    return isRecord(value) && Object.keys(value).every(key => keys.includes(key));
}

function isActorKey(key)
{
    return isText(key) && ACTOR_KEY_PATTERN.test(key);
}

function parsedPair(key)
{
    try
    {
        return JSON.parse(key);
    }
    catch
    {
        return undefined;
    }
}

function engagementPairValid(
    key,
    value,
    state,
    known,
)
{
    const pair = parsedPair(key);
    return Array.isArray(pair)
        && pair.length === 2
        && OpposingRangeKeys(...pair)
        && RangePairKey(...pair) === key
        && isBand(value)
        && value <= BandCap(state.policy)
        && !(known && pair.some(id => !known.has(id)));
}

function actorKeysValid(actorKeys, known)
{
    return known.size === actorKeys.length && actorKeys.every(isActorKey);
}

function missingPairProblems(state, known)
{
    const problems = [];
    for (const first of known)
    {
        for (const second of known)
        {
            const pairKey = RangePairKey(first, second);
            if (OpposingRangeKeys(first, second) && !Object.hasOwn(state.engagements, pairKey))
            {
                problems.push(PROBLEMS.missingPair);
            }
        }
    }
    return problems;
}

function startingEngagements(policy, actors)
{
    const engagements = {};
    for (const first of actors)
    {
        for (const second of actors)
        {
            if (!OpposingRangeKeys(first.key, second.key))
            {
                continue;
            }
            const firstBand = RangeBand(first.startingRange ?? MELEE_RANGE);
            const secondBand = RangeBand(second.startingRange ?? MELEE_RANGE);
            if (!isBand(firstBand) || !isBand(secondBand))
            {
                throw Error(PROBLEMS.startingBand);
            }
            const pairKey = RangePairKey(first.key, second.key);
            engagements[pairKey] = Math.min(BandCap(policy), Math.max(firstBand, secondBand));
        }
    }
    return engagements;
}

function seatOf(fight, entity)
{
    const seatEntries = [...(fight.players?.entries?.() || [])];
    return seatEntries.find(([, row]) => row.entity === entity)?.[0];
}

function contextTarget(
    context,
    sourceKey,
    targetKey,
)
{
    const pairKey = RangePairKey(sourceKey, targetKey);
    return context?.targets?.find(row =>
        RangePairKey(context.sourceKey, row.targetKey) === pairKey
    );
}

// Retreat: a hit with no Reach (melee coverage) needs one Advance per Retreat stack. The enemy's
// first stack is the back-row band already in `distance`; a frozen receipt carries the sum.
function retreatBandsFor(
    contact,
    policy,
    { coverage, distance },
)
{
    if (!policy.enabled || contact.bypass || coverage !== MELEE_BAND)
    {
        return 0;
    }
    const enemyExtra = Math.max(0, (contact.enemyStacks || 0) - distance);
    const priced = contact.retreatBands ?? enemyExtra + (contact.playerStacks || 0);
    return Math.max(0, Math.floor(priced));
}

// The player's own stacks this contact priced, frozen beside the sum: a charged enemy move spends
// only these on resolution, never stacks gained after the charge.
function frozenPlayerStacks(contact, retreatBands)
{
    return retreatBands && contact.playerStacks !== undefined
        ? Math.max(0, Math.floor(contact.playerStacks))
        : null;
}

function precisionDeltaFor(contact, {
    policy,
    actualBand,
    extended,
})
{
    if (!policy.enabled)
    {
        return 0;
    }
    const weaponBand = RangeBand(contact.weaponCoverage ?? contact.coverage);
    const reachBonus = contact.weapon && weaponBand === REACH_BAND && actualBand === MELEE_BAND
        ? policy.reachPrecisionBonus
        : 0;
    const throwPenalty = extended
        ? policy.throwPrecisionPenalty
        : 0;
    return reachBonus - throwPenalty;
}

function contactDistances(
    state,
    sourceKey,
    contact,
    context,
)
{
    const { targetKey } = contact;
    const coverage = RangeBand(contact.coverage ?? MELEE_RANGE);
    if (!OpposingRangeKeys(sourceKey, targetKey) || !isBand(coverage))
    {
        throw Error(PROBLEMS.contact);
    }
    const inherited = contextTarget(
        context,
        sourceKey,
        targetKey,
    );
    const actualBand = inherited?.actualBand ?? EngagementBand(
        state,
        sourceKey,
        targetKey,
    );
    const distance = inherited
        ? inherited.effectiveBand
        : actualBand;
    return {
        coverage,
        actualBand,
        distance,
    };
}

function contactRow(
    contact,
    index,
    priced,
)
{
    const { retreatBands, distanceMissing } = priced;
    const playerStacks = frozenPlayerStacks(contact, retreatBands);
    return {
        contactId: contact.contactId ?? String(index),
        targetKey: contact.targetKey,
        actualBand: priced.actualBand,
        band: priced.distance,
        coverage: priced.coverage,
        weapon: !!contact.weapon,
        throwCapable: !!contact.throwCapable,
        bypass: !!contact.bypass,
        sourceWeaponId: contact.sourceWeaponId ?? null,
        ...(retreatBands
            ? { retreatBands }
            : {}),
        ...(playerStacks !== null
            ? { playerStacks }
            : {}),
        missingBands: priced.route === ROUTE_THROW
            ? distanceMissing
            : distanceMissing + retreatBands,
        // Settled once every contact is priced (settleApproach).
        effectiveBand: priced.distance,
        precisionDelta: precisionDeltaFor(contact, priced),
    };
}

// A throw replaces the distance Advance (one band beyond the weapon's range); it never replaces
// a Retreat Advance, which is paid on either route.
function pricedContact(
    state,
    sourceKey,
    contact,
    { route, context },
)
{
    const policy = state.policy;
    const distances = contactDistances(
        state,
        sourceKey,
        contact,
        context,
    );
    const distanceMissing = policy.enabled && !contact.bypass
        ? Math.max(0, distances.distance - distances.coverage)
        : 0;
    return {
        ...distances,
        policy,
        route,
        distanceMissing,
        retreatBands: retreatBandsFor(
            contact,
            policy,
            distances,
        ),
        extended: route === ROUTE_THROW && distanceMissing > 0,
    };
}

function contactQuote(
    state,
    sourceKey,
    contact,
    index,
    options,
)
{
    const priced = pricedContact(
        state,
        sourceKey,
        contact,
        options,
    );
    const throwTooFar = !contact.throwCapable || priced.distanceMissing > 1;
    return {
        row: contactRow(
            contact,
            index,
            priced,
        ),
        blocked: priced.extended && throwTooFar,
        retreatBands: priced.retreatBands,
    };
}

// Approach changes one temporary pair distance, shared by every source in this root.
// A bow and dagger cannot put the same opponent in two places.
function settleApproach(targets, { policy, route })
{
    const approachByPair = new Map();
    if (policy.enabled && route === ROUTE_ADVANCE)
    {
        for (const row of targets)
        {
            const approach = approachByPair.get(row.targetKey) || 0;
            approachByPair.set(row.targetKey, Math.max(approach, row.missingBands));
        }
    }
    for (const row of targets)
    {
        row.effectiveBand = policy.enabled
            ? Math.max(0, row.band - (approachByPair.get(row.targetKey) || 0))
            : row.band;
    }
}

function advanceCost(quotes, { policy, route })
{
    if (!policy.enabled)
    {
        return 0;
    }
    const bandsPaid = route === ROUTE_ADVANCE
        ? Math.max(0, ...quotes.map(quote => quote.row.missingBands))
        : Math.max(0, ...quotes.map(quote => quote.retreatBands));
    return bandsPaid * policy.advanceSpPerBand;
}

function pricedPlan(
    state,
    sourceKey,
    contacts,
    options,
)
{
    assertPlanInput(
        state,
        options.route,
        contacts,
    );
    const terms = {
        policy: state.policy,
        route: options.route,
    };
    const quotes = contacts.map((contact, index) =>
        contactQuote(
            state,
            sourceKey,
            contact,
            index,
            options,
        )
    );
    const targets = quotes.map(quote => quote.row);
    settleApproach(targets, terms);
    const advanceSp = advanceCost(quotes, terms);
    if (!isCount(advanceSp))
    {
        throw Error(PROBLEMS.unsafePayment);
    }
    return {
        quotes,
        targets,
        advanceSp,
    };
}

function assertPlanInput(
    state,
    route,
    contacts,
)
{
    if (!ROUTES.includes(route))
    {
        throw Error(PROBLEMS.route);
    }
    if (RangeStateProblems(state).length || !Array.isArray(contacts))
    {
        throw Error(PROBLEMS.planInput);
    }
}

function planShapeValid(plan, actorKeys)
{
    return hasOnlyFields(plan, PLAN_FIELDS)
        && plan.version === STATE_VERSION
        && ROUTES.includes(plan.route)
        && typeof plan.available === 'boolean'
        && isCount(plan.advanceSp)
        && Array.isArray(plan.targets)
        && isActorKey(plan.sourceKey)
        && !(actorKeys && !actorKeys.includes(plan.sourceKey))
        && !(plan.rootId !== undefined && !isText(plan.rootId));
}

function optionalCount(value)
{
    return value === undefined || isCount(value);
}

function targetReceiptValid(
    row,
    plan,
    actorKeys,
)
{
    return hasOnlyFields(row, TARGET_FIELDS)
        && isText(row.contactId)
        && OpposingRangeKeys(plan.sourceKey, row.targetKey)
        && !(actorKeys && !actorKeys.includes(row.targetKey))
        && TARGET_BAND_FIELDS.every(field => isBand(row[field]))
        && isCount(row.missingBands)
        && optionalCount(row.retreatBands)
        && optionalCount(row.playerStacks)
        && Number.isSafeInteger(row.precisionDelta)
        && TARGET_FLAG_FIELDS.every(field => typeof row[field] === 'boolean')
        && (row.sourceWeaponId === null || isText(row.sourceWeaponId));
}

function paymentValid(plan)
{
    if (plan.paid === undefined)
    {
        return true;
    }
    return hasOnlyFields(plan.paid, PAID_FIELDS)
        && PAID_FIELDS.every(field => isCount(plan.paid[field]))
        && plan.paid.stamina >= plan.advanceSp;
}

function quoteMatches(expected, plan)
{
    return expected.advanceSp === plan.advanceSp
        && expected.available === plan.available
        && expected.targets.every((row, index) =>
            JSON.stringify(row) === JSON.stringify(plan.targets[index])
        );
}

// Persistent movement may already differ; validate against the frozen quote.
function frozenQuoteProblems(plan, state)
{
    const frozen = {
        ...state,
        engagements: {
            ...state.engagements,
        },
    };
    for (const row of plan.targets)
    {
        frozen.engagements[RangePairKey(plan.sourceKey, row.targetKey)] = row.actualBand;
    }
    const context = {
        sourceKey: plan.sourceKey,
        targets: plan.targets.map(row => ({
            targetKey: row.targetKey,
            effectiveBand: row.band,
        })),
    };
    try
    {
        const expected = RangeActionPlan(
            frozen,
            plan.sourceKey,
            plan.targets,
            {
                route: plan.route,
                context,
            },
        );
        return quoteMatches(expected, plan)
            ? []
            : [PROBLEMS.frozenQuote];
    }
    catch
    {
        return [PROBLEMS.plan];
    }
}

export const RANGE_POLICY_DEFAULTS = Object.freeze({
    version: STATE_VERSION,
    enabled: true,
    advanceSpPerBand: 1,
    reachPrecisionBonus: 1,
    throwPrecisionPenalty: 1,
    maxRange: 'ranged',
});
export const RANGE_SETTING_KEYS = Object.freeze({
    enabled: 'rangeMechanics',
    advanceSpPerBand: 'rangeAdvanceSpPerBand',
    reachPrecisionBonus: 'rangeReachPrecisionBonus',
    throwPrecisionPenalty: 'rangeThrowPrecisionPenalty',
});

/** The farthest band a fight may reach (Core caps it at Reach). A policy with no maxRange
 * (a run or save from before the cap) keeps all three bands. */
export function BandCap(policy)
{
    return policy?.maxRange === undefined
        ? LAST_BAND
        : Math.max(0, RANGES.indexOf(policy.maxRange));
}
export const bandCap = BandCap;

export function RangePolicyProblems(policy)
{
    const valid = hasOnlyFields(policy, Object.keys(RANGE_POLICY_DEFAULTS))
        && policy.version === STATE_VERSION
        && typeof policy.enabled === 'boolean'
        && (policy.maxRange === undefined || RANGES.includes(policy.maxRange))
        && POLICY_COUNT_FIELDS.every(field => isCount(policy[field]));
    return valid
        ? []
        : [PROBLEMS.policy];
}
export const rangePolicyProblems = RangePolicyProblems;

export function SnapshotRangePolicy(authored = RANGE_POLICY_DEFAULTS, settings = {})
{
    const policy = {
        ...RANGE_POLICY_DEFAULTS,
        ...authored,
    };
    for (const [field, key] of Object.entries(RANGE_SETTING_KEYS))
    {
        if (Object.hasOwn(settings, key))
        {
            policy[field] = settings[key];
        }
    }
    const problems = RangePolicyProblems(policy);
    if (problems.length)
    {
        throw Error(problems.join('; '));
    }
    return policy;
}
export const snapshotRangePolicy = SnapshotRangePolicy;

export function RangeBand(range)
{
    return typeof range === 'number' && isBand(range)
        ? range
        : RANGES.indexOf(range);
}
export const rangeBand = RangeBand;

export function ActorRangeKey(fight, entity)
{
    if (!entity)
    {
        return null;
    }
    if (entity.kind === ENEMY_KIND || entity.enemyId)
    {
        return ENEMY_PREFIX + entity.id;
    }
    const seat = fight.playerIdForEntity?.(entity) || seatOf(fight, entity);
    if (seat)
    {
        return PLAYER_PREFIX + seat;
    }
    const lonePlayer = entity === fight.player || entity.id === LONE_PLAYER_ID;
    return entity.rangeActorKey || (lonePlayer
        ? LONE_PLAYER_KEY
        : null);
}
export const actorRangeKey = ActorRangeKey;

export function RangePairKey(firstKey, secondKey)
{
    return JSON.stringify([firstKey, secondKey].sort());
}
export const rangePairKey = RangePairKey;

export function OpposingRangeKeys(firstKey, secondKey)
{
    if (!isText(firstKey) || !isText(secondKey))
    {
        return false;
    }
    const playerFirst = firstKey.startsWith(PLAYER_PREFIX) && secondKey.startsWith(ENEMY_PREFIX);
    const enemyFirst = firstKey.startsWith(ENEMY_PREFIX) && secondKey.startsWith(PLAYER_PREFIX);
    return playerFirst || enemyFirst;
}
export const opposingRangeKeys = OpposingRangeKeys;

export function CreateRangeState(policy, actors)
{
    if (RangePolicyProblems(policy).length)
    {
        throw Error(PROBLEMS.policy);
    }
    const engagements = startingEngagements(policy, actors);
    const state = {
        version: STATE_VERSION,
        policy: structuredClone(policy),
        engagements,
    };
    const problems = RangeStateProblems(state, actors.map(row => row.key));
    if (problems.length)
    {
        throw Error(problems.join('; '));
    }
    return state;
}
export const createRangeState = CreateRangeState;

export function RangeStateProblems(state, actorKeys = null)
{
    const shapeValid = hasOnlyFields(state, STATE_FIELDS)
        && state.version === STATE_VERSION
        && isRecord(state.engagements);
    if (!shapeValid)
    {
        return [PROBLEMS.state];
    }
    const problems = [...RangePolicyProblems(state.policy)];
    const known = actorKeys && new Set(actorKeys);
    if (known && !actorKeysValid(actorKeys, known))
    {
        problems.push(PROBLEMS.actors);
    }
    for (const [key, value] of Object.entries(state.engagements))
    {
        if (
            !engagementPairValid(
                key,
                value,
                state,
                known,
            )
        )
        {
            problems.push(PROBLEMS.pair);
        }
    }
    if (known)
    {
        problems.push(...missingPairProblems(state, known));
    }
    return [...new Set(problems)];
}
export const rangeStateProblems = RangeStateProblems;

export function EngagementBand(
    state,
    sourceKey,
    targetKey,
)
{
    const value = state?.engagements?.[RangePairKey(sourceKey, targetKey)];
    if (!isBand(value))
    {
        throw Error(PROBLEMS.missingPair);
    }
    return value;
}
export const engagementBand = EngagementBand;

export function MovedEngagementState(
    state,
    sourceKey,
    targetKey,
    bands,
)
{
    if (!state?.policy.enabled)
    {
        return state;
    }
    if (!ONE_BAND_MOVES.includes(bands))
    {
        throw Error(PROBLEMS.oneBand);
    }
    const moved = EngagementBand(
        state,
        sourceKey,
        targetKey,
    ) + bands;
    const next = Math.max(0, Math.min(BandCap(state.policy), moved));
    return {
        ...state,
        engagements: {
            ...state.engagements,
            [RangePairKey(sourceKey, targetKey)]: next,
        },
    };
}
export const movedEngagementState = MovedEngagementState;

/** A paid implicit Advance is committed: each opposing pair stays at the
 * distance the action closed to, until something grows it again. */
export function AdvancedEngagementState(state, plan)
{
    const paidAdvance = plan && plan.route === ROUTE_ADVANCE && plan.advanceSp > 0;
    if (!state?.policy.enabled || !paidAdvance)
    {
        return state;
    }
    const engagements = { ...state.engagements };
    for (const row of plan.targets)
    {
        const key = RangePairKey(plan.sourceKey, row.targetKey);
        if (row.missingBands > 0 && isBand(engagements[key]))
        {
            engagements[key] = Math.min(engagements[key], Math.max(0, row.effectiveBand));
        }
    }
    return {
        ...state,
        engagements,
    };
}
export const advancedEngagementState = AdvancedEngagementState;

/** Each contact supplies targetKey, coverage, weapon, throwCapable and bypass.
 * Multiple contacts may share a target but keep their own committed source.
 * An incoming root context supplies temporary distance to nested reactions. */
export function RangeActionPlan(
    state,
    sourceKey,
    contacts,
    {
        route = ROUTE_ADVANCE,
        context = null,
    } = {},
)
{
    if (!state)
    {
        return null;
    }
    const options = {
        route,
        context,
    };
    const {
        quotes,
        targets,
        advanceSp,
    } = pricedPlan(
        state,
        sourceKey,
        contacts,
        options,
    );
    const throwAllowed = options.route !== ROUTE_THROW || state.policy.enabled;
    return {
        version: STATE_VERSION,
        sourceKey,
        route: options.route,
        available: throwAllowed && !quotes.some(quote => quote.blocked),
        advanceSp,
        targets,
    };
}
export const rangeActionPlan = RangeActionPlan;

export function RangePlanProblems(
    plan,
    state,
    actorKeys = null,
)
{
    if (!planShapeValid(plan, actorKeys))
    {
        return [PROBLEMS.plan];
    }
    if (
        !plan.targets.every(row =>
            targetReceiptValid(
                row,
                plan,
                actorKeys,
            )
        )
    )
    {
        return [PROBLEMS.receipt];
    }
    if (new Set(plan.targets.map(row => row.contactId)).size !== plan.targets.length)
    {
        return [PROBLEMS.duplicateContacts];
    }
    if (!paymentValid(plan))
    {
        return [PROBLEMS.payment];
    }
    return state
        ? frozenQuoteProblems(plan, state)
        : [];
}
export const rangePlanProblems = RangePlanProblems;
