// Pure, headless, JSON-driven card pool planner: converts pool priorities into deterministic
// GenerateCard targets and generated pools. Reads vocabularies and constants from
// games/ashenspire/content/cardGeneratorConfig.json (compiled to src/content/generated/cardGeneratorConfig.js).
import { cardGeneratorConfig as defaultConfig } from '../content/generated/cardGeneratorConfig.js';
import { scoring as shippedScoring } from '../content/generated/scoring.js';
import {
    CAMPS,
    CARD_TYPES,
    CardMechanicalSignature,
    GenerateCardWithTarget,
    KEYWORDS,
    MinPlainCp,
    NormalizedCardName,
    RANGES,
    RIDER_EFFECTS,
    RankBand,
    SCHOOLS,
    SeededRandom,
} from './cardGenerator.js';

export { CardMechanicalSignature, NormalizedCardName };
import { StaminaCostOf } from './chargedCost.js';
import {
    ActiveGameStances,
    ApplyTagTypeDefaultsToPool,
    DefaultTagTypeRules,
} from './cardPoolTagRules.js';

const {
    lists: LISTS,
    maps: MAPS,
    tokens: TOKENS,
    prefixes: PREFIXES,
    tags: TAGS,
    tuning: TUNING,
} = defaultConfig;

export const RARITIES = Object.freeze([...LISTS.poolRarities]);
export const EFFECT_COUNTS = Object.freeze([...LISTS.poolEffectCounts]);
export const COSTS = Object.freeze([...LISTS.poolCosts]);

const HIGHEST_COST_BUCKET = Number(COSTS.at(-1));
const ATTACK_TYPE_SET = new Set(LISTS.poolAttackTypes);
const EXCLUDED_EFFECT_OP_SET = new Set(LISTS.poolExcludedEffectOps);
const CASTER_COST_FIELD_SET = new Set(LISTS.poolCasterCostFields);
const MIN_EFFECT_COUNT = Number(EFFECT_COUNTS[0]);
const MAX_EFFECT_COUNT = Number(EFFECT_COUNTS.at(-1));
const DEFAULT_WEIGHTS_BY_ZERO_RANK = Object.freeze({ [TOKENS.zeroRankKey]: 1 });

function costBucketOf(card)
{
    const price = Number(StaminaCostOf(card)) || 0;
    return String(Math.min(HIGHEST_COST_BUCKET, Math.max(0, price)));
}

function sumValues(record)
{
    return Object.values(record || {}).reduce(
        (total, value) => total + Math.max(0, Number(value) || 0),
        0,
    );
}

function shuffleInPlace(items, rand)
{
    for (let index = items.length - 1; index > 0; index--)
    {
        const swapIndex = Math.floor(rand() * (index + 1));
        const current = items[index];
        items[index] = items[swapIndex];
        items[swapIndex] = current;
    }
    return items;
}

function dealKeys(weights, count, keys, rand)
{
    const counts = Apportion(weights || {}, count, keys);
    const expanded = keys.flatMap(key => Array(counts[key]).fill(key));
    return shuffleInPlace(expanded, rand);
}

function chooseShare(indices, odds, rand)
{
    const clampedOdds = Math.max(0, Math.min(TUNING.percentScale, Number(odds) || 0));
    const shareCount = Math.round((indices.length * clampedOdds) / TUNING.percentScale);
    return new Set(shuffleInPlace([...indices], rand).slice(0, shareCount));
}

function riderKindOf(effect, cardType)
{
    if (effect.op === TOKENS.blockOp)
    {
        return cardType === TOKENS.attack
            ? TOKENS.blockKind
            : null;
    }
    if (effect.op === TOKENS.damageOp)
    {
        return cardType === TOKENS.attack
            ? null
            : TOKENS.damageKind;
    }
    return MAPS.opToRiderKind[effect.op] || null;
}

function resolveSchoolAndCampPlan({
    options,
    totalCount,
    indices,
    schoolKeys,
    realSchoolKeys,
    campKeys,
    rand,
})
{
    const schoolSet = sumValues(options.perSchool) > 0;
    const campSet = sumValues(options.perCamp) > 0;
    let schools = schoolSet
        ? dealKeys(options.perSchool, totalCount, schoolKeys, rand)
        : null;
    let camps;
    if (campSet)
    {
        camps = dealKeys(options.perCamp, totalCount, campKeys, rand);
    }
    else if (schools)
    {
        const martialFallback = campKeys.includes(TOKENS.martial)
            ? TOKENS.martial
            : campKeys[0];
        const magicFallback = campKeys.includes(TOKENS.magic)
            ? TOKENS.magic
            : campKeys[0];
        camps = schools.map(school =>
            school === TOKENS.none
                ? martialFallback
                : magicFallback
        );
    }
    else
    {
        camps = dealKeys(
            {
                [TOKENS.martial]: 1,
                [TOKENS.magic]: 1,
            },
            totalCount,
            campKeys,
            rand,
        );
    }

    let martialToMagic = 0;
    if (schools && campSet)
    {
        const realCount = schools.filter(school => school !== TOKENS.none).length;
        const martialIndices = indices.filter(index => camps[index] === TOKENS.martial);
        const needed = realCount - (totalCount - martialIndices.length);
        martialToMagic = Math.max(0, Math.min(martialIndices.length, needed));
        if (campKeys.includes(TOKENS.magic))
        {
            for (const index of martialIndices.slice(0, martialToMagic))
            {
                camps[index] = TOKENS.magic;
            }
        }
        else
        {
            martialToMagic = 0;
        }
        const orderedIndices = LISTS.poolCampOrder.flatMap(camp =>
            indices.filter(index => camps[index] === camp)
        );
        const queuedSchools = [
            ...schools.filter(school => school !== TOKENS.none),
            ...schools.filter(school => school === TOKENS.none),
        ];
        schools = Array(totalCount);
        orderedIndices.forEach((slotIndex, queueIndex) =>
        {
            schools[slotIndex] = queuedSchools[queueIndex];
        });
    }
    else if (!schools)
    {
        const casterIndices = indices.filter(index => camps[index] !== TOKENS.martial);
        const equalSchoolWeights = Object.fromEntries(
            realSchoolKeys.map(school => [school, 1]),
        );
        const dealtSchools = realSchoolKeys.length
            ? dealKeys(equalSchoolWeights, casterIndices.length, realSchoolKeys, rand)
            : casterIndices.map(() => TOKENS.none);
        schools = indices.map(() => TOKENS.none);
        casterIndices.forEach((slotIndex, dealtIndex) =>
        {
            schools[slotIndex] = dealtSchools[dealtIndex];
        });
    }

    return {
        schools,
        camps,
        martialToMagic,
    };
}

/** Largest-remainder rounding: { key: weight } -> { key: whole count } summing to totalCount. */
export function Apportion(weights, totalCount, keys = Object.keys(weights))
{
    const rawWeights = keys.map(key => Math.max(0, Number(weights[key]) || 0));
    const weightTotal = rawWeights.reduce((total, value) => total + value, 0);
    const shares = weightTotal > 0
        ? rawWeights.map(value => (value * totalCount) / weightTotal)
        : keys.map(() => totalCount / keys.length);
    const rounded = shares.map(Math.floor);
    let remainder = totalCount - rounded.reduce((total, value) => total + value, 0);
    const order = shares
        .map((value, index) => [value - Math.floor(value), index])
        .sort((first, second) => second[0] - first[0] || first[1] - second[1]);
    for (
        let cursor = 0;
        remainder > 0 && keys.length;
        cursor = (cursor + 1) % order.length, remainder--
    )
    {
        rounded[order[cursor][1]]++;
    }
    return Object.fromEntries(keys.map((key, index) => [key, rounded[index]]));
}

/** Scales a group's weights into whole percentages summing to 100. */
export function NormalisePercent(weights, keys = Object.keys(weights))
{
    return Apportion(weights, TUNING.percentScale, keys);
}

function costExcess(input, scoring, allowedSchools)
{
    const maxCp = RankBand(input.rank, scoring).max;
    return Math.max(0, MinPlainCp(input, { scoring, allowedSchools }) - maxCp);
}

function canSwapCostFields(first, second, fields)
{
    const needsCaster = fields.some(field => CASTER_COST_FIELD_SET.has(field));
    if (needsCaster && (first.camp === TOKENS.martial || second.camp === TOKENS.martial))
    {
        return false;
    }
    return fields.some(field => first[field] !== second[field]);
}

function swapCostFields(first, second, fields)
{
    for (const field of fields)
    {
        const saved = first[field];
        first[field] = second[field];
        second[field] = saved;
    }
}

function trySwapCostFields(first, second, fields, scoring, allowedSchools, requireZero)
{
    if (!canSwapCostFields(first, second, fields))
    {
        return false;
    }
    const before = costExcess(first, scoring, allowedSchools)
        + costExcess(second, scoring, allowedSchools);
    swapCostFields(first, second, fields);
    const firstAfter = costExcess(first, scoring, allowedSchools);
    const secondAfter = costExcess(second, scoring, allowedSchools);
    const accepted = requireZero
        ? firstAfter === 0 && secondAfter === 0
        : firstAfter + secondAfter < before;
    if (accepted)
    {
        return true;
    }
    swapCostFields(first, second, fields);
    return false;
}

function matchSingleCardCosts(inputs, index, scoring, allowedSchools)
{
    const current = inputs[index];
    const singleFieldGroups = LISTS.poolCostFields.map(field => [field]);
    const exactGroups = LISTS.poolCostFields.length > 1
        ? [...singleFieldGroups, LISTS.poolCostFields]
        : singleFieldGroups;
    for (const fields of exactGroups)
    {
        for (let other = 0; other < inputs.length; other++)
        {
            if (
                other !== index
                && trySwapCostFields(current, inputs[other], fields, scoring, allowedSchools, true)
            )
            {
                return true;
            }
        }
    }
    for (const fields of singleFieldGroups)
    {
        for (let other = 0; other < inputs.length; other++)
        {
            if (
                other !== index
                && trySwapCostFields(current, inputs[other], fields, scoring, allowedSchools, false)
            )
            {
                return true;
            }
        }
    }
    return false;
}

// Re-pairs already-dealt cost slots across cards (caster-only costs among casters) so low-cost
// slots land on cards whose rank, rarity and tags can fit them without raising costs.
function matchCostSlots(inputs, scoring, allowedSchools)
{
    for (let pass = 0; pass < TUNING.poolCostMatchPasses; pass++)
    {
        let changed = false;
        for (let index = 0; index < inputs.length; index++)
        {
            if (costExcess(inputs[index], scoring, allowedSchools) === 0)
            {
                continue;
            }
            if (matchSingleCardCosts(inputs, index, scoring, allowedSchools))
            {
                changed = true;
            }
        }
        if (!changed)
        {
            break;
        }
    }
}

/** Plans deterministic GenerateCard targets from pool priorities and active tag lists. */
export function PlanCardPoolInputs(
    options = {},
    {
        scoring = shippedScoring,
        gameProfile = null,
        allowedSchools = null,
        allowedCamps = null,
        allowedTypes = null,
        allowedRanges = null,
        allowedKeywords = null,
        allowArea = true,
    } = {},
)
{
    const seed = options.seed ?? TUNING.defaultSeed;
    const rand = SeededRandom(`${TOKENS.poolSeedTag}${TOKENS.seedSeparator}${seed}`);
    const schoolKeys = Array.isArray(allowedSchools) && allowedSchools.length
        ? (allowedSchools.includes(TOKENS.none)
            ? allowedSchools
            : [...allowedSchools, TOKENS.none])
        : SCHOOLS;
    const realSchoolKeys = schoolKeys.filter(school => school !== TOKENS.none);
    const campKeys = Array.isArray(allowedCamps) && allowedCamps.length
        ? allowedCamps
        : CAMPS;
    const typeKeys = Array.isArray(allowedTypes) && allowedTypes.length
        ? allowedTypes
        : CARD_TYPES;
    const rangeKeys = Array.isArray(allowedRanges) && allowedRanges.length
        ? allowedRanges
        : RANGES;
    const keywordKeys = Array.isArray(allowedKeywords)
        ? allowedKeywords
        : KEYWORDS;

    const schoolSum = sumValues(options.perSchool);
    const totalCount = schoolSum > 0
        ? Math.round(schoolSum)
        : Math.max(0, Math.round(Number(options.total) || 0));
    const indices = [...Array(totalCount).keys()];

    const {
        schools,
        camps,
        martialToMagic,
    } = resolveSchoolAndCampPlan({
        options,
        totalCount,
        indices,
        schoolKeys,
        realSchoolKeys,
        campKeys,
        rand,
    });

    const maxRank = scoring.rank.maxRank;
    const rankKeys = Object.keys(options.rank || DEFAULT_WEIGHTS_BY_ZERO_RANK)
        .filter(key =>
            Number.isInteger(Number(key))
            && Number(key) >= 0
            && Number(key) <= maxRank
        );
    const activeRankKeys = rankKeys.length
        ? rankKeys
        : [TOKENS.zeroRankKey];
    const rarities = dealKeys(options.rarity, totalCount, RARITIES, rand);
    const ranks = dealKeys(options.rank, totalCount, activeRankKeys, rand).map(Number);
    const types = dealKeys(options.type, totalCount, typeKeys, rand);
    const extraTags = indices.map(() => []);
    const customStances = indices.map(() => TOKENS.empty);
    let tagMatches = {};
    let stanceCounts = {};
    let conflictSummary = [];
    if (
        options.useTagTypeDefaults !== false
        && Array.isArray(options.tagTypeDefaults)
        && options.tagTypeDefaults.length
    )
    {
        const activeStances = ActiveGameStances(gameProfile);
        const applied = ApplyTagTypeDefaultsToPool(
            {
                camps,
                schools,
                types,
                extraTags,
                customStances,
            },
            options.tagTypeDefaults,
            {
                rand,
                activeStances,
                dealFn: dealKeys,
            },
        );
        tagMatches = applied.tagMatches;
        stanceCounts = applied.stanceCounts;
        conflictSummary = applied.conflictSummary;
    }
    const staminaCosts = dealKeys(options.sp, totalCount, COSTS, rand).map(Number);
    const effectCounts = dealKeys(options.effects, totalCount, EFFECT_COUNTS, rand).map(Number);

    const casterIndices = indices.filter(index => camps[index] !== TOKENS.martial);
    const dealtMana = dealKeys(options.mp, casterIndices.length, COSTS, rand).map(Number);
    const manaCosts = indices.map(() => 0);
    casterIndices.forEach((slotIndex, manaIndex) =>
    {
        manaCosts[slotIndex] = dealtMana[manaIndex];
    });

    const attackIndices = indices.filter(index =>
        ATTACK_TYPE_SET.has(types[index])
        && !(camps[index] === TOKENS.magic && types[index] === TOKENS.counter)
    );
    const areaEligible = attackIndices.filter(index => types[index] !== TOKENS.sweep);
    const areaSet = allowArea
        ? chooseShare(areaEligible, options.areaOdds, rand)
        : new Set();
    const singleTargetAttacks = areaEligible.filter(index => !areaSet.has(index));
    const dealtRanges = rangeKeys.length
        ? dealKeys(options.range, singleTargetAttacks.length, rangeKeys, rand)
        : [];
    const ranges = indices.map(() => undefined);
    singleTargetAttacks.forEach((slotIndex, rangeIndex) =>
    {
        ranges[slotIndex] = dealtRanges[rangeIndex];
    });

    const keywordList = (options.allowedKeywords || [TOKENS.defaultKeyword])
        .filter(keyword => keywordKeys.includes(keyword));
    const keyedSet = keywordList.length
        ? chooseShare(indices, options.keywordOdds, rand)
        : new Set();
    const drawbackSet = chooseShare(indices, options.drawbackOdds, rand);
    const allowedEffects = (options.allowedEffects || RIDER_EFFECTS)
        .filter(effectId => RIDER_EFFECTS.includes(effectId));
    const allowedStatuses = (options.allowedStatuses || [])
        .filter(statusId => Boolean(scoring.statuses[statusId]));

    const inputs = indices.map(index => ({
        rarity: rarities[index],
        rank: ranks[index],
        cls: options.cls || TOKENS.colorless,
        camp: camps[index],
        type: types[index],
        school: schools[index],
        ...(ranges[index]
            ? { range: ranges[index] }
            : {}),
        sp: staminaCosts[index],
        mp: manaCosts[index],
        effects: effectCounts[index],
        allowedEffects,
        allowedStatuses,
        ...(extraTags[index].length
            ? { extraTags: extraTags[index] }
            : {}),
        ...(customStances[index]
            ? { customStance: customStances[index] }
            : {}),
        ...(keyedSet.has(index)
            ? { keyword: keywordList[Math.floor(rand() * keywordList.length)] }
            : {}),
        drawback: drawbackSet.has(index),
        area: areaSet.has(index),
        seed: `${seed}${TOKENS.idSeparator}${index + 1}`,
    }));

    matchCostSlots(inputs, scoring, allowedSchools);

    return {
        count: totalCount,
        inputs,
        martialToMagic,
        tagMatches,
        stanceCounts,
        conflictSummary,
    };
}

/** Counts of a planned pool by rarity, rank, school, camp, and type. */
export function PoolCounts(inputs)
{
    const tally = field =>
        inputs.reduce((counts, entry) =>
        {
            const value = entry[field];
            counts[value] = (counts[value] || 0) + 1;
            return counts;
        }, {});
    return Object.fromEntries(
        LISTS.poolCountFields.map(field => [field, tally(field)]),
    );
}

const ATTACK_ONLY_RIDER_SET = new Set(LISTS.attackOnlyRiders);
const SKILL_ONLY_RIDER_SET = new Set(LISTS.skillOnlyRiders);
const MAGIC_ATTACK_TYPE_SET = new Set(LISTS.magicAttackTypes);

function normalizeMaxSameName(value)
{
    if (value === undefined || value === null || value === TOKENS.empty)
    {
        return 0;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0
        ? Math.floor(parsed)
        : 0;
}

function duplicateReasonOf(
    card,
    nameCounts,
    seenSignatures,
    maxSameName,
    avoidCostDuplicates,
)
{
    const nameKey = NormalizedCardName(card?.name);
    if (maxSameName > 0 && nameKey && (nameCounts.get(nameKey) || 0) >= maxSameName)
    {
        return 'name';
    }
    if (avoidCostDuplicates && seenSignatures.has(CardMechanicalSignature(card)))
    {
        return 'cost';
    }
    return null;
}

function recordCardUniqueness(card, nameCounts, seenSignatures, avoidCostDuplicates)
{
    const nameKey = NormalizedCardName(card?.name);
    if (nameKey)
    {
        nameCounts.set(nameKey, (nameCounts.get(nameKey) || 0) + 1);
    }
    if (avoidCostDuplicates)
    {
        seenSignatures.add(CardMechanicalSignature(card));
    }
}

function eligibleDiversifyRiders(target, scoring)
{
    const isAttack = target.camp === TOKENS.magic
        ? MAGIC_ATTACK_TYPE_SET.has(target.type)
        : ATTACK_TYPE_SET.has(target.type);
    const excluded = isAttack
        ? SKILL_ONLY_RIDER_SET
        : ATTACK_ONLY_RIDER_SET;
    const statusRiders = (target.allowedStatuses || [])
        .filter(statusId => Boolean(scoring.statuses?.[statusId]))
        .map(statusId => `${PREFIXES.status}${statusId}`);
    const effectRiders = (target.allowedEffects || [])
        .filter(effectId => RIDER_EFFECTS.includes(effectId) && !excluded.has(effectId));
    return [
        ...statusRiders,
        ...effectRiders,
    ];
}

function buildDiversifiedVariants(
    target,
    slotIndex,
    reason,
    {
        allowedRanges,
        allowedKeywords,
        allowArea,
        scoring,
    },
)
{
    const variants = [];
    const rangeKeys = Array.isArray(allowedRanges) && allowedRanges.length
        ? allowedRanges
        : RANGES;
    const keywordKeys = Array.isArray(allowedKeywords)
        ? allowedKeywords
        : [];
    const isAttack = target.camp === TOKENS.magic
        ? MAGIC_ATTACK_TYPE_SET.has(target.type)
        : ATTACK_TYPE_SET.has(target.type);

    if (reason === 'name')
    {
        for (let roll = 1; roll <= 3; roll++)
        {
            variants.push({
                ...target,
                nameRoll: roll,
            });
        }
    }
    if (isAttack && !target.area)
    {
        for (const range of rangeKeys)
        {
            if (range !== target.range)
            {
                variants.push({
                    ...target,
                    range,
                });
            }
        }
        if (allowArea)
        {
            variants.push({
                ...target,
                area: true,
                range: undefined,
            });
        }
    }
    const riders = eligibleDiversifyRiders(target, scoring);
    const riderCount = riders.length;
    for (let offset = 0; offset < riderCount; offset++)
    {
        const rider = riders[(slotIndex + offset) % riderCount];
        variants.push({
            ...target,
            effects: Math.max(2, target.effects || 1),
            riders: [rider],
        });
    }
    if (!target.keyword && keywordKeys.length)
    {
        const keyword = keywordKeys[slotIndex % keywordKeys.length];
        variants.push({
            ...target,
            keyword,
        });
    }
    return variants.slice(0, TUNING.poolDiversifyAttempts);
}

/** Plans and generates a whole card pool with target CPs, miss counts, and summary tallies. */
export function PlanCardPool(
    options = {},
    {
        scoring = shippedScoring,
        spellExposureBuildup,
        gameProfile = null,
        allowedSchools = null,
        allowedCamps = null,
        allowedTypes = null,
        allowedRanges = null,
        allowedKeywords = null,
        allowArea = true,
        existingCards = null,
    } = {},
)
{
    const {
        count,
        inputs,
        martialToMagic,
        tagMatches,
        stanceCounts,
        conflictSummary,
    } = PlanCardPoolInputs(options, {
        scoring,
        gameProfile,
        allowedSchools,
        allowedCamps,
        allowedTypes,
        allowedRanges,
        allowedKeywords,
        allowArea,
    });
    const genOpts = {
        scoring,
        ...(spellExposureBuildup !== undefined
            ? { spellExposureBuildup }
            : {}),
        ...(allowedSchools
            ? { allowedSchools }
            : {}),
    };
    const maxSameName = normalizeMaxSameName(options.maxSameName);
    const avoidCostDuplicates = Boolean(options.avoidCostDuplicates);
    if (!maxSameName && !avoidCostDuplicates)
    {
        const built = inputs.map(target => GenerateCardWithTarget(target, genOpts));
        return {
            count,
            requestedCount: count,
            inputs,
            cards: built.map(entry => entry.card),
            targets: built.map(entry => entry.cp),
            misses: built.filter(entry => entry.miss).length,
            skippedDuplicates: 0,
            skippedByName: 0,
            skippedByCost: 0,
            martialToMagic,
            tagMatches,
            stanceCounts,
            conflictSummary,
            counts: PoolCounts(inputs),
        };
    }

    const nameCounts = new Map();
    const seenSignatures = new Set();
    for (const existing of existingCards || [])
    {
        recordCardUniqueness(existing, nameCounts, seenSignatures, avoidCostDuplicates);
    }

    const keptEntries = [];
    const keptInputs = [];
    let skippedByName = 0;
    let skippedByCost = 0;

    for (let slotIndex = 0; slotIndex < inputs.length; slotIndex++)
    {
        const target = inputs[slotIndex];
        let chosenTarget = target;
        let chosenEntry = GenerateCardWithTarget(target, genOpts);
        let reason = duplicateReasonOf(
            chosenEntry.card,
            nameCounts,
            seenSignatures,
            maxSameName,
            avoidCostDuplicates,
        );
        if (reason)
        {
            const variants = buildDiversifiedVariants(target, slotIndex, reason, {
                allowedRanges,
                allowedKeywords: options.allowedKeywords || allowedKeywords,
                allowArea,
                scoring,
            });
            let resolved = null;
            for (let attempt = 0; attempt < variants.length; attempt++)
            {
                const candidateTarget = {
                    ...variants[attempt],
                    seed: `${target.seed}${TOKENS.batchIndexSeparator}${TOKENS.diversifySeedPrefix}${attempt + 1}`,
                };
                const candidateEntry = GenerateCardWithTarget(candidateTarget, genOpts);
                const candidateReason = duplicateReasonOf(
                    candidateEntry.card,
                    nameCounts,
                    seenSignatures,
                    maxSameName,
                    avoidCostDuplicates,
                );
                if (!candidateReason)
                {
                    resolved = {
                        target: candidateTarget,
                        entry: candidateEntry,
                    };
                    break;
                }
            }
            if (!resolved)
            {
                if (reason === 'name')
                {
                    skippedByName++;
                }
                else
                {
                    skippedByCost++;
                }
                continue;
            }
            chosenTarget = resolved.target;
            chosenEntry = resolved.entry;
        }
        recordCardUniqueness(chosenEntry.card, nameCounts, seenSignatures, avoidCostDuplicates);
        keptEntries.push(chosenEntry);
        keptInputs.push(chosenTarget);
    }

    const skippedDuplicates = skippedByName + skippedByCost;
    return {
        count: keptEntries.length,
        requestedCount: count,
        inputs: keptInputs,
        cards: keptEntries.map(entry => entry.card),
        targets: keptEntries.map(entry => entry.cp),
        misses: keptEntries.filter(entry => entry.miss).length,
        skippedDuplicates,
        skippedByName,
        skippedByCost,
        martialToMagic,
        tagMatches,
        stanceCounts,
        conflictSummary,
        counts: PoolCounts(keptInputs),
    };
}

/** Measures an existing card list into default pool-planner options shaped like those cards. */
export function MeasurePoolShape(
    cards,
    {
        rankOf,
        scoring = shippedScoring,
        schools = SCHOOLS,
        camps = CAMPS,
        types = CARD_TYPES,
        ranges = RANGES,
        effects = RIDER_EFFECTS,
        statuses: allowedStatuses = null,
        keywords: allowedKeywords = KEYWORDS,
    } = {},
)
{
    const schoolKeys = Array.isArray(schools) && schools.length
        ? schools
        : SCHOOLS;
    const campKeys = Array.isArray(camps) && camps.length
        ? camps
        : CAMPS;
    const typeKeys = Array.isArray(types) && types.length
        ? types
        : CARD_TYPES;
    const rangeKeys = Array.isArray(ranges) && ranges.length
        ? ranges
        : RANGES;
    const effectKeys = Array.isArray(effects)
        ? effects
        : RIDER_EFFECTS;
    const statusKeys = Array.isArray(allowedStatuses)
        ? allowedStatuses
        : Object.keys(scoring.statuses);
    const keywordKeys = Array.isArray(allowedKeywords)
        ? allowedKeywords
        : KEYWORDS;

    const countBy = (reader, keys, list = cards) =>
    {
        const map = Object.fromEntries(keys.map(key => [key, 0]));
        for (const card of list)
        {
            const key = reader(card);
            if (key in map)
            {
                map[key]++;
            }
        }
        return map;
    };
    const cardTags = card => card.tags || [];
    const isMagic = card => cardTags(card).includes(TAGS.spellCamp);
    const isHybrid = card => !isMagic(card) && Number(card.magicShare) > 0;
    const campOf = card => (
        isMagic(card)
            ? TOKENS.magic
            : (isHybrid(card)
                ? TOKENS.hybrid
                : TOKENS.martial)
    );
    const schoolPrefixLength = PREFIXES.school.length;
    const defaultSchoolTag = `${PREFIXES.school}${TOKENS.none}`;
    const schoolOf = card =>
    {
        const match = cardTags(card).find(tag =>
            tag.startsWith(PREFIXES.school) && schoolKeys.includes(tag.slice(schoolPrefixLength))
        );
        return (match || defaultSchoolTag).slice(schoolPrefixLength);
    };
    const typeOf = card =>
    {
        for (const maneuver of LISTS.poolSpecialManeuvers)
        {
            if (cardTags(card).includes(`${PREFIXES.maneuver}${maneuver}`))
            {
                return maneuver;
            }
        }
        return card.type === TOKENS.attack
            ? TOKENS.attack
            : TOKENS.skill;
    };
    const attacks = cards.filter(card => card.type === TOKENS.attack);
    const rangePrefixLength = PREFIXES.range.length;
    const rangeOf = card =>
    {
        const match = cardTags(card).find(tag =>
            tag === TAGS.rangeMelee || tag === TAGS.rangeReach
        );
        if (match)
        {
            return match.slice(rangePrefixLength);
        }
        return isMagic(card)
            ? TOKENS.reachRange
            : TOKENS.meleeRange;
    };
    const effectCountOf = card =>
    {
        const distinct = new Set(
            (card.effects || [])
                .filter(effect => !EXCLUDED_EFFECT_OP_SET.has(effect.op))
                .map(effect =>
                    effect.op === TOKENS.applyStatusOp
                        ? `${TOKENS.statusCountPrefix}${effect.status}`
                        : effect.op
                ),
        );
        const clamped = Math.min(MAX_EFFECT_COUNT, Math.max(MIN_EFFECT_COUNT, distinct.size));
        return String(clamped);
    };

    const seenRiders = new Set();
    const seenStatuses = new Set();
    const seenKeywords = new Set();
    for (const card of cards)
    {
        for (const effect of card.effects || [])
        {
            const rider = riderKindOf(effect, card.type);
            if (rider)
            {
                seenRiders.add(rider);
            }
            if (
                effect.op === TOKENS.applyStatusOp
                && scoring.statuses[effect.status]
                && Number.isFinite(effect.stacks)
            )
            {
                seenStatuses.add(effect.status);
            }
        }
        for (const keyword of card.keywords || [])
        {
            if (keywordKeys.includes(keyword))
            {
                seenKeywords.add(keyword);
            }
        }
    }

    const percentShare = (part, whole) => (
        whole
            ? Math.round((TUNING.percentScale * part) / whole)
            : 0
    );
    const sweeplessAttacks = attacks.filter(card => typeOf(card) !== TOKENS.sweep);
    const rankKeys = Array.from(
        { length: scoring.rank.maxRank + 1 },
        (_, rank) => String(rank),
    );
    const casterCards = cards.filter(card => campOf(card) !== TOKENS.martial);
    const rangeCounts = Object.fromEntries(
        rangeKeys.map(range => [
            range,
            attacks.filter(card =>
                !cardTags(card).includes(TAGS.targetingArea) && rangeOf(card) === range
            ).length,
        ]),
    );

    return {
        total: cards.length,
        perSchool: countBy(schoolOf, schoolKeys),
        perCamp: countBy(campOf, campKeys),
        rarity: NormalisePercent(countBy(card => card.rarity, RARITIES), RARITIES),
        rank: NormalisePercent(
            countBy(card => String(rankOf ? rankOf(card) : 0), rankKeys),
            rankKeys,
        ),
        sp: NormalisePercent(countBy(costBucketOf, COSTS), COSTS),
        mp: NormalisePercent(
            countBy(
                card => String(Math.min(HIGHEST_COST_BUCKET, Math.max(0, Number(card.manaCost) || 0))),
                COSTS,
                casterCards,
            ),
            COSTS,
        ),
        type: NormalisePercent(countBy(typeOf, typeKeys), typeKeys),
        range: NormalisePercent(rangeCounts, rangeKeys),
        effects: NormalisePercent(countBy(effectCountOf, EFFECT_COUNTS), EFFECT_COUNTS),
        allowedEffects: effectKeys.filter(effectId => seenRiders.has(effectId)),
        allowedStatuses: statusKeys.filter(statusId => seenStatuses.has(statusId)),
        allowedKeywords: keywordKeys.filter(keyword => seenKeywords.has(keyword)),
        keywordOdds: percentShare(
            cards.filter(card =>
                (card.keywords || []).some(keyword => keywordKeys.includes(keyword))
            ).length,
            cards.length,
        ),
        drawbackOdds: percentShare(
            cards.filter(card =>
                (card.effects || []).some(effect => effect.op === TOKENS.loseHpOp)
            ).length,
            cards.length,
        ),
        areaOdds: percentShare(
            sweeplessAttacks.filter(card => cardTags(card).includes(TAGS.targetingArea)).length,
            sweeplessAttacks.length,
        ),
        useTagTypeDefaults: true,
        tagTypeDefaults: DefaultTagTypeRules(),
        seed: TUNING.defaultSeed,
        cls: TOKENS.colorless,
    };
}
