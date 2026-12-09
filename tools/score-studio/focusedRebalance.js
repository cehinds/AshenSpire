// Pure focused editing: reuse the quota tuner's search without its drawbacks or shape changes.
// Reports always measure the result.
import { StaminaCostOf } from '../../src/model/chargedCost.js';
import { scoring as defaultScoring } from '../../src/content/generated/scoring.js';
import {
    TuneCardToTarget,
    TuneCardToTargetAsync,
    TuneItemToTarget,
} from '../../src/model/autoBalance.js';
import {
    GenerateCard,
    RankBand,
    RIDER_EFFECTS,
    GENERATOR_STANCES,
    SeededRandom,
} from '../../src/model/cardGenerator.js';
import { ScoreGeneratedItem } from '../../src/model/itemGenerator.js';
import { CardDefinitionToScoreFace } from '../../src/model/cardUpgradeCp.js';
import { ScoreCard, CombatPower, RankOf, CardName } from '../../src/model/combatPower.js';
import { NamingSeed } from '../../src/model/namingPools.js';
import {
    EffectiveTier,
    ZeroCostUnlocked,
    NumericCeilingAtTier,
    StatusUnlocked,
    StatusMinTier,
    StatusStackCapAtTier,
    ElementUnlocked,
    ElementMinTier,
    HybridUnlocked,
    UpgradeKindUnlocked,
} from '../../src/model/tierUnlocks.js';
import { RefreshSubclassCard, SubclassCardText } from '../../src/model/subclassCardGenerator.js';
import { constantFormulaValue } from '../../src/model/formulas.js';
import { ProjectCardMechanicalValues } from '../../src/model/cardMechanicalProjection.js';
import { StudioText } from './studioText.js';

export const FOCUSED_EFFECTS = RIDER_EFFECTS;
export const FOCUSED_STANCES = GENERATOR_STANCES;

const Op = Object.freeze(
    {
        damage: 'damage',
        block: 'block',
        poiseDamage: 'poiseDamage',
        draw: 'draw',
        heal: 'heal',
        removeStatus: 'removeStatus',
        restoreStamina: 'restoreStamina',
        restoreMana: 'restoreMana',
        moveEngagement: 'moveEngagement',
        applyStatus: 'applyStatus',
        grantCardCharge: 'grantCardCharge',
    },
);
// The effect op each preferred rider id stands for.
const RIDER_OPS = Object.freeze(
    {
        damage: Op.damage,
        block: Op.block,
        poise: Op.poiseDamage,
        draw: Op.draw,
        heal: Op.heal,
        cleanse: Op.removeStatus,
        restoreSp: Op.restoreStamina,
        restoreMp: Op.restoreMana,
        move: Op.moveEngagement,
    },
);
const TagPrefix = Object.freeze(
    {
        status: 'status:',
        school: 'school:',
        maneuver: 'maneuver:',
        upgradeKind: 'fx:',
    },
);
const SPELL_TAGS = Object.freeze(
    [
        'camp:spell',
        'source:spell',
        'maneuver:casting',
    ],
);
const Camp = Object.freeze(
    {
        spell: 'spell',
        physical: 'physical',
    },
);
const PHYSICAL_SCHOOL = 'physical';
const CardType = Object.freeze(
    {
        attack: 'attack',
        skill: 'skill',
    },
);
const OptionKind = Object.freeze(
    {
        effect: 'effect',
        status: 'status',
    },
);
const SELF_TARGET = 'self';
const DEFAULT_RARITY = 'common';
const KEEP_SETTING = 'keep';
const DEFAULT_SEED = 1;
const DEFAULT_REROLL = 0;
const SEED_SEPARATOR = '|';
const RIDER_SEED_SEPARATOR = ':';
const COST_MIN = 0;
const COST_MAX = 3;
const NO_COST = 0;
const EFFECT_COUNT_MIN = 1;
const EFFECT_COUNT_MAX = 4;
const MIN_MULTIPLIER = 1;
const DEFAULT_STACKS = 1;
const DEFAULT_REPEAT = 1;
const NO_SLOT = -1;
const PRIMARY_SLOT = 0;
const BASE_UPGRADE_COUNT = 0;
const COST_SETTINGS = Object.freeze(
    [
        'sp',
        'mp',
    ],
);
const FIXED_COSTS = Object.freeze(
    [
        Object.freeze(
            {
                setting: 'sp',
                costOf: StaminaCostOf,
            },
        ),
        Object.freeze(
            {
                setting: 'mp',
                costOf: card => card.manaCost ?? NO_COST,
            },
        ),
    ],
);
const CEILING_OPS = Object.freeze(
    [
        Op.damage,
        Op.block,
    ],
);
const GATED_KEYWORDS = Object.freeze(
    [
        'retain',
        'innate',
    ],
);
// Stances that are a self status; the others only change the card's maneuver tag.
const STATUS_STANCES = Object.freeze(
    [
        'counter',
        'evade',
        'prepared',
    ],
);
const NON_MANEUVER_STANCES = Object.freeze(
    [
        'evade',
        'prepared',
    ],
);
const EVADE_STANCE = 'evade';
const PROTECTED_OPS = Object.freeze(
    [
        Op.grantCardCharge,
        Op.removeStatus,
    ],
);
const SCALE_OPS = Object.freeze(
    [
        Op.damage,
        Op.block,
        Op.poiseDamage,
        Op.heal,
        Op.grantCardCharge,
        Op.applyStatus,
        Op.draw,
        Op.restoreMana,
        Op.restoreStamina,
    ],
);
const CHARGE_SCALE_FIELDS = Object.freeze(
    [
        'damage',
        'block',
        'heal',
        'break',
        'buildup',
        'manaDiscount',
    ],
);
const FORMULA_FIELDS = Object.freeze(
    [
        'amount',
        'stacks',
        'damage',
        'block',
        'buildup',
        'heal',
        'break',
    ],
);
const ScaleField = Object.freeze(
    {
        stacks: 'stacks',
        amount: 'amount',
    },
);
// A high rank and full costs stop the materializer dropping the requested rider.
const RiderGeneration = Object.freeze(
    {
        rank: 5,
        rarity: 'rare',
        fallbackClass: 'colorless',
        staminaCost: 3,
        spellManaCost: 3,
        martialManaCost: 0,
    },
);
const TuneLimits = Object.freeze(
    {
        magnitudeMax: 240,
        searchBudget: 320,
        maxManaCost: 3,
        candidateBiasScale: 3,
    },
);
const PRIVATE_FIELD_PREFIX = '_';
const SUBCLASS_ID_PREFIX = 'subclass.';
const UPGRADE_NAME_SUFFIX = '+';
const AUTO_NAME_FLAG = '_autoName';
// The reroll count Auto-name keeps, so a rebalance names a card with the same pool pick.
const NAME_ROLL_FIELD = '_nameRoll';
const ABORT_ERROR_NAME = 'AbortError';
const UNDEFINED_REMOVE_PATTERN = /Remove \{undefined\} ([\w-]+)/g;
const UNDEFINED_REMOVE_REPLACEMENT = 'Remove $1';
const CAMEL_BOUNDARY = /([a-z])([A-Z])/g;
const CAMEL_BOUNDARY_REPLACEMENT = '$1 $2';

function cloneValue(value)
{
    return structuredClone(value);
}

function isFiniteNumber(value)
{
    return typeof value === 'number' && Number.isFinite(value);
}

function uniqueValues(values)
{
    const list = Array.isArray(values)
        ? values
        : [];
    return [...new Set(list)];
}

// Seed parts read exactly as they would inside a template literal.
function seedText(parts, separator)
{
    return parts.map(String).join(separator);
}

function titleCase(word)
{
    return word[0].toUpperCase() + word.slice(1);
}

function safeText(card)
{
    const text = SubclassCardText(card.effects || [], card.keywords || []);
    return text.replace(UNDEFINED_REMOVE_PATTERN, UNDEFINED_REMOVE_REPLACEMENT);
}

function isSpellCard(card)
{
    if (card.camp === Camp.spell)
    {
        return true;
    }
    if (card.tags?.some(tag => SPELL_TAGS.includes(tag)))
    {
        return true;
    }
    return card.damageSchool && card.damageSchool !== PHYSICAL_SCHOOL;
}

function statusOf(id)
{
    const isStatusId = typeof id === 'string' && id.startsWith(TagPrefix.status);
    return isStatusId
        ? id.slice(TagPrefix.status.length)
        : null;
}

function matchesPreference(effect, id)
{
    const status = statusOf(id);
    return status
        ? effect.op === Op.applyStatus && effect.status === status
        : effect.op === RIDER_OPS[id];
}

function schoolOf(tag)
{
    return tag.slice(TagPrefix.school.length);
}

function isRequestedRarity(rarity)
{
    return rarity && rarity !== KEEP_SETTING;
}

function scoreFace(
    card,
    scoring,
    faceOf,
)
{
    return faceOf
        ? faceOf(card)
        : CardDefinitionToScoreFace(card, { scoring });
}

function outsideCostRange(value)
{
    return !Number.isInteger(value) || value < COST_MIN || value > COST_MAX;
}

function outsideEffectCountRange(value)
{
    return !Number.isInteger(value) || value < EFFECT_COUNT_MIN || value > EFFECT_COUNT_MAX;
}

function hasSelfStatus(card, status)
{
    return card.effects.some(effect =>
        effect.op === Op.applyStatus && effect.status === status && effect.target === SELF_TARGET
    );
}

function measuredRankText(metrics, context)
{
    return StudioText(
        'rebalance.report.measuredRank',
        {
            measured: metrics.rank,
            requested: context.rank,
        },
    );
}

function measuredCpText(metrics, settings)
{
    return StudioText(
        'rebalance.report.measuredCp',
        {
            measured: metrics.cp,
            requested: settings.targetCp,
        },
    );
}

function effectOption(id, labels)
{
    return {
        id,
        label: labels[id] || titleCase(id),
        kind: OptionKind.effect,
    };
}

function statusOption(id, scoring)
{
    const spacedId = id.replace(CAMEL_BOUNDARY, CAMEL_BOUNDARY_REPLACEMENT);
    return {
        id: `${TagPrefix.status}${id}`,
        label: scoring.statuses[id].label || titleCase(spacedId),
        kind: OptionKind.status,
    };
}

// The status a gate checks for this effect, or null when it applies none.
function gatedStatusOf(effect)
{
    if (effect.op === Op.applyStatus)
    {
        return effect.status;
    }
    if (effect.op === Op.grantCardCharge)
    {
        return effect.buildupStatus;
    }
    return null;
}

function gatedEffects(card)
{
    const variantEffects = (card.effectVariants || []).flatMap(variant => variant.effects);
    return [
        ...(card.effects || []),
        ...(card.onTurnEndInHand || []),
        ...variantEffects,
    ];
}

function schoolGates(
    card,
    tier,
    scoring,
)
{
    const reasons = [];
    const schools = (card.tags || []).filter(tag => tag.startsWith(TagPrefix.school)).map(schoolOf);
    for (const school of schools)
    {
        const minimum = ElementMinTier(school, scoring);
        const locked = tier < minimum;
        if (!locked)
        {
            continue;
        }
        reasons.push(StudioText(
            'rebalance.gates.school',
            {
                school: titleCase(school),
                minimum,
                tier,
            },
        ));
    }
    return reasons;
}

function statusGates(
    card,
    tier,
    scoring,
)
{
    const reasons = [];
    for (const effect of gatedEffects(card))
    {
        const status = gatedStatusOf(effect);
        const locked = status && tier < StatusMinTier(status, scoring);
        if (!locked)
        {
            continue;
        }
        reasons.push(StudioText(
            'rebalance.gates.status',
            {
                status: titleCase(status),
                minimum: StatusMinTier(status, scoring),
                tier,
            },
        ));
    }
    return reasons;
}

function requestedMechanicGates(
    card,
    rank,
    scoring,
)
{
    const tier = EffectiveTier(
        rank,
        card.rarity,
        scoring,
    );
    const reasons = [
        ...schoolGates(
            card,
            tier,
            scoring,
        ),
        ...statusGates(
            card,
            tier,
            scoring,
        ),
    ];
    if (card.magicShare > 0 && !HybridUnlocked(tier, scoring))
    {
        reasons.push(StudioText('rebalance.gates.hybrid', { tier }));
    }
    return uniqueValues(reasons);
}

function settingErrors(
    settings,
    rank,
    rarity,
    scoring,
)
{
    const errors = [];
    if (rank < 0 || rank > scoring.rank.maxRank)
    {
        errors.push(StudioText(
            'rebalance.settings.rankRange',
            {
                rank,
                maxRank: scoring.rank.maxRank,
            },
        ));
    }
    if (!(rarity in scoring.rarity.discount))
    {
        errors.push(StudioText('rebalance.settings.unknownRarity', { rarity }));
    }
    for (const key of COST_SETTINGS)
    {
        if (settings[key] != null && outsideCostRange(settings[key]))
        {
            errors.push(StudioText('rebalance.settings.costRange', { cost: key.toUpperCase() }));
        }
    }
    if (settings.effectCount != null && outsideEffectCountRange(settings.effectCount))
    {
        errors.push(StudioText('rebalance.settings.effectCountRange'));
    }
    if (settings.targetCp != null && !isFiniteNumber(settings.targetCp))
    {
        errors.push(StudioText('rebalance.settings.cpNotFinite'));
    }
    return errors;
}

// Rerolls explore a rank's real CP band; an explicit CP remains fixed.
function targetCpFor(
    settings,
    band,
    random,
    metrics,
)
{
    if (isFiniteNumber(settings.targetCp))
    {
        return settings.targetCp;
    }
    if (settings.reroll > 0)
    {
        return band.min + Math.floor(random() * (band.max - band.min + 1));
    }
    if (Number.isInteger(settings.targetRank))
    {
        return band.max;
    }
    return metrics.cp;
}

function entryRandom(entry, settings)
{
    const seedParts = [
        settings.seed ?? DEFAULT_SEED,
        entry.id || entry.key,
        settings.reroll ?? DEFAULT_REROLL,
    ];
    return SeededRandom(seedText(seedParts, SEED_SEPARATOR));
}

function settingsFor(
    entry,
    settings,
    metrics,
    scoring,
)
{
    const rank = Number.isInteger(settings.targetRank)
        ? settings.targetRank
        : metrics.rank;
    const rarity = isRequestedRarity(settings.targetRarity)
        ? settings.targetRarity
        : entry.rarity || DEFAULT_RARITY;
    const errors = settingErrors(
        settings,
        rank,
        rarity,
        scoring,
    );
    const band = errors.length
        ? { min: metrics.cp, max: metrics.cp }
        : RankBand(rank, scoring);
    const random = entryRandom(entry, settings);
    const targetCp = targetCpFor(
        settings,
        band,
        random,
        metrics,
    );
    return {
        rank,
        rarity,
        band,
        targetCp,
        errors,
        rand: random,
    };
}

function costErrors(
    card,
    tier,
    scoring,
)
{
    const errors = [];
    const staminaCost = Number(StaminaCostOf(card) ?? NO_COST);
    const manaCost = Number(card.manaCost ?? NO_COST);
    if (outsideCostRange(staminaCost) || outsideCostRange(manaCost))
    {
        errors.push(StudioText('rebalance.constraints.costs'));
    }
    const zeroCost = staminaCost === NO_COST && manaCost === NO_COST;
    if (zeroCost && !ZeroCostUnlocked(tier, scoring))
    {
        errors.push(StudioText('rebalance.constraints.zeroCost', { tier }));
    }
    if (!isSpellCard(card) && manaCost > NO_COST)
    {
        errors.push(StudioText('rebalance.constraints.martialMana'));
    }
    return errors;
}

// A proven upper bound for an authored value: a constant, an explicit max, or Infinity.
// Actor-dependent formulas cannot be certified against a static tier ceiling.
function upperBound(value)
{
    if (value === undefined)
    {
        return 0;
    }
    const constant = constantFormulaValue(value);
    if (isFiniteNumber(constant))
    {
        return Math.max(0, constant);
    }
    return isFiniteNumber(value?.max)
        ? Math.max(0, value.max)
        : Infinity;
}

function payloadsOf(card)
{
    const endOfTurn = card.onTurnEndInHand || [];
    const variantPayloads = (card.effectVariants || []).map(variant => [
        ...variant.effects,
        ...endOfTurn,
    ]);
    return [
        [
            ...(card.effects || []),
            ...endOfTurn,
        ],
        ...variantPayloads,
    ];
}

function hitsOf(effect)
{
    return effect.op === Op.damage
        ? Math.max(MIN_MULTIPLIER, effect.hits || MIN_MULTIPLIER)
        : MIN_MULTIPLIER;
}

function addEffectTotals(totals, effect)
{
    if (effect.op in totals)
    {
        const repeat = Math.max(MIN_MULTIPLIER, upperBound(effect.repeat ?? DEFAULT_REPEAT));
        totals[effect.op] += upperBound(effect.amount) * hitsOf(effect) * repeat;
    }
    if (effect.op !== Op.grantCardCharge)
    {
        return;
    }
    for (const op of CEILING_OPS)
    {
        totals[op] += upperBound(effect[op]);
    }
}

function statusLocked(
    effect,
    tier,
    scoring,
)
{
    if (effect.op !== Op.applyStatus)
    {
        return false;
    }
    if (
        !StatusUnlocked(
            effect.status,
            tier,
            scoring,
        )
    )
    {
        return true;
    }
    const stackCap = StatusStackCapAtTier(
        effect.status,
        tier,
        scoring,
    );
    return upperBound(effect.stacks ?? DEFAULT_STACKS) > stackCap;
}

function chargeOverCap(
    effect,
    tier,
    scoring,
)
{
    if (effect.op !== Op.grantCardCharge || !effect.buildupStatus)
    {
        return false;
    }
    const stackCap = StatusStackCapAtTier(
        effect.buildupStatus,
        tier,
        scoring,
    );
    return upperBound(effect.buildup) > stackCap;
}

function effectGateErrors(
    effect,
    tier,
    scoring,
)
{
    const errors = [];
    if (
        statusLocked(
            effect,
            tier,
            scoring,
        )
    )
    {
        errors.push(StudioText(
            'rebalance.constraints.statusLocked',
            {
                status: effect.status,
                tier,
            },
        ));
    }
    if (
        chargeOverCap(
            effect,
            tier,
            scoring,
        )
    )
    {
        errors.push(StudioText(
            'rebalance.constraints.chargeCap',
            { status: effect.buildupStatus },
        ));
    }
    return errors;
}

function ceilingErrors(
    totals,
    tier,
    scoring,
)
{
    const errors = [];
    for (const op of CEILING_OPS)
    {
        const ceiling = NumericCeilingAtTier(
            op,
            tier,
            scoring,
        );
        const overCeiling = totals[op] > ceiling;
        if (!overCeiling)
        {
            continue;
        }
        const dynamic = Number.isFinite(totals[op])
            ? ''
            : StudioText('rebalance.constraints.ceilingDynamic');
        errors.push(StudioText(
            'rebalance.constraints.ceiling',
            {
                op,
                tier,
                dynamic,
            },
        ));
    }
    return errors;
}

function payloadErrors(
    effects,
    tier,
    scoring,
)
{
    const errors = [];
    const totals = {
        damage: 0,
        block: 0,
    };
    for (const effect of effects)
    {
        addEffectTotals(totals, effect);
        errors.push(...effectGateErrors(
            effect,
            tier,
            scoring,
        ));
    }
    errors.push(...ceilingErrors(
        totals,
        tier,
        scoring,
    ));
    return errors;
}

function allPayloadErrors(
    card,
    tier,
    scoring,
)
{
    return payloadsOf(card).flatMap(effects =>
        payloadErrors(
            effects,
            tier,
            scoring,
        )
    );
}

function lockedText(name, tier)
{
    return StudioText(
        'rebalance.constraints.locked',
        {
            name,
            tier,
        },
    );
}

function schoolTagErrors(
    card,
    tier,
    scoring,
)
{
    return (card.tags || [])
        .filter(tag =>
            tag.startsWith(TagPrefix.school) && !ElementUnlocked(
                schoolOf(tag),
                tier,
                scoring,
            )
        )
        .map(tag => lockedText(tag, tier));
}

function hybridErrors(
    card,
    tier,
    scoring,
)
{
    return card.magicShare > 0 && !HybridUnlocked(tier, scoring)
        ? [StudioText('rebalance.constraints.hybridLocked', { tier })]
        : [];
}

function keywordErrors(
    card,
    tier,
    scoring,
)
{
    return (card.keywords || [])
        .filter(keyword =>
            GATED_KEYWORDS.includes(keyword) && !UpgradeKindUnlocked(
                `${TagPrefix.upgradeKind}${keyword}`,
                tier,
                scoring,
            )
        )
        .map(keyword => lockedText(keyword, tier));
}

function preferredRider(
    card,
    id,
    seed,
    scoring,
)
{
    // Generate the portable rider, then compose it with this card's authored primary.
    const spellCard = isSpellCard(card);
    const request = {
        rank: Math.min(RiderGeneration.rank, scoring.rank.maxRank),
        rarity: RiderGeneration.rarity,
        cls: card.class || RiderGeneration.fallbackClass,
        camp: spellCard
            ? Camp.spell
            : Camp.physical,
        type: card.type === CardType.attack
            ? CardType.attack
            : CardType.skill,
        seed,
        riders: [id],
        sp: RiderGeneration.staminaCost,
        mp: spellCard
            ? RiderGeneration.spellManaCost
            : RiderGeneration.martialManaCost,
    };
    const generated = GenerateCard(request, { scoring, applyNaming: false });
    return generated.effects.find((effect, index) =>
        index > PRIMARY_SLOT && matchesPreference(effect, id)
    );
}

function riderSeed(settings, id)
{
    const parts = [
        settings.seed ?? DEFAULT_SEED,
        settings.reroll ?? DEFAULT_REROLL,
        id,
    ];
    return seedText(parts, RIDER_SEED_SEPARATOR);
}

function preferredEffectProblem(
    id,
    requestedTier,
    scoring,
)
{
    const status = statusOf(id);
    const knownStatus = status && Object.hasOwn(scoring.statuses || {}, status);
    if (!RIDER_EFFECTS.includes(id) && !knownStatus)
    {
        return { error: StudioText('rebalance.shape.unsupportedEffect', { id }) };
    }
    if (
        status && !StatusUnlocked(
            status,
            requestedTier,
            scoring,
        )
    )
    {
        const tokens = {
            status: titleCase(status),
            minimum: StatusMinTier(status, scoring),
            tier: requestedTier,
        };
        return { warning: StudioText('rebalance.shape.excludedStatus', tokens) };
    }
    return null;
}

function eligibleEffects(effects, shape)
{
    const eligible = [];
    for (const id of effects)
    {
        const problem = preferredEffectProblem(
            id,
            shape.requestedTier,
            shape.scoring,
        );
        if (problem?.error)
        {
            shape.errors.push(problem.error);
            continue;
        }
        if (problem?.warning)
        {
            shape.warnings.push(problem.warning);
            continue;
        }
        eligible.push(id);
    }
    if (effects.length && !eligible.length && !shape.errors.length)
    {
        shape.errors.push(StudioText('rebalance.shape.noUnlockedEffect'));
    }
    return eligible;
}

function checkStances(stances, errors, allowedStances = null)
{
    const allowed = Array.isArray(allowedStances) && allowedStances.length
        ? allowedStances
        : GENERATOR_STANCES;
    for (const id of stances)
    {
        if (!allowed.includes(id))
        {
            errors.push(StudioText('rebalance.shape.unsupportedStance', { id }));
        }
    }
}

// The primary slot, and unchanged conditional or protected slots, keep their effect.
function isReserved(
    shape,
    effect,
    index,
)
{
    if (index === PRIMARY_SLOT)
    {
        return true;
    }
    return !shape.countChanged && (effect.if || PROTECTED_OPS.includes(effect.op));
}

function hasFreeSlot(shape)
{
    const card = shape.card;
    if (card.effects.length < shape.targetCount)
    {
        return true;
    }
    return card.effects.some((effect, index) =>
        !isReserved(
            shape,
            effect,
            index,
        )
    );
}

function stanceFits(shape, stance)
{
    if (!STATUS_STANCES.includes(stance))
    {
        return true;
    }
    const unlocked = StatusUnlocked(
        stance,
        shape.requestedTier,
        shape.scoring,
    );
    return unlocked && (hasSelfStatus(shape.card, stance) || hasFreeSlot(shape));
}

function pickRandom(list, random)
{
    return list[Math.floor(random() * list.length)];
}

function takeRandom(list, random)
{
    return list.splice(Math.floor(random() * list.length), 1)[0];
}

function selectStances(
    stances,
    shape,
    random,
)
{
    const stancePool = stances.filter(stance => stanceFits(shape, stance));
    const selected = stancePool.length
        ? [pickRandom(stancePool, random)]
        : [];
    if (stances.length && !stancePool.length)
    {
        shape.warnings.push(StudioText('rebalance.shape.noStanceFits'));
    }
    else if (stances.length > 1)
    {
        shape.warnings.push(StudioText(
            'rebalance.shape.stanceSelected',
            {
                stance: selected[0],
                count: stances.length,
            },
        ));
    }
    return selected;
}

function nextSlot(shape)
{
    const card = shape.card;
    const index = card.effects.findIndex((effect, slot) =>
        !isReserved(
            shape,
            effect,
            slot,
        )
        && !shape.used.has(slot)
        && !shape.selectedStances.includes(effect.status)
    );
    if (index >= 0)
    {
        return index;
    }
    return card.effects.length < shape.targetCount
        ? card.effects.length
        : NO_SLOT;
}

function placeEffect(
    shape,
    effect,
    index,
)
{
    if (!effect)
    {
        shape.errors.push(StudioText('rebalance.shape.riderFailed'));
        return;
    }
    shape.card.effects[index] = cloneValue(effect);
    shape.used.add(index);
    shape.changed = true;
}

function stanceEffect(stance)
{
    return {
        op: Op.applyStatus,
        target: SELF_TARGET,
        status: stance,
        stacks: DEFAULT_STACKS,
    };
}

function placeStances(shape)
{
    for (const stance of shape.selectedStances)
    {
        if (!STATUS_STANCES.includes(stance) || hasSelfStatus(shape.card, stance))
        {
            continue;
        }
        const index = nextSlot(shape);
        if (index < 0)
        {
            shape.errors.push(StudioText('rebalance.shape.noStanceSlot'));
            continue;
        }
        placeEffect(
            shape,
            stanceEffect(stance),
            index,
        );
    }
}

function cappedRider(shape, id)
{
    const effect = preferredRider(
        shape.card,
        id,
        riderSeed(shape.settings, id),
        shape.scoring,
    );
    if (effect?.op !== Op.applyStatus)
    {
        return effect;
    }
    const stackCap = StatusStackCapAtTier(
        effect.status,
        shape.requestedTier,
        shape.scoring,
    );
    effect.stacks = Math.min(effect.stacks, stackCap);
    return effect;
}

function placePreferredEffects(shape, eligible)
{
    const palette = eligible.filter(id =>
        !shape.card.effects.some((effect, index) =>
            isReserved(
                shape,
                effect,
                index,
            ) && matchesPreference(effect, id)
        )
    );
    let selected = 0;
    while (palette.length)
    {
        const index = nextSlot(shape);
        if (index < 0)
        {
            break;
        }
        const id = takeRandom(palette, shape.random);
        placeEffect(
            shape,
            cappedRider(shape, id),
            index,
        );
        selected++;
    }
    if (!eligible.length || selected >= eligible.length)
    {
        return;
    }
    shape.warnings.push(StudioText(
        'rebalance.shape.effectsUsed',
        {
            selected,
            count: eligible.length,
        },
    ));
}

function applyStanceTags(shape)
{
    const card = shape.card;
    const maneuver = shape.selectedStances.find(stance => !NON_MANEUVER_STANCES.includes(stance));
    if (maneuver)
    {
        const otherTags = (card.tags || []).filter(tag => !tag.startsWith(TagPrefix.maneuver));
        const hasMappedTag = Boolean(shape.stanceTags && Object.hasOwn(shape.stanceTags, maneuver));
        const mappedTag = hasMappedTag
            ? shape.stanceTags[maneuver]
            : `${TagPrefix.maneuver}${maneuver}`;
        card.tags = mappedTag
            ? [
                ...otherTags,
                mappedTag,
            ]
            : otherTags;
        shape.changed = true;
    }
    if (shape.selectedStances.includes(EVADE_STANCE))
    {
        card.stanceTrigger = { stance: EVADE_STANCE };
        shape.changed = true;
    }
    else if (card.stanceTrigger?.stance === EVADE_STANCE)
    {
        delete card.stanceTrigger;
        shape.changed = true;
    }
}

function fillEffectCount(shape)
{
    const card = shape.card;
    const pool = RIDER_EFFECTS.filter(id =>
        !card.effects.some(effect => effect.op === RIDER_OPS[id])
    );
    while (card.effects.length < shape.targetCount && pool.length)
    {
        const id = takeRandom(pool, shape.random);
        const rider = preferredRider(
            card,
            id,
            riderSeed(shape.settings, id),
            shape.scoring,
        );
        placeEffect(
            shape,
            rider,
            card.effects.length,
        );
    }
}

function trimEffects(shape)
{
    const card = shape.card;
    if (shape.targetCount < card.effects.length)
    {
        card.effects = card.effects.slice(0, shape.targetCount);
        shape.changed = true;
    }
}

function createShape(
    card,
    settings,
    context,
    run,
)
{
    const originalCount = card.effects.length;
    const targetCount = settings.effectCount ?? originalCount;
    return {
        card,
        settings,
        scoring: run.scoring,
        errors: run.errors,
        warnings: run.warnings,
        random: context.rand,
        requestedTier: EffectiveTier(
            context.rank,
            context.rarity,
            run.scoring,
        ),
        targetCount,
        countChanged: targetCount !== originalCount,
        changed: false,
        used: new Set(),
        selectedStances: [],
        allowedStances: run.allowedStances,
        stanceTags: run.stanceTags,
    };
}

// Applies the preferred effects, stances and effect count; returns whether the shape changed.
function preferredShape(
    card,
    settings,
    context,
    run,
)
{
    const effects = uniqueValues(settings.preferredEffects);
    const stances = uniqueValues(settings.preferredStances);
    const shape = createShape(
        card,
        settings,
        context,
        run,
    );
    const eligible = eligibleEffects(effects, shape);
    checkStances(stances, shape.errors, shape.allowedStances);
    if (shape.errors.length)
    {
        return false;
    }
    trimEffects(shape);
    shape.selectedStances = selectStances(
        stances,
        shape,
        shape.random,
    );
    placeStances(shape);
    placePreferredEffects(shape, eligible);
    if (shape.selectedStances.length)
    {
        applyStanceTags(shape);
    }
    fillEffectCount(shape);
    return shape.changed;
}

function scaleFieldOf(effect)
{
    if (effect.op === Op.grantCardCharge)
    {
        return CHARGE_SCALE_FIELDS.find(field => isFiniteNumber(effect[field]));
    }
    return effect.op === Op.applyStatus
        ? ScaleField.stacks
        : ScaleField.amount;
}

function isScalable(effect, op)
{
    if (effect.op !== op)
    {
        return false;
    }
    const numeric = isFiniteNumber(effect.amount) || isFiniteNumber(effect.stacks);
    return numeric || op === Op.grantCardCharge;
}

// Keep the entire payload and condition; tune one existing numeric field.
function scaleChoice(card)
{
    for (const op of SCALE_OPS)
    {
        const index = card.effects.findIndex(effect => isScalable(effect, op));
        if (index < 0)
        {
            continue;
        }
        const field = scaleFieldOf(card.effects[index]);
        if (field)
        {
            return { index, field };
        }
    }
    return null;
}

function hasRequestedChange(settings)
{
    const requests = [
        Number.isInteger(settings.targetRank),
        isRequestedRarity(settings.targetRarity),
        settings.targetCp != null,
        settings.effectCount != null,
        settings.sp != null,
        settings.mp != null,
        settings.preferredEffects?.length,
        settings.preferredStances?.length,
        settings.reroll > 0,
    ];
    return requests.some(Boolean);
}

function candidateBiasFor(settings)
{
    if (!(settings.reroll > 0))
    {
        return null;
    }
    return candidate =>
    {
        const parts = [
            settings.seed ?? DEFAULT_SEED,
            settings.reroll,
            JSON.stringify(candidate.effects),
            candidate.staminaCost,
            candidate.manaCost,
        ];
        return SeededRandom(seedText(parts, SEED_SEPARATOR))() * TuneLimits.candidateBiasScale;
    };
}

function constraintsPass(
    candidate,
    rank,
    scoring,
)
{
    return !FocusedCardConstraints(
        candidate,
        { rank },
        scoring,
    ).length;
}

function searchRules(context, scoring)
{
    return {
        searchAllowed: candidate =>
            constraintsPass(
                candidate,
                context.rank,
                scoring,
            ),
        candidateAllowed: (candidate, score) =>
            constraintsPass(
                candidate,
                score.rank,
                scoring,
            ),
    };
}

function tuneOptionsFor(
    card,
    settings,
    context,
    run,
)
{
    const scoring = run.scoring;
    return {
        targetRank: context.rank,
        targetRarity: context.rarity,
        targetCp: context.targetCp,
        fixedSp: settings.sp,
        fixedMp: settings.mp,
        scoring,
        faceOf: candidate =>
            scoreFace(
                candidate,
                scoring,
                run.faceOf,
            ),
        scaleField: scaleChoice(card),
        magnitudeMax: TuneLimits.magnitudeMax,
        searchBudget: TuneLimits.searchBudget,
        maxManaCost: TuneLimits.maxManaCost,
        coarseCostSearch: true,
        candidateBias: candidateBiasFor(settings),
        allowExtraEffects: false,
        allowHpDrawback: false,
        ...searchRules(context, scoring),
    };
}

function regenerateText(card, errors)
{
    try
    {
        card.textTemplate = safeText(card);
        delete card.faceTemplate;
    }
    catch
    {
        errors.push(StudioText('rebalance.report.textUnsafe'));
    }
}

function alignUpgradeEffect(
    upgradeEffect,
    cardEffect,
    originalEffect,
)
{
    for (const [key, value] of Object.entries(cardEffect || {}))
    {
        const numeric = isFiniteNumber(value) && isFiniteNumber(originalEffect[key]);
        if (numeric && isFiniteNumber(upgradeEffect[key]))
        {
            upgradeEffect[key] += value - originalEffect[key];
        }
    }
}

// Keep authored upgrade deltas aligned when only a base number changes.
function alignUpgrade(original, card)
{
    card.upgrade = cloneValue(original.upgrade);
    const originalEffects = original.effects || [];
    for (let index = 0; index < originalEffects.length; index++)
    {
        const upgradeEffect = card.upgrade.effects[index];
        if (upgradeEffect?.op !== originalEffects[index].op)
        {
            continue;
        }
        alignUpgradeEffect(
            upgradeEffect,
            card.effects[index],
            originalEffects[index],
        );
    }
}

function finishTunedCard(
    original,
    tuned,
    shapeChanged,
    run,
)
{
    const card = tuned.card;
    if (!tuned.legalCandidate)
    {
        run.errors.push(StudioText('rebalance.report.noLegalCandidate'));
    }
    if (shapeChanged)
    {
        regenerateText(card, run.errors);
    }
    if (original.id?.startsWith(SUBCLASS_ID_PREFIX))
    {
        return RefreshSubclassCard(card, { scoring: run.scoring, rebuildText: true });
    }
    if (original.upgrade?.effects && !shapeChanged)
    {
        alignUpgrade(original, card);
    }
    else if (original.upgrade?.effects && shapeChanged)
    {
        run.warnings.push(StudioText('rebalance.report.upgradePreserved'));
    }
    return card;
}

// Sets the requested rarity and shape, then adds the gates that numbers cannot solve.
function shapeBase(
    base,
    settings,
    context,
    run,
)
{
    base.rarity = context.rarity;
    const shapeChanged = preferredShape(
        base,
        settings,
        context,
        run,
    );
    // School and status gates cannot be solved by changing numbers or costs.
    // Stop before running hundreds of combat previews for an impossible tier.
    run.errors.push(...requestedMechanicGates(
        base,
        context.rank,
        run.scoring,
    ));
    return shapeChanged;
}

function* tunedCard(
    original,
    base,
    settings,
    context,
    run,
)
{
    const shapeChanged = shapeBase(
        base,
        settings,
        context,
        run,
    );
    if (run.errors.length)
    {
        return base;
    }
    const tuned = yield {
        card: base,
        options: tuneOptionsFor(
            base,
            settings,
            context,
            run,
        ),
    };
    return finishTunedCard(
        original,
        tuned,
        shapeChanged,
        run,
    );
}

function hasFormulaValue(card)
{
    return (card.effects || []).some(effect =>
        FORMULA_FIELDS.some(field => effect[field] && typeof effect[field] === 'object')
    );
}

function finishCard(
    card,
    original,
    settings,
    run,
)
{
    if (hasFormulaValue(card))
    {
        run.warnings.push(StudioText('rebalance.report.formulaProjection'));
    }
    if (!settings.generateNames || run.errors.length)
    {
        card.name = original.name;
        return;
    }
    card.name = CardName(
        scoreFace(
            card,
            run.scoring,
            run.faceOf,
        ),
        BASE_UPGRADE_COUNT,
        run.scoring,
        NamingSeed(card.id, card[NAME_ROLL_FIELD]),
    );
    card[AUTO_NAME_FLAG] = true;
    if (card.upgrade?.name)
    {
        card.upgrade.name = `${card.name}${UPGRADE_NAME_SUFFIX}`;
    }
}

function fixedCostErrors(card, settings)
{
    const errors = [];
    for (
        const {
            setting,
            costOf,
        } of FIXED_COSTS
    )
    {
        const measured = Number(costOf(card));
        if (settings[setting] != null && measured !== settings[setting])
        {
            errors.push(StudioText('rebalance.report.fixedCost', { cost: setting.toUpperCase() }));
        }
    }
    return errors;
}

function measuredErrors(
    card,
    metrics,
    settings,
    context,
)
{
    const errors = [];
    if (metrics.rank !== context.rank)
    {
        errors.push(measuredRankText(metrics, context));
    }
    if (isFiniteNumber(settings.targetCp) && metrics.cp !== settings.targetCp)
    {
        errors.push(measuredCpText(metrics, settings));
    }
    const effectCount = card.effects?.length;
    if (settings.effectCount != null && effectCount !== settings.effectCount)
    {
        const tokens = {
            measured: effectCount || 0,
            requested: settings.effectCount,
        };
        errors.push(StudioText('rebalance.report.measuredEffects', tokens));
    }
    return [
        ...errors,
        ...fixedCostErrors(card, settings),
    ];
}

function warnClosestCp(
    metrics,
    settings,
    context,
    warnings,
)
{
    if (metrics.cp === context.targetCp || isFiniteNumber(settings.targetCp))
    {
        return;
    }
    const tokens = {
        cp: metrics.cp,
        target: context.targetCp,
    };
    warnings.push(StudioText('rebalance.report.closestCp', tokens));
}

// Measures the finished card and records every error and warning the measure finds.
function checkCard(
    card,
    settings,
    context,
    run,
)
{
    const errors = run.errors;
    const metrics = FocusedCardMetrics(card, { scoring: run.scoring, faceOf: run.faceOf });
    errors.push(...FocusedCardConstraints(
        card,
        metrics,
        run.scoring,
    ));
    errors.push(...measuredErrors(
        card,
        metrics,
        settings,
        context,
    ));
    warnClosestCp(
        metrics,
        settings,
        context,
        run.warnings,
    );
    return metrics;
}

function cardReport(
    original,
    card,
    settings,
    context,
    run,
)
{
    const errors = run.errors;
    const metrics = checkCard(
        card,
        settings,
        context,
        run,
    );
    if (errors.length)
    {
        errors.push(...requestedMechanicGates(
            card,
            context.rank,
            run.scoring,
        ));
    }
    return {
        card,
        metrics,
        changes: FocusedChanges(original, card),
        warnings: run.warnings,
        feasible: !errors.length,
        constraintErrors: uniqueValues(errors),
    };
}

// Measures the original and reads its settings; the run collects errors and warnings.
function startCardRun(
    original,
    settings,
    scoring,
    faceOf,
    allowedStances = null,
    stanceTags = null,
)
{
    const before = FocusedCardMetrics(original, { scoring, faceOf });
    const context = settingsFor(
        original,
        settings,
        before,
        scoring,
    );
    const run = {
        scoring,
        faceOf,
        allowedStances,
        stanceTags,
        errors: context.errors,
        warnings: [],
    };
    return { context, run };
}

// Both entry points share preparation, candidate order and final reports.
function* rebalanceCardFlow(
    original,
    settings = {},
    { scoring = defaultScoring, faceOf, allowedStances = null, stanceTags = null } = {},
)
{
    const { context, run } = startCardRun(
        original,
        settings,
        scoring,
        faceOf,
        allowedStances,
        stanceTags,
    );
    let card = cloneValue(original);
    if (!run.errors.length && hasRequestedChange(settings))
    {
        card = yield* tunedCard(
            original,
            card,
            settings,
            context,
            run,
        );
    }
    finishCard(
        card,
        original,
        settings,
        run,
    );
    return cardReport(
        original,
        card,
        settings,
        context,
        run,
    );
}

function cancelledError()
{
    const error = new Error(StudioText('rebalance.session.cancelled'));
    error.name = ABORT_ERROR_NAME;
    return error;
}

function hasItemRequest(settings)
{
    const rankRequested = settings.targetRank !== KEEP_SETTING
        && Number.isInteger(settings.targetRank);
    const requests = [
        rankRequested,
        isRequestedRarity(settings.targetRarity),
        isFiniteNumber(settings.targetCp),
        settings.reroll > 0,
    ];
    return requests.some(Boolean);
}

function keepItemName(item, original)
{
    item.name = original.name;
    if (!item.raw || !original.raw)
    {
        return;
    }
    if (Object.hasOwn(original.raw, 'name'))
    {
        item.raw.name = original.raw.name;
    }
    else
    {
        delete item.raw.name;
    }
}

function itemMetrics(item, measured)
{
    return {
        cp: measured.cp,
        rank: measured.rank,
        rarity: item.rarity || DEFAULT_RARITY,
        raw: measured.raw,
    };
}

function tunedItem(
    original,
    settings,
    context,
    tuning,
)
{
    const request = {
        targetRank: context.rank,
        targetRarity: context.rarity,
        targetCp: context.targetCp,
        applyNaming: !!settings.generateNames,
        scoring: tuning.scoring,
        rules: tuning.rules,
    };
    return TuneItemToTarget(original, request).entry;
}

function itemReport(
    original,
    item,
    metrics,
    settings,
    context,
)
{
    const errors = context.errors;
    if (metrics.rank !== context.rank)
    {
        errors.push(measuredRankText(metrics, context));
    }
    if (isFiniteNumber(settings.targetCp) && metrics.cp !== settings.targetCp)
    {
        errors.push(measuredCpText(metrics, settings));
    }
    return {
        item,
        metrics,
        changes: FocusedChanges(original, item),
        warnings: [],
        feasible: !errors.length,
        constraintErrors: uniqueValues(errors),
    };
}

function itemContext(
    original,
    settings,
    tuning,
)
{
    const before = ScoreGeneratedItem(
        original,
        tuning.scoring,
        tuning.rules,
    );
    return settingsFor(
        original,
        settings,
        { cp: before.cp, rank: before.rank },
        tuning.scoring,
    );
}

function candidateItem(
    original,
    settings,
    context,
    tuning,
)
{
    let item = cloneValue(original);
    if (!context.errors.length && hasItemRequest(settings))
    {
        item = tunedItem(
            original,
            settings,
            context,
            tuning,
        );
    }
    if (!settings.generateNames)
    {
        keepItemName(item, original);
    }
    return item;
}

// Measures the item, then gives it its generated name when names are requested.
function measureItem(
    item,
    settings,
    context,
    tuning,
)
{
    const measured = ScoreGeneratedItem(
        item,
        tuning.scoring,
        tuning.rules,
    );
    const metrics = itemMetrics(item, measured);
    if (!settings.generateNames || context.errors.length)
    {
        return metrics;
    }
    item.name = measured.convention.name;
    if (item.raw)
    {
        item.raw.name = item.name;
    }
    return metrics;
}

// Dynamic UI choices come only from the existing scored status catalog.
export function FocusedEffectOptions(scoring = defaultScoring)
{
    const labels = {
        poise: StudioText('rebalance.effectOptions.poise'),
        restoreSp: StudioText('rebalance.effectOptions.restoreSp'),
        restoreMp: StudioText('rebalance.effectOptions.restoreMp'),
    };
    const statusIds = Object.keys(scoring.statuses || {}).sort();
    return [
        ...RIDER_EFFECTS.map(id => effectOption(id, labels)),
        ...statusIds.map(id => statusOption(id, scoring)),
    ];
}

export function FocusedCardMetrics(card, { scoring = defaultScoring, faceOf } = {})
{
    const face = scoreFace(
        card,
        scoring,
        faceOf,
    );
    const raw = ScoreCard(face, scoring).raw;
    const rarity = card.rarity || DEFAULT_RARITY;
    const cp = CombatPower(
        raw,
        rarity,
        scoring,
    );
    return {
        cp,
        rank: RankOf(cp, scoring),
        rarity,
        raw,
    };
}

export function FocusedChanges(before, after)
{
    const fields = new Set([
        ...Object.keys(before),
        ...Object.keys(after),
    ]);
    return [...fields]
        .filter(field =>
            !field.startsWith(PRIVATE_FIELD_PREFIX)
            && JSON.stringify(before[field]) !== JSON.stringify(after[field])
        )
        .map(field => ({
            field,
            before: cloneValue(before[field]),
            after: cloneValue(after[field]),
        }));
}

// Returns actionable gate failures, using the candidate's measured rank.
export function FocusedCardConstraints(
    card,
    metrics,
    scoring = defaultScoring,
)
{
    const projected = ProjectCardMechanicalValues(card).card;
    const tier = EffectiveTier(
        metrics.rank,
        projected.rarity,
        scoring,
    );
    const errors = costErrors(
        projected,
        tier,
        scoring,
    );
    errors.push(...allPayloadErrors(
        projected,
        tier,
        scoring,
    ));
    errors.push(...schoolTagErrors(
        projected,
        tier,
        scoring,
    ));
    errors.push(...hybridErrors(
        projected,
        tier,
        scoring,
    ));
    errors.push(...keywordErrors(
        projected,
        tier,
        scoring,
    ));
    return uniqueValues(errors);
}

export function RebalanceCard(
    original,
    settings = {},
    options = {},
)
{
    const flow = rebalanceCardFlow(
        original,
        settings,
        options,
    );
    let step = flow.next();
    while (!step.done)
    {
        step = flow.next(TuneCardToTarget(step.value.card, step.value.options));
    }
    return step.value;
}

export async function RebalanceCardAsync(
    original,
    settings = {},
    options = {},
)
{
    if (options.signal?.aborted || options.shouldCancel?.())
    {
        throw cancelledError();
    }
    const flow = rebalanceCardFlow(
        original,
        settings,
        options,
    );
    let step = flow.next();
    while (!step.done)
    {
        const tuned = await TuneCardToTargetAsync(
            step.value.card,
            step.value.options,
            options,
        );
        step = flow.next(tuned);
    }
    return step.value;
}

export function RebalanceItem(
    original,
    settings = {},
    { scoring = defaultScoring, rules = {} } = {},
)
{
    const tuning = {
        scoring,
        rules,
    };
    const context = itemContext(
        original,
        settings,
        tuning,
    );
    const item = candidateItem(
        original,
        settings,
        context,
        tuning,
    );
    const metrics = measureItem(
        item,
        settings,
        context,
        tuning,
    );
    return itemReport(
        original,
        item,
        metrics,
        settings,
        context,
    );
}
