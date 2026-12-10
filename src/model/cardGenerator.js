// Pure, headless, JSON-driven card generator: builds cards or batches at a target combat power.
// Vocabularies, shapes, rider descriptors, text templates, and tuning live in
// games/ashenspire/content/cardGeneratorConfig.json (compiled to src/content/generated/cardGeneratorConfig.js).
import { cardGeneratorConfig as defaultConfig } from '../content/generated/cardGeneratorConfig.js';
import { scoring as shippedScoring } from '../content/generated/scoring.js';
import { BaseFace, CardName, CombatPower, RankOf, ScoreCard } from './combatPower.js';
import { WithScoringLayers } from './scoringLayers.js';
import { FillTemplate } from './textTemplate.js';
import {
    EffectiveTier,
    ElementUnlocked,
    HybridUnlocked,
    StatusStackCapAtTier,
    StatusUnlocked,
    UpgradeKindUnlocked,
    ZeroCostUnlocked,
} from './tierUnlocks.js';

const {
    prng: PRNG,
    lists: LISTS,
    modes: MODES,
    maps: MAPS,
    tokens: TOKENS,
    prefixes: PREFIXES,
    tags: TAGS,
    tuning: TUNING,
    riderSpecs: RIDER_SPECS,
    templates: TEMPLATES,
} = defaultConfig;

const ERROR_KEYS = Object.freeze(
    Object.fromEntries(Object.keys(TEMPLATES.errors).map(key => [key, key])),
);

const MAGIC_ATTACK_SET = new Set(LISTS.magicAttackTypes);
const ATTACK_ONLY_SET = new Set(LISTS.attackOnlyRiders);
const SKILL_ONLY_SET = new Set(LISTS.skillOnlyRiders);
const SPELL_LEANING_SET = new Set(LISTS.spellLeaningClasses);
const ID_SANITIZE_REGEX = new RegExp(TOKENS.idSanitizePattern, 'g');
const CAMEL_BOUNDARY = /([a-z])([A-Z])/g;
const INITIAL_CHAR = /^./;

export const CARD_TYPES = Object.freeze([...LISTS.cardTypes]);
export const SCHOOLS = Object.freeze([...LISTS.schools]);
export const CAMPS = Object.freeze([...LISTS.camps]);
export const RANGES = Object.freeze([...LISTS.ranges]);
export const KEYWORDS = Object.freeze([...LISTS.keywords]);
export const RIDER_EFFECTS = Object.freeze([...LISTS.riderEffects]);
export const GENERATOR_SCHOOLS = Object.freeze([...LISTS.generatorSchools]);
export const GENERATOR_STANCES = Object.freeze([...LISTS.generatorStances]);
export const GENERATOR_CLASSES = Object.freeze([...LISTS.generatorClasses]);
export const GENERATOR_RARITIES = Object.freeze([...LISTS.generatorRarities]);

/** Canonical lowercase trimmed card name for duplicate-name comparisons. */
export function NormalizedCardName(name)
{
    return String(name || TOKENS.empty).trim().toLowerCase();
}

function effectSignaturePart(effect)
{
    if (!effect || typeof effect !== 'object')
    {
        return TOKENS.empty;
    }
    const target = effect.target || TOKENS.empty;
    if (effect.op === TOKENS.applyStatusOp)
    {
        return `${effect.op}:${effect.status || TOKENS.empty}:${target}`;
    }
    if (effect.op === RIDER_SPECS.cleanse.op)
    {
        return `${effect.op}:${effect.status || TOKENS.empty}:${target}`;
    }
    if (effect.op === RIDER_SPECS.move.op)
    {
        return `${effect.op}:${effect.bands ?? 0}:${target}`;
    }
    return `${effect.op || TOKENS.empty}:${target}`;
}

/**
 * Cost-independent mechanical signature of a card: type, camp, maneuver, school, damage types,
 * targeting/range, rider/status effect shapes, keywords, and stance trigger. Ignores SP/MP costs
 * and scaled primary amounts so identical cards at different costs share one signature.
 */
export function CardMechanicalSignature(card)
{
    const tags = Array.isArray(card?.tags)
        ? card.tags
        : [];
    const isSpell = tags.includes(TAGS.spellCamp);
    const camp = isSpell
        ? TOKENS.spell
        : (Number(card?.magicShare) > 0
            ? TOKENS.hybrid
            : TOKENS.martial);
    const maneuvers = tags.filter(tag => tag.startsWith(PREFIXES.maneuver)).sort();
    const schools = tags.filter(tag => tag.startsWith(PREFIXES.school)).sort();
    const damageTags = tags.filter(tag => tag.startsWith('damage:')).sort();
    const isArea = tags.includes(TAGS.targetingArea)
        || tags.includes(TAGS.targetingAllEnemies)
        || (card?.effects || []).some(effect => effect?.target === TOKENS.allEnemies);
    const ranges = isArea
        ? []
        : tags.filter(tag => tag.startsWith(PREFIXES.range)).sort();
    const effectParts = (card?.effects || [])
        .map(effectSignaturePart)
        .filter(Boolean)
        .sort();
    const keywords = [...(card?.keywords || [])]
        .map(keyword => String(keyword || TOKENS.empty).trim().toLowerCase())
        .filter(Boolean)
        .sort();
    const triggerStance = card?.stanceTrigger?.stance || TOKENS.empty;
    const sep = TOKENS.signatureSeparator;
    const listSep = TOKENS.listSeparator;
    return [
        card?.type || TOKENS.empty,
        camp,
        maneuvers.join(listSep),
        schools.join(listSep),
        damageTags.join(listSep),
        isArea ? TOKENS.area : TOKENS.single,
        ranges.join(listSep),
        effectParts.join(listSep),
        keywords.join(listSep),
        triggerStance,
    ].join(sep);
}

function hashSeed(seed)
{
    let hashValue = PRNG.fnvOffsetBasis;
    for (const character of String(seed))
    {
        hashValue ^= character.charCodeAt(0);
        hashValue = Math.imul(hashValue, PRNG.fnvPrime);
    }
    return hashValue >>> 0;
}

function seededPrng(seed)
{
    let state = hashSeed(seed);
    return () =>
    {
        state = (state + PRNG.mulberryStep) >>> 0;
        let mixed = state;
        mixed = Math.imul(mixed ^ (mixed >>> PRNG.shiftA), mixed | 1);
        mixed ^= mixed + Math.imul(mixed ^ (mixed >>> PRNG.shiftB), mixed | PRNG.addB);
        return ((mixed ^ (mixed >>> PRNG.shiftC)) >>> 0) / PRNG.divisor;
    };
}

function rollIndex(rand, limit)
{
    return Math.floor(rand() * limit);
}

function pickFrom(rand, items)
{
    return items[rollIndex(rand, items.length)];
}

function fail(errorKey, values = {})
{
    const template = TEMPLATES.errors[errorKey];
    throw new Error(FillTemplate(template, values));
}

function authFactor(camp, scoring)
{
    return camp === TOKENS.spell
        ? scoring.model.AUTH_SPELL
        : scoring.model.AUTH_PHYS;
}

function authoredDamage(faceAmount, camp, scoring)
{
    const raw = (faceAmount - scoring.items.kit.unarmedAttack) / authFactor(camp, scoring);
    return Math.max(TUNING.minAuthored, Math.round(raw));
}

function authoredBlock(faceAmount, scoring)
{
    const raw = (faceAmount - TUNING.blockAdd) / scoring.model.AUTH_BLOCK;
    return Math.max(TUNING.minAuthored, Math.round(raw));
}

function statusWords(statusId)
{
    const label = MAPS.statusLabels[statusId];
    if (label)
    {
        return label;
    }
    return statusId
        .replace(CAMEL_BOUNDARY, `$1${TOKENS.space}$2`)
        .replace(INITIAL_CHAR, character => character.toUpperCase());
}

function rollStatusRider(kind, rand, scoring)
{
    const statusId = kind.slice(PREFIXES.status.length);
    const entry = scoring.statuses[statusId];
    if (!entry)
    {
        fail(ERROR_KEYS.unknownStatus, { id: statusId });
    }
    const target = entry.target === TOKENS.self
        ? TOKENS.self
        : TOKENS.enemy;
    const stacks = entry.weight >= TUNING.heavyStatusWeight
        ? TUNING.statusHeavyStacks
        : TUNING.statusNormalStackBase + rollIndex(rand, TUNING.statusNormalStackChoices);
    return {
        kind,
        status: statusId,
        target,
        stacks,
    };
}

function makeRider(kind, rand, camp, scoring)
{
    if (kind.startsWith(PREFIXES.status))
    {
        return rollStatusRider(kind, rand, scoring);
    }
    const spec = RIDER_SPECS[kind];
    if (!spec)
    {
        fail(ERROR_KEYS.unknownRider, { kind });
    }
    const { roll } = spec;
    if (roll.mode === MODES.roll.step)
    {
        return {
            kind,
            amount: roll.step * (roll.base + rollIndex(rand, roll.choices)),
        };
    }
    if (roll.mode === MODES.roll.authoredBlock)
    {
        const authored = roll.base + rollIndex(rand, roll.choices);
        return {
            kind,
            authored,
            face: TUNING.blockAdd + scoring.model.AUTH_BLOCK * authored,
        };
    }
    if (roll.mode === MODES.roll.authoredDamage)
    {
        const authored = roll.base + rollIndex(rand, roll.choices);
        const face = scoring.items.kit.unarmedAttack + authFactor(camp, scoring) * authored;
        return {
            kind,
            authored,
            face,
        };
    }
    if (roll.mode === MODES.roll.range)
    {
        return {
            kind,
            amount: roll.base + rollIndex(rand, roll.choices),
        };
    }
    return {
        kind,
        amount: roll.amount,
    };
}

function applyRider(face, rider)
{
    if (rider.status)
    {
        face.statuses.push([
            rider.status,
            rider.stacks,
            rider.target,
        ]);
        return;
    }
    const field = MAPS.riderField[rider.kind];
    face[field] += rider.face ?? rider.amount;
}

function riderPool(kind, allowedEffects, allowedStatuses, scoring)
{
    const excluded = kind === TOKENS.attack
        ? SKILL_ONLY_SET
        : ATTACK_ONLY_SET;
    const effectRiders = (allowedEffects || RIDER_EFFECTS)
        .filter(effectId => RIDER_EFFECTS.includes(effectId) && !excluded.has(effectId));
    const statusRiders = (allowedStatuses || [])
        .filter(statusId => Boolean(scoring.statuses[statusId]))
        .map(statusId => `${PREFIXES.status}${statusId}`);
    return [
        ...effectRiders,
        ...statusRiders,
    ];
}

function normalizeStances(input, allowedStances = null)
{
    const raw = Array.isArray(input.stances)
        ? input.stances
        : (input.stance
            ? [input.stance]
            : []);
    const allowed = Array.isArray(allowedStances) && allowedStances.length
        ? allowedStances
        : GENERATOR_STANCES;
    const byLower = new Map(
        allowed.map(id => [
            String(id || TOKENS.empty).trim().toLowerCase(),
            String(id || TOKENS.empty).trim(),
        ]),
    );
    const resolved = raw
        .map(stance => byLower.get(String(stance || TOKENS.empty).trim().toLowerCase()))
        .filter(Boolean);
    return [...new Set(resolved)];
}

function hasBatchCriteria(input)
{
    return Boolean(
        (Array.isArray(input.stances) && input.stances.length)
        || input.stance
        || Number.isInteger(input.effectCount)
        || input.targeting
        || (Array.isArray(input.keywords) && input.keywords.length),
    );
}

function normaliseInput(input, scoring, allowedSchools = null)
{
    const {
        rarity = TOKENS.common,
        cls = TOKENS.colorless,
        type = TOKENS.attack,
        seed = TUNING.defaultSeed,
    } = input;
    if (!(rarity in scoring.rarity.discount))
    {
        fail(ERROR_KEYS.unknownRarity, { rarity });
    }
    if (!CARD_TYPES.includes(type))
    {
        fail(ERROR_KEYS.unknownType, {
            types: CARD_TYPES.join(`${TOKENS.listSeparator}${TOKENS.space}`),
            type,
        });
    }
    const school = input.school == null || input.school === TOKENS.empty
        ? TOKENS.none
        : input.school;
    const knownSchools = Array.isArray(allowedSchools) && allowedSchools.length
        ? [...new Set([...SCHOOLS, ...allowedSchools])]
        : SCHOOLS;
    if (!knownSchools.includes(school))
    {
        fail(ERROR_KEYS.unknownSchool, { school });
    }
    const rawCamp = input.camp ?? (
        school !== TOKENS.none
            ? TOKENS.spell
            : TOKENS.physical
    );
    const campKind = MAPS.campAlias[rawCamp];
    if (!campKind)
    {
        fail(ERROR_KEYS.unknownCamp, { camp: input.camp });
    }
    if (input.range != null && !RANGES.includes(input.range))
    {
        fail(ERROR_KEYS.unknownRange, { range: input.range });
    }
    if (input.keyword && !KEYWORDS.includes(input.keyword))
    {
        fail(ERROR_KEYS.unknownKeyword, { keyword: input.keyword });
    }
    if (input.effects !== undefined)
    {
        const validEffects = Number.isInteger(input.effects)
            && input.effects >= TUNING.minEffects
            && input.effects <= TUNING.maxEffects;
        if (!validEffects)
        {
            fail(ERROR_KEYS.invalidEffects, {
                min: TUNING.minEffects,
                max: TUNING.maxEffects,
            });
        }
    }
    return {
        rarity,
        cls,
        type,
        seed,
        campKind,
        school,
    };
}

function shapeForCard(campKind, type)
{
    const baseShape = MAPS.typeShape[type];
    if (campKind !== TOKENS.magic)
    {
        return baseShape;
    }
    return {
        type: MAGIC_ATTACK_SET.has(type)
            ? TOKENS.attack
            : TOKENS.skill,
        maneuver: TAGS.castingManeuver,
        area: baseShape.area,
    };
}

function traditionTagFor(school)
{
    return MAPS.traditionBySchool[school] || MAPS.defaultTradition;
}

function resolvePrimaryStance(shape, stances, stanceTags)
{
    let primaryManeuver = shape.maneuver;
    let stanceTrigger = null;
    let explicitNeutralStance = false;
    if (!stances.length)
    {
        return {
            primaryManeuver,
            stanceTrigger,
            explicitNeutralStance,
        };
    }
    const firstStance = stances[0];
    const behavior = MAPS.stanceBehaviors[firstStance];
    if (behavior?.maneuver)
    {
        primaryManeuver = behavior.maneuver;
        if (behavior.triggerStance)
        {
            stanceTrigger = { stance: behavior.triggerStance };
        }
        return {
            primaryManeuver,
            stanceTrigger,
            explicitNeutralStance,
        };
    }
    if (behavior?.keepBaseManeuver)
    {
        return {
            primaryManeuver,
            stanceTrigger,
            explicitNeutralStance,
        };
    }
    if (stanceTags && Object.hasOwn(stanceTags, firstStance))
    {
        primaryManeuver = stanceTags[firstStance] || null;
        if (!primaryManeuver)
        {
            explicitNeutralStance = true;
        }
    }
    else
    {
        primaryManeuver = `${PREFIXES.maneuver}${firstStance}`;
    }
    return {
        primaryManeuver,
        stanceTrigger,
        explicitNeutralStance,
    };
}

function buildIdentityTags({
    camp,
    campKind,
    kind,
    school,
    shape,
    primaryManeuver,
    explicitNeutralStance,
    useDefaultGuard,
    area,
    range,
    customStance,
    extraTags,
})
{
    const tags = [`${PREFIXES.camp}${camp}`];
    if (camp === TOKENS.spell)
    {
        tags.push(TAGS.spellSource);
    }
    if (customStance)
    {
        tags.push(`${PREFIXES.maneuver}${customStance}`);
    }
    else if (primaryManeuver)
    {
        tags.push(primaryManeuver);
    }
    else if (!explicitNeutralStance && useDefaultGuard && camp !== TOKENS.spell)
    {
        tags.push(TAGS.defendManeuver);
    }
    tags.push(`${PREFIXES.classification}${kind}`, ...(shape.extraTags || []));
    if (campKind !== TOKENS.martial && school !== TOKENS.none)
    {
        tags.push(`${PREFIXES.school}${school}`);
    }
    if (camp === TOKENS.spell)
    {
        tags.push(traditionTagFor(school));
    }
    if (kind === TOKENS.attack && campKind !== TOKENS.martial && MAPS.schoolDamage[school])
    {
        tags.push(MAPS.schoolDamage[school]);
    }
    for (const extraTag of extraTags || [])
    {
        if (extraTag && !tags.includes(extraTag))
        {
            tags.push(extraTag);
        }
    }
    if (kind === TOKENS.attack && !area && range)
    {
        tags.push(`${PREFIXES.range}${range}`);
    }
    return tags;
}

function buildSeedString({
    seed,
    rarity,
    cls,
    campKind,
    type,
    school,
    batchMode,
    stances,
    effectCount,
    requestedKeywords,
    input,
})
{
    const sep = TOKENS.seedSeparator;
    const listSep = TOKENS.listSeparator;
    const campForSeed = campKind === TOKENS.magic
        ? TOKENS.spell
        : TOKENS.physical;
    const hasTagExtra = Boolean(input.extraTags?.length || input.customStance);
    const plain = !batchMode
        && school === TOKENS.none
        && campKind !== TOKENS.hybrid
        && !hasTagExtra
        && LISTS.newTargetFields.every(field => input[field] === undefined);
    const tagExtra = hasTagExtra
        ? [
            TOKENS.empty,
            (input.extraTags || []).join(listSep),
            input.customStance || TOKENS.empty,
        ].join(sep)
        : TOKENS.empty;
    let extra = TOKENS.empty;
    if (batchMode)
    {
        extra = [
            TOKENS.empty,
            campKind,
            school,
            stances.join(listSep),
            effectCount || TOKENS.empty,
            input.targeting || TOKENS.empty,
            requestedKeywords.join(listSep),
        ].join(sep) + tagExtra;
    }
    else if (!plain)
    {
        const encodedFields = LISTS.newTargetFields.map(field =>
            JSON.stringify(input[field] ?? null)
        );
        extra = [
            TOKENS.empty,
            campKind,
            school,
            ...encodedFields,
        ].join(sep) + tagExtra;
    }
    return [
        seed,
        rarity,
        cls,
        campForSeed,
        `${type}${extra}`,
    ].join(sep);
}

function addBatchRiders({
    input,
    stances,
    effectCount,
    school,
    kind,
    rand,
    scoring,
    tierEnforced,
    effectiveTier,
})
{
    const riders = [];
    let protectedRiderCount = 0;
    let stanceTrigger = null;
    const allowedStatusSet = Array.isArray(input.allowedStatuses)
        ? new Set(input.allowedStatuses)
        : null;
    const allowedEffectSet = Array.isArray(input.allowedEffects)
        ? new Set(input.allowedEffects)
        : null;
    const canUseEffect = effectId => !allowedEffectSet || allowedEffectSet.has(effectId);

    const addStatusRider = (status, stacks, target, { ignoreFilter = false } = {}) =>
    {
        if (!status || !(status in (scoring.statuses || {})))
        {
            return false;
        }
        if (!ignoreFilter && allowedStatusSet && !allowedStatusSet.has(status))
        {
            return false;
        }
        if (tierEnforced && !StatusUnlocked(status, effectiveTier, scoring))
        {
            return false;
        }
        if (riders.some(existing => existing.status === status))
        {
            return false;
        }
        const cap = tierEnforced
            ? StatusStackCapAtTier(status, effectiveTier, scoring)
            : Infinity;
        const clamped = Math.min(stacks, cap);
        if (!(clamped >= TUNING.minAuthored))
        {
            return false;
        }
        riders.push({
            kind: `${PREFIXES.status}${status}`,
            status,
            target,
            stacks: clamped,
        });
        return true;
    };

    for (const stanceId of stances)
    {
        const behavior = MAPS.stanceBehaviors[stanceId];
        if (!behavior)
        {
            continue;
        }
        if (behavior.triggerStance)
        {
            stanceTrigger = { stance: behavior.triggerStance };
        }
        if (
            behavior.status
            && addStatusRider(behavior.status, behavior.stacks, behavior.target, {
                ignoreFilter: true,
            })
        )
        {
            protectedRiderCount++;
        }
    }

    const rolledExtras = TUNING.minPrimary + rollIndex(rand, TUNING.batchDefaultExtraRollChoices);
    const desiredExtras = Math.max(0, (effectCount ?? rolledExtras) - 1);
    const poiseSpec = RIDER_SPECS[TOKENS.poiseKind];
    const drawSpec = RIDER_SPECS[TOKENS.drawKind];
    const fallbackPool = kind === TOKENS.attack
        ? MAPS.physicalAttackStatuses
        : MAPS.physicalSkillStatuses;

    let guard = 0;
    while (riders.length < desiredExtras && guard++ < TUNING.batchGuardLimit)
    {
        const slot = (guard + rollIndex(rand, TUNING.batchSlotModulo)) % TUNING.batchSlotModulo;
        const schoolStatus = school !== TOKENS.none
            ? MAPS.schoolStatus[school]
            : null;
        if (schoolStatus && !riders.some(existing => existing.status === schoolStatus[0]))
        {
            const [statusId, target] = schoolStatus;
            const stacks = TUNING.batchStatusStackBase
                + rollIndex(rand, TUNING.batchStatusStackRollChoices);
            addStatusRider(statusId, stacks, target);
        }
        else if (
            kind === TOKENS.attack
            && canUseEffect(TOKENS.poiseKind)
            && !riders.some(existing => existing.kind === TOKENS.poiseKind)
            && slot === TUNING.batchPoiseSlot
        )
        {
            const amount = poiseSpec.roll.step
                * (poiseSpec.roll.base + rollIndex(rand, poiseSpec.roll.choices));
            riders.push({
                kind: TOKENS.poiseKind,
                amount,
            });
        }
        else if (
            canUseEffect(TOKENS.drawKind)
            && !riders.some(existing => existing.kind === TOKENS.drawKind)
            && slot === TUNING.batchDrawSlot
        )
        {
            riders.push({
                kind: TOKENS.drawKind,
                amount: drawSpec.roll.amount,
            });
        }
        else if (
            kind === TOKENS.skill
            && canUseEffect(TOKENS.healKind)
            && !riders.some(existing => existing.kind === TOKENS.healKind)
            && school === TOKENS.divineSchool
        )
        {
            riders.push({
                kind: TOKENS.healKind,
                amount: TUNING.batchDivineHealAmount,
            });
        }
        else
        {
            const [statusId, target] = pickFrom(rand, fallbackPool);
            const stacks = TUNING.batchStatusStackBase
                + rollIndex(rand, TUNING.batchStatusStackRollChoices);
            addStatusRider(statusId, stacks, target);
        }
    }

    return {
        riders,
        protectedRiderCount,
        stanceTrigger,
    };
}

function buildRiders({
    batchMode,
    legacy,
    input,
    stances,
    effectCount,
    school,
    kind,
    camp,
    rand,
    scoring,
    tierEnforced,
    effectiveTier,
})
{
    if (batchMode)
    {
        return addBatchRiders({
            input,
            stances,
            effectCount,
            school,
            kind,
            rand,
            scoring,
            tierEnforced,
            effectiveTier,
        });
    }
    if (legacy)
    {
        const amount = kind === TOKENS.attack
            ? TUNING.legacyAttackPoiseStep * rollIndex(rand, TUNING.legacyAttackPoiseChoices)
            : rollIndex(rand, TUNING.legacySkillDrawChoices);
        const riders = amount
            ? [{
                kind: kind === TOKENS.attack
                    ? TOKENS.poiseKind
                    : TOKENS.drawKind,
                amount,
            }]
            : [];
        return {
            riders,
            protectedRiderCount: 0,
            stanceTrigger: null,
        };
    }
    if (Array.isArray(input.riders))
    {
        const riders = input.riders
            .slice(0, TUNING.maxExplicitRiders)
            .filter(riderKey =>
                !tierEnforced
                || !riderKey.startsWith(PREFIXES.status)
                || StatusUnlocked(riderKey.slice(PREFIXES.status.length), effectiveTier, scoring)
            )
            .map(riderKey =>
            {
                const rider = makeRider(riderKey, rand, camp, scoring);
                if (tierEnforced && rider.status)
                {
                    const cap = StatusStackCapAtTier(rider.status, effectiveTier, scoring);
                    rider.stacks = Math.min(rider.stacks, cap);
                }
                return rider;
            });
        return {
            riders,
            protectedRiderCount: 0,
            stanceTrigger: null,
        };
    }
    const allowedStatuses = tierEnforced
        ? (input.allowedStatuses || []).filter(status =>
            StatusUnlocked(status, effectiveTier, scoring)
        )
        : input.allowedStatuses;
    const pool = riderPool(kind, input.allowedEffects, allowedStatuses, scoring);
    const riders = [];
    for (let index = 1; index < input.effects && pool.length; index++)
    {
        const picked = pool.splice(rollIndex(rand, pool.length), 1)[0];
        const rider = makeRider(picked, rand, camp, scoring);
        if (tierEnforced && rider.status)
        {
            const cap = StatusStackCapAtTier(rider.status, effectiveTier, scoring);
            rider.stacks = Math.min(rider.stacks, cap);
        }
        riders.push(rider);
    }
    return {
        riders,
        protectedRiderCount: 0,
        stanceTrigger: null,
    };
}

function resetFaceAmounts(face, staminaCost, manaCost, loseHp)
{
    Object.assign(face, {
        sp: staminaCost,
        mp: manaCost,
        dmg: 0,
        blk: 0,
        poise: 0,
        draw: 0,
        heal: 0,
        cleanse: 0,
        restoreSp: 0,
        restoreMp: 0,
        move: 0,
        statuses: [],
        loseHp,
    });
}

function resolveRiderTarget(targetMode, enemyTarget)
{
    if (targetMode === MODES.target.enemyTarget)
    {
        return enemyTarget;
    }
    if (targetMode === MODES.target.none)
    {
        return undefined;
    }
    return targetMode;
}

function riderPart(rider, enemyTarget, area)
{
    const allSuffix = area
        ? TEMPLATES.areaTextSuffix
        : TOKENS.empty;
    const allFaceSuffix = area
        ? TEMPLATES.areaFaceSuffix
        : TOKENS.empty;
    const spec = RIDER_SPECS[rider.kind];
    if (!spec)
    {
        const words = statusWords(rider.status);
        const statusToken = `{${rider.status}}`;
        if (rider.target === TOKENS.self)
        {
            return {
                effect: {
                    op: TOKENS.applyStatusOp,
                    target: TOKENS.self,
                    status: rider.status,
                    stacks: rider.stacks,
                },
                text: FillTemplate(TEMPLATES.statusSelfText, {
                    statusToken,
                    words,
                }),
            };
        }
        return {
            effect: {
                op: TOKENS.applyStatusOp,
                target: enemyTarget,
                status: rider.status,
                stacks: rider.stacks,
            },
            text: FillTemplate(TEMPLATES.statusEnemyText, {
                statusToken,
                words,
                all: allSuffix,
            }),
            face: area
                ? FillTemplate(TEMPLATES.statusEnemyAreaFace, {
                    statusToken,
                    words,
                })
                : undefined,
        };
    }

    const effect = { op: spec.op };
    const resolvedTarget = resolveRiderTarget(spec.targetMode, enemyTarget);
    if (resolvedTarget !== undefined)
    {
        effect.target = resolvedTarget;
    }
    if (spec.amountField && spec.valueField)
    {
        effect[spec.amountField] = rider[spec.valueField];
    }
    if (spec.extra)
    {
        Object.assign(effect, spec.extra);
    }
    const tokens = {
        all: allSuffix,
        allFace: allFaceSuffix,
        plural: rider.amount > 1
            ? TEMPLATES.pluralSuffix
            : TOKENS.empty,
    };
    const part = {
        effect,
        text: FillTemplate(spec.text, tokens),
    };
    if (spec.face)
    {
        part.face = FillTemplate(spec.face, tokens);
    }
    return part;
}

function primaryCardPart({
    kind,
    type,
    camp,
    campKind,
    face,
    riders,
    enemyTarget,
    area,
    scoring,
})
{
    const riderFaceTotal = riderKind =>
        riders
            .filter(rider => rider.kind === riderKind)
            .reduce((total, rider) => total + rider.face, 0);
    const allSuffix = area
        ? TEMPLATES.areaTextSuffix
        : TOKENS.empty;
    const allFaceSuffix = area
        ? TEMPLATES.areaFaceSuffix
        : TOKENS.empty;

    if (kind === TOKENS.attack)
    {
        const isCounter = type === TOKENS.counter && campKind !== TOKENS.magic;
        const damageAmount = authoredDamage(
            face.dmg - riderFaceTotal(TOKENS.damageKind),
            camp,
            scoring,
        );
        return {
            effect: {
                op: TOKENS.damageOp,
                target: enemyTarget,
                amount: damageAmount,
            },
            text: isCounter
                ? TEMPLATES.primaryCounterText
                : FillTemplate(TEMPLATES.primaryDamageText, { all: allSuffix }),
            face: isCounter
                ? TEMPLATES.primaryCounterFace
                : FillTemplate(TEMPLATES.primaryDamageFace, { allFace: allFaceSuffix }),
        };
    }
    const blockAmount = authoredBlock(
        face.blk - riderFaceTotal(TOKENS.blockKind),
        scoring,
    );
    return {
        effect: {
            op: TOKENS.blockOp,
            target: TOKENS.self,
            amount: blockAmount,
        },
        text: TEMPLATES.primaryBlockText,
    };
}

function formatKeywordSuffix(keywords)
{
    if (!keywords.length)
    {
        return TOKENS.empty;
    }
    const sentences = keywords.map(keyword =>
        `${keyword[0].toUpperCase()}${keyword.slice(1)}${TOKENS.period}`
    );
    return `${TOKENS.space}${sentences.join(TOKENS.space)}`;
}

/** The generator's seeded random source (a string or number seed -> a function returning 0..1). */
export const SeededRandom = seededPrng;

/** Hard combat-power ceiling: scoring.rank.maxCp, else maxRank * width. */
export function MaxCpOf(scoring = shippedScoring)
{
    return scoring.rank.maxCp ?? scoring.rank.maxRank * scoring.rank.width;
}

/** Inclusive [min, max] combat-power band for a rank under scoring.rank. */
export function RankBand(rank, scoring = shippedScoring)
{
    const rankTable = scoring.rank;
    if (!Number.isInteger(rank) || rank < 0 || rank > rankTable.maxRank)
    {
        fail(ERROR_KEYS.rankRange, {
            rank,
            maxRank: rankTable.maxRank,
        });
    }
    if (rank === 0)
    {
        return {
            min: rankTable.unrankedMax - TUNING.unrankedSpan,
            max: rankTable.unrankedMax,
        };
    }
    const max = Math.min(rank * rankTable.width, MaxCpOf(scoring));
    const min = Math.min((rank - 1) * rankTable.width + 1, max);
    return {
        min,
        max,
    };
}

/** Maximum allowed combat power for a rank (the ceiling target for auto-balancing). */
export function RankMaxCp(rank, scoring = shippedScoring)
{
    return RankBand(rank, scoring).max;
}

/** Combat power inside a rank's band, chosen by the seed (or the band ceiling when aimMaxCp is true). */
export function TargetCp(
    rank,
    rand,
    scoring = shippedScoring,
    { aimMaxCp = false } = {},
)
{
    const rankTable = scoring.rank;
    if (!Number.isInteger(rank) || rank < 0 || rank > rankTable.maxRank)
    {
        fail(ERROR_KEYS.rankRange, {
            rank,
            maxRank: rankTable.maxRank,
        });
    }
    if (aimMaxCp)
    {
        return RankMaxCp(rank, scoring);
    }
    if (rank === 0)
    {
        return rankTable.unrankedMax - rollIndex(rand, TUNING.unrankedRollChoices);
    }
    const high = Math.min(rank * rankTable.width, MaxCpOf(scoring));
    const low = Math.min((rank - 1) * rankTable.width + 1, high);
    return low + rollIndex(rand, high - low + 1);
}

/** Lowest combat power a plain 1-effect card with this input's identity and costs can land on. */
export function MinPlainCp(
    input,
    {
        scoring = shippedScoring,
        allowedSchools = null,
    } = {},
)
{
    const effectiveSchools = input.allowedSchools ?? allowedSchools;
    const {
        rarity,
        cls,
        type,
        campKind,
        school,
    } = normaliseInput(input, scoring, effectiveSchools);
    const camp = campKind === TOKENS.magic
        ? TOKENS.spell
        : TOKENS.physical;
    const shape = shapeForCard(campKind, type);
    const kind = shape.type;
    const staminaCost = Number.isInteger(input.sp)
        ? Math.max(0, input.sp)
        : 0;
    const manaCost = campKind === TOKENS.martial
        ? 0
        : (Number.isInteger(input.mp)
            ? Math.max(0, input.mp)
            : 0);
    const face = Object.assign(BaseFace(), {
        cls,
        rarity,
        camp,
        type: kind,
        sp: staminaCost,
        mp: manaCost,
    });
    if (campKind === TOKENS.hybrid)
    {
        face.magicShare = TUNING.hybridMagicShare;
    }
    const tags = buildIdentityTags({
        camp,
        campKind,
        kind,
        school,
        shape,
        primaryManeuver: shape.maneuver,
        explicitNeutralStance: false,
        useDefaultGuard: false,
        area: Boolean(shape.area),
        range: input.range,
    });
    if (type === TOKENS.counter && campKind !== TOKENS.magic)
    {
        face.counter = TUNING.counterStacksOnCard;
    }
    face.tags = shape.area
        ? [
            ...tags,
            TAGS.targetingArea,
            TAGS.targetingAllEnemies,
        ]
        : tags;
    face[MAPS.primaryFaceKeyByKind[kind]] = TUNING.minPrimary;
    return CombatPower(ScoreCard(face, scoring).raw, rarity, scoring);
}

/**
 * Builds the scorer's face and solves its primary amount to hit the requested combat power.
 * Supports both pool-planner targets and batch/auto-balance targets.
 */
export function GenerateFace(
    input,
    {
        scoring = shippedScoring,
        enforceTierUnlocks = false,
        allowedStances = null,
        stanceTags = null,
        allowedSchools = null,
    } = {},
)
{
    const effectiveSchools = input.allowedSchools ?? allowedSchools;
    let {
        rarity,
        cls,
        type,
        seed,
        campKind,
        school,
    } = normaliseInput(input, scoring, effectiveSchools);
    const tierEnforced = Boolean(enforceTierUnlocks || input.enforceTierUnlocks);
    const batchMode = hasBatchCriteria(input);
    const effectiveAllowed = input.allowedStances ?? allowedStances;
    const effectiveStanceTags = input.stanceTags ?? stanceTags;
    const stances = normalizeStances(input, effectiveAllowed);
    const requestedKeywords = Array.isArray(input.keywords)
        ? [...new Set(
            input.keywords
                .map(keyword => String(keyword || TOKENS.empty).toLowerCase())
                .filter(keyword => KEYWORDS.includes(keyword)),
        )]
        : (input.keyword
            ? [input.keyword]
            : []);
    const effectCount = Number.isInteger(input.effectCount)
        ? Math.max(
            TUNING.minBatchEffectCount,
            Math.min(TUNING.maxBatchEffectCount, input.effectCount),
        )
        : null;
    const legacy = !batchMode && input.effects === undefined && input.riders === undefined;
    const rand = seededPrng(buildSeedString({
        seed,
        rarity,
        cls,
        campKind,
        type,
        school,
        batchMode,
        stances,
        effectCount,
        requestedKeywords,
        input,
    }));

    let targetCp;
    if (Number.isFinite(input.combatPower))
    {
        targetCp = Math.round(input.combatPower);
    }
    else if (Number.isInteger(input.rank))
    {
        targetCp = TargetCp(input.rank, rand, scoring, { aimMaxCp: Boolean(input.aimMaxCp) });
    }
    else
    {
        fail(ERROR_KEYS.missingRankOrCp);
    }
    const maxCp = MaxCpOf(scoring);
    if (targetCp > maxCp)
    {
        fail(ERROR_KEYS.overMaxCp, {
            cp: targetCp,
            maxCp,
        });
    }
    let rawTarget = targetCp + WithScoringLayers(scoring).rarity.discount[rarity];

    const cardRankForTier = Number.isInteger(input.rank)
        ? input.rank
        : RankOf(targetCp, scoring);
    const effectiveTier = tierEnforced
        ? EffectiveTier(cardRankForTier, rarity, scoring)
        : Infinity;
    if (tierEnforced)
    {
        if (campKind === TOKENS.hybrid && !HybridUnlocked(effectiveTier, scoring))
        {
            campKind = TOKENS.martial;
        }
        if (
            campKind !== TOKENS.martial
            && school !== TOKENS.none
            && !ElementUnlocked(school, effectiveTier, scoring)
        )
        {
            const fallbackSchools = SCHOOLS.filter(candidate =>
                candidate !== TOKENS.none && ElementUnlocked(candidate, effectiveTier, scoring)
            );
            school = fallbackSchools.length
                ? pickFrom(rand, fallbackSchools)
                : TOKENS.none;
        }
    }

    const camp = campKind === TOKENS.magic
        ? TOKENS.spell
        : TOKENS.physical;
    const shape = shapeForCard(campKind, type);
    const kind = shape.type;
    const stanceResolution = resolvePrimaryStance(shape, stances, effectiveStanceTags);
    const face = Object.assign(BaseFace(), {
        cls,
        rarity,
        camp,
        type: kind,
    });
    if (campKind === TOKENS.hybrid)
    {
        face.magicShare = TUNING.hybridMagicShare;
    }

    let area = Boolean(input.area || input.targeting === TOKENS.area || shape.area);
    if (
        tierEnforced
        && area
        && !shape.area
        && !UpgradeKindUnlocked(TOKENS.targetingUpgrade, effectiveTier, scoring)
    )
    {
        area = false;
    }
    const tags = buildIdentityTags({
        camp,
        campKind,
        kind,
        school,
        shape,
        primaryManeuver: stanceResolution.primaryManeuver,
        explicitNeutralStance: stanceResolution.explicitNeutralStance,
        useDefaultGuard: legacy || batchMode,
        area,
        range: input.range,
        customStance: input.customStance,
        extraTags: input.extraTags,
    });
    if (type === TOKENS.counter && campKind !== TOKENS.magic)
    {
        face.counter = TUNING.counterStacksOnCard;
    }

    let staminaCost = Number.isInteger(input.sp)
        ? Math.max(0, input.sp)
        : rollIndex(rand, TUNING.defaultSpRollChoices);
    let manaCost = campKind === TOKENS.martial
        ? 0
        : (Number.isInteger(input.mp)
            ? Math.max(0, input.mp)
            : (camp === TOKENS.spell
                ? rollIndex(rand, TUNING.defaultSpellMpRollChoices)
                : 0));
    if (
        tierEnforced
        && !ZeroCostUnlocked(effectiveTier, scoring)
        && staminaCost === 0
        && manaCost === 0
    )
    {
        staminaCost = TUNING.zeroCostFallbackSp;
    }

    let keywords = [...requestedKeywords];
    if (tierEnforced)
    {
        keywords = keywords.filter(keyword =>
        {
            const gate = MAPS.keywordUpgradeGates[keyword];
            if (!gate)
            {
                return true;
            }
            return UpgradeKindUnlocked(gate, effectiveTier, scoring);
        });
    }
    const baseHp = input.drawback
        ? TUNING.drawbackHpBase + rollIndex(rand, TUNING.drawbackHpRollChoices)
        : 0;

    const riderBuild = buildRiders({
        batchMode,
        legacy,
        input,
        stances,
        effectCount,
        school,
        kind,
        camp,
        rand,
        scoring,
        tierEnforced,
        effectiveTier,
    });
    const riders = riderBuild.riders;
    const protectedRiderCount = riderBuild.protectedRiderCount;
    const stanceTrigger = riderBuild.stanceTrigger || stanceResolution.stanceTrigger;

    const primaryKey = MAPS.primaryFaceKeyByKind[kind];
    const fixedCp = Number.isFinite(input.combatPower);
    const rankBand = !fixedCp && !batchMode && !input.aimMaxCp && Number.isInteger(input.rank)
        ? RankBand(input.rank, scoring)
        : null;
    const rarityDiscount = rawTarget - targetCp;
    const explicitCost = Number.isInteger(input.sp) || Number.isInteger(input.mp);

    const applyFaceState = loseHp =>
    {
        resetFaceAmounts(face, staminaCost, manaCost, loseHp);
        for (const rider of riders)
        {
            applyRider(face, rider);
        }
        face.kw = [...keywords];
        face.tags = area
            ? [
                ...tags,
                TAGS.targetingArea,
                TAGS.targetingAllEnemies,
            ]
            : [...tags];
    };

    const solve = loseHp =>
    {
        applyFaceState(loseHp);
        const basePrimary = face[primaryKey];
        let bestInBand = null;
        for (let step = TUNING.minPrimary; step <= TUNING.maxPrimary; step++)
        {
            face[primaryKey] = basePrimary + step;
            const rawScore = ScoreCard(face, scoring).raw;
            if (rawScore === rawTarget)
            {
                return true;
            }
            if (rankBand)
            {
                const candidateCp = rawScore - rarityDiscount;
                if (candidateCp >= rankBand.min && candidateCp <= rankBand.max)
                {
                    const distance = Math.abs(candidateCp - targetCp);
                    if (!bestInBand || distance < bestInBand.distance)
                    {
                        bestInBand = {
                            step,
                            cp: candidateCp,
                            raw: rawScore,
                            distance,
                        };
                    }
                }
            }
            if (rawScore > rawTarget)
            {
                break;
            }
        }
        if (bestInBand)
        {
            face[primaryKey] = basePrimary + bestInBand.step;
            targetCp = bestInBand.cp;
            rawTarget = bestInBand.raw;
            return true;
        }
        return false;
    };

    const dropOptionalExtras = () =>
    {
        let solved = false;
        while (!solved && riders.length > protectedRiderCount)
        {
            riders.pop();
            solved = solve(baseHp);
        }
        if (
            !solved
            && !batchMode
            && keywords.length
            && (scoring.keywords[keywords[0]]?.flat ?? 1) >= 0
        )
        {
            keywords = [];
            solved = solve(baseHp);
        }
        if (!solved && !batchMode && area && !shape.area)
        {
            area = false;
            solved = solve(baseHp);
        }
        return solved;
    };

    const raiseCosts = () =>
    {
        let solved = false;
        while (!solved && staminaCost < TUNING.maxCost)
        {
            staminaCost++;
            solved = solve(baseHp);
        }
        while (!solved && campKind !== TOKENS.martial && manaCost < TUNING.maxCost)
        {
            manaCost++;
            solved = solve(baseHp);
        }
        return solved;
    };

    const baseStamina = staminaCost;
    const baseMana = manaCost;
    let solved = solve(baseHp);
    if (!solved)
    {
        if (explicitCost)
        {
            solved = dropOptionalExtras();
            if (!solved)
            {
                solved = raiseCosts();
            }
        }
        else
        {
            solved = raiseCosts();
            if (!solved)
            {
                staminaCost = baseStamina;
                manaCost = baseMana;
                solved = dropOptionalExtras();
                if (!solved)
                {
                    solved = raiseCosts();
                }
            }
        }
    }

    let loseHp = baseHp;
    if (input.drawback)
    {
        while (!solved && loseHp < TUNING.maxHpCost)
        {
            loseHp++;
            solved = solve(loseHp);
        }
    }

    let miss = false;
    if (!solved && batchMode)
    {
        applyFaceState(loseHp);
        const basePrimary = face[primaryKey];
        let bestStep = TUNING.minPrimary;
        let bestDiff = Infinity;
        for (let step = TUNING.minPrimary; step <= TUNING.maxPrimary; step++)
        {
            face[primaryKey] = basePrimary + step;
            const rawScore = ScoreCard(face, scoring).raw;
            const diff = rawTarget - rawScore;
            if (diff >= 0 && diff < bestDiff)
            {
                bestDiff = diff;
                bestStep = step;
            }
            if (rawScore > rawTarget + TUNING.batchMissOvershoot)
            {
                break;
            }
        }
        face[primaryKey] = basePrimary + bestStep;
        solved = bestDiff < Infinity;
    }

    if (!solved)
    {
        applyFaceState(loseHp);
        face[primaryKey] += TUNING.minPrimary;
        miss = true;
    }

    const scoredCp = CombatPower(ScoreCard(face, scoring).raw, rarity, scoring);
    if (!miss && !batchMode && scoredCp !== targetCp)
    {
        fail(ERROR_KEYS.scoreMismatch, {
            got: scoredCp,
            wanted: targetCp,
            input: JSON.stringify(input),
        });
    }

    return {
        face,
        cp: scoredCp,
        wanted: targetCp,
        miss,
        riders,
        target: {
            rarity,
            cls,
            camp,
            campKind,
            type,
            kind,
            school,
            area,
            targeting: area
                ? TOKENS.area
                : TOKENS.single,
            keyword: keywords[0] || null,
            keywords,
            stances,
            stanceTrigger,
            seed,
        },
    };
}

/** Generates a single Core cards.json-shaped definition whose face lands on target combat power. */
export function GenerateCard(input, options)
{
    return GenerateCardWithTarget(input, options).card;
}

/** Generates a card alongside its requested CP, scored CP, and miss flag. */
export function GenerateCardWithTarget(
    input,
    {
        scoring = shippedScoring,
        spellExposureBuildup = TUNING.defaultSpellExposureBuildup,
        idPrefix = TOKENS.defaultIdPrefix,
        applyNaming = true,
        enforceTierUnlocks = false,
        allowedStances = null,
        stanceTags = null,
        allowedSchools = null,
    } = {},
)
{
    const {
        face,
        cp,
        miss,
        wanted,
        riders,
        target,
    } = GenerateFace(input, {
        scoring,
        enforceTierUnlocks,
        allowedStances,
        stanceTags,
        allowedSchools,
    });
    const {
        rarity,
        cls,
        camp,
        campKind,
        type,
        kind,
        area,
        keywords,
        stanceTrigger,
        seed,
    } = target;
    const enemyTarget = area
        ? TOKENS.allEnemies
        : TOKENS.enemy;
    const parts = [
        primaryCardPart({
            kind,
            type,
            camp,
            campKind,
            face,
            riders,
            enemyTarget,
            area,
            scoring,
        }),
    ];
    for (const rider of riders)
    {
        parts.push(riderPart(rider, enemyTarget, area));
    }
    if (face.loseHp)
    {
        parts.push({
            effect: {
                op: TOKENS.loseHpOp,
                target: TOKENS.self,
                amount: face.loseHp,
                nonlethal: true,
            },
            text: TEMPLATES.loseHpText,
        });
    }
    const keywordSuffix = formatKeywordSuffix(keywords);
    const cardId = `${idPrefix}${TOKENS.idSeparator}${seed}`;
    const nameRoll = Number.isInteger(input.nameRoll) && input.nameRoll > 0
        ? input.nameRoll
        : 0;
    const nameSeed = nameRoll
        ? `${cardId}${TOKENS.seedSeparator}${nameRoll}`
        : cardId;
    const computedName = applyNaming
        ? CardName(face, TUNING.defaultNamingIndex, scoring, nameSeed)
        : FillTemplate(TEMPLATES.fallbackName, {
            kindTitle: MAPS.kindTitleByKind[kind],
            seed,
        });
    const card = {
        id: cardId,
        name: computedName,
        ...(nameRoll
            ? { _nameRoll: nameRoll }
            : {}),
        class: cls,
        rarity,
        cost: face.sp,
        staminaCost: face.sp,
        manaCost: face.mp,
        costRule: TOKENS.fixed,
        type: kind,
        icon: MAPS.iconByKind[kind],
        keywords: [...keywords],
        effects: parts.map(part => part.effect),
        tags: [...face.tags],
        textTemplate: `${parts.map(part => part.text).join(TOKENS.space)}${keywordSuffix}`,
        ...(parts.length > 1
            ? {
                faceTemplate: parts
                    .slice(0, TUNING.maxFaceLines)
                    .map(part => part.face || part.text),
            }
            : {}),
        flavor: FillTemplate(TEMPLATES.flavor, {
            cp,
            rank: RankOf(cp, scoring),
        }),
        ...(face.magicShare
            ? { magicShare: face.magicShare }
            : {}),
        ...(stanceTrigger
            ? { stanceTrigger }
            : {}),
        ...(miss
            ? { _cpMiss: wanted }
            : {}),
        ...(kind === TOKENS.attack
            ? {
                damageSchool: MAPS.damageSchoolByCamp[camp],
                exposureBuildupPerHit: camp === TOKENS.spell && face.mp
                    ? spellExposureBuildup
                    : 0,
            }
            : {}),
    };
    return {
        card,
        cp: wanted,
        scored: cp,
        miss,
    };
}

function pickBatchValue(rand, value, pool)
{
    if (Array.isArray(value) && value.length)
    {
        return pickFrom(rand, value);
    }
    if (value != null && value !== TOKENS.empty && value !== TOKENS.auto)
    {
        return value;
    }
    return pickFrom(rand, pool);
}

function resolveBatchCamp({
    criteria,
    school,
    campPool,
    cls,
    rand,
})
{
    if (criteria.camp && criteria.camp !== TOKENS.auto)
    {
        return criteria.camp;
    }
    if (school && campPool.includes(TOKENS.spell))
    {
        return TOKENS.spell;
    }
    if (campPool.length === 1)
    {
        return campPool[0];
    }
    const spellChance = SPELL_LEANING_SET.has(cls)
        ? TUNING.batchSpellCasterChance
        : TUNING.batchSpellOtherChance;
    return rand() < spellChance
        ? TOKENS.spell
        : TOKENS.physical;
}

/**
 * Generates a deterministic batch of cards from criteria; omitted or 'auto' fields roll from seed.
 */
export function GenerateCardBatch(
    criteria = {},
    {
        scoring = shippedScoring,
        spellExposureBuildup = TUNING.defaultSpellExposureBuildup,
        allowedStances = null,
        stanceTags = null,
        allowedSchools = null,
        allowedCamps = null,
        allowedTypes = null,
        allowedTargeting = null,
        allowedKeywords = null,
        allowedEffects = null,
        allowedStatuses = null,
    } = {},
)
{
    const rawCount = Math.round(Number(criteria.count) || TUNING.defaultBatchCount);
    const count = Math.max(TUNING.minBatchCount, Math.min(TUNING.maxBatchCount, rawCount));
    const seedBase = criteria.seed ?? TUNING.defaultSeed;
    const rand = seededPrng(`${TOKENS.batchSeedTag}${TOKENS.seedSeparator}${seedBase}`);
    const cleanedPrefix = String(criteria.idPrefix || TOKENS.defaultIdPrefix)
        .replace(ID_SANITIZE_REGEX, TOKENS.empty);
    const idPrefix = cleanedPrefix || TOKENS.defaultIdPrefix;
    const applyNaming = criteria.applyNaming !== false;
    const aimMaxCp = criteria.aimMaxCp !== false;
    const schoolPool = Array.isArray(allowedSchools)
        ? allowedSchools.filter(school => school && school !== TOKENS.none)
        : GENERATOR_SCHOOLS;
    const campPool = Array.isArray(allowedCamps) && allowedCamps.length
        ? allowedCamps
        : LISTS.batchDefaultCamps;
    const typePool = Array.isArray(allowedTypes) && allowedTypes.length
        ? allowedTypes
        : LISTS.batchDefaultTypes;
    const allowArea = !Array.isArray(allowedTargeting) || allowedTargeting.includes(TOKENS.area);
    const keywordAllowSet = Array.isArray(allowedKeywords)
        ? new Set(allowedKeywords)
        : null;

    const maxSameName = Number.isFinite(Number(criteria.maxSameName))
        && Number(criteria.maxSameName) > 0
        ? Math.floor(Number(criteria.maxSameName))
        : 0;
    const avoidCostDuplicates = Boolean(criteria.avoidCostDuplicates);
    const nameCounts = new Map();
    const seenSignatures = new Set();
    for (const existing of criteria.existingCards || [])
    {
        const key = NormalizedCardName(existing?.name);
        if (key)
        {
            nameCounts.set(key, (nameCounts.get(key) || 0) + 1);
        }
        if (avoidCostDuplicates)
        {
            seenSignatures.add(CardMechanicalSignature(existing));
        }
    }

    const cards = [];
    let skippedDuplicates = 0;
    const maxAttempts = (maxSameName > 0 || avoidCostDuplicates)
        ? TUNING.batchDiversifyAttempts
        : 1;
    for (let index = 0; index < count; index++)
    {
        let acceptedCard = null;
        for (let attempt = 0; attempt < maxAttempts; attempt++)
        {
            const cls = pickBatchValue(rand, criteria.cls, GENERATOR_CLASSES);
            const rarity = pickBatchValue(rand, criteria.rarity, GENERATOR_RARITIES);
            const defaultRanks = MAPS.defaultRanksByRarity[rarity]
                || MAPS.defaultRanksByRarity.default;
            let rank;
            if (Number.isInteger(criteria.rank))
            {
                rank = criteria.rank;
            }
            else if (Array.isArray(criteria.rank) && criteria.rank.length)
            {
                rank = pickFrom(rand, criteria.rank);
            }
            else
            {
                rank = pickFrom(rand, defaultRanks);
            }
            const type = pickBatchValue(rand, criteria.type, typePool);
            let school = null;
            if (criteria.school && criteria.school !== TOKENS.auto)
            {
                school = Array.isArray(criteria.school)
                    ? pickFrom(rand, criteria.school)
                    : criteria.school;
            }
            else if (criteria.camp === TOKENS.spell && schoolPool.length)
            {
                school = pickFrom(rand, schoolPool);
            }
            const camp = resolveBatchCamp({
                criteria,
                school,
                campPool,
                cls,
                rand,
            });
            const resolvedSchool = camp === TOKENS.spell
                ? (school || (schoolPool.length ? pickFrom(rand, schoolPool) : null))
                : null;
            let stances = [];
            if (Array.isArray(criteria.stances) && criteria.stances.length)
            {
                stances = criteria.stances;
            }
            else if (criteria.stance && criteria.stance !== TOKENS.auto)
            {
                stances = [criteria.stance];
            }
            const effectCount = Number.isInteger(criteria.effectCount)
                ? criteria.effectCount
                : TUNING.minBatchEffectCount + rollIndex(rand, TUNING.batchEffectCountChoices);
            const targeting = criteria.targeting && criteria.targeting !== TOKENS.auto
                ? criteria.targeting
                : (allowArea && type === TOKENS.attack && rand() < TUNING.batchAreaChance
                    ? TOKENS.area
                    : TOKENS.single);
            const rawKeywords = Array.isArray(criteria.keywords)
                ? criteria.keywords
                : [];
            const keywords = keywordAllowSet
                ? rawKeywords.filter(keyword => keywordAllowSet.has(keyword))
                : rawKeywords;

            const itemSeed = attempt === 0
                ? `${seedBase}${TOKENS.batchIndexSeparator}${index + 1}`
                : `${seedBase}${TOKENS.batchIndexSeparator}${index + 1}${TOKENS.batchIndexSeparator}${TOKENS.diversifySeedPrefix}${attempt}`;
            const candidate = GenerateCard(
                {
                    rarity,
                    rank,
                    ...(Number.isFinite(criteria.combatPower)
                        ? { combatPower: criteria.combatPower }
                        : {}),
                    aimMaxCp,
                    cls,
                    camp,
                    type,
                    school: resolvedSchool,
                    stances,
                    effectCount,
                    targeting,
                    keywords,
                    ...(attempt > 0
                        ? { nameRoll: attempt }
                        : {}),
                    ...(Array.isArray(allowedEffects)
                        ? { allowedEffects }
                        : {}),
                    ...(Array.isArray(allowedStatuses)
                        ? { allowedStatuses }
                        : {}),
                    ...(Number.isInteger(criteria.sp)
                        ? { sp: criteria.sp }
                        : {}),
                    ...(Number.isInteger(criteria.mp)
                        ? { mp: criteria.mp }
                        : {}),
                    ...(criteria.enforceTierUnlocks
                        ? { enforceTierUnlocks: true }
                        : {}),
                    seed: itemSeed,
                },
                {
                    scoring,
                    spellExposureBuildup,
                    idPrefix,
                    applyNaming,
                    allowedStances,
                    stanceTags,
                    allowedSchools,
                },
            );
            const nameKey = NormalizedCardName(candidate.name);
            const nameBlocked = maxSameName > 0 && (nameCounts.get(nameKey) || 0) >= maxSameName;
            const signature = avoidCostDuplicates ? CardMechanicalSignature(candidate) : null;
            const costBlocked = avoidCostDuplicates && seenSignatures.has(signature);
            if (!nameBlocked && !costBlocked)
            {
                acceptedCard = candidate;
                if (nameKey)
                {
                    nameCounts.set(nameKey, (nameCounts.get(nameKey) || 0) + 1);
                }
                if (signature)
                {
                    seenSignatures.add(signature);
                }
                break;
            }
        }
        if (acceptedCard)
        {
            cards.push(acceptedCard);
        }
        else
        {
            skippedDuplicates++;
        }
    }

    return {
        cards,
        summary: {
            count: cards.length,
            seed: seedBase,
            ...(skippedDuplicates > 0
                ? { skippedDuplicates }
                : {}),
        },
    };
}
