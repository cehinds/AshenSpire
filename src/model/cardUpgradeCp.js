import { BaseFace, ScoreCard, CombatPower, RankOf } from './combatPower.js';
import { effectLifecycleConfig } from '../content/generated/effectLifecycleConfig.js';
import { CountCardParts } from './cardLimits.js';
import { CardChargeRules, IsVariableCost, StaminaCostOf } from './chargedCost.js';
import { GetActiveScoring } from './activeScoring.js';
import { VisibleCardRank } from './cardRank.js';
import { applyUpgradeSteps, upgradeStepsOf } from './cardUpgrade.js';
import { ExpandCustomTags } from './customTags.js';
import {
    CardScoreReferenceContext,
    ProjectCardMechanicalValues,
    ProjectEffectsLikeCard,
} from './cardMechanicalProjection.js';

const RARITY_LADDER = Object.freeze(['common', 'uncommon', 'rare']);
const num = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const NO_FACE_ATTRIBUTES = Object.freeze({});
const NO_TRIGGER_SCALE = 1;
const TRIGGER_FACE_KEYS = Object.freeze([
    'dmg',
    'blk',
    'poise',
    'blockBreak',
    'draw',
    'heal',
    'loseHp',
    'discard',
    'restoreSp',
    'restoreMp',
    'cleanse',
    'counter',
    'reflect',
    'pull',
    'move',
    'holdOne',
    'boost',
    'cull',
    'shuffle',
    'copy',
    'attr',
]);
const ownValueRulesByRules = new WeakMap();

// Rank and combat power price the card's own numbers: no hero attributes, no always-on gear.
function OwnValueRules(rules)
{
    const cached = ownValueRulesByRules.get(rules);
    if (cached)
    {
        return cached;
    }
    const ownValueRules = {
        ...rules,
        faceAttributes: NO_FACE_ATTRIBUTES,
        gearRules: [],
        gearState: {},
    };
    ownValueRulesByRules.set(rules, ownValueRules);
    return ownValueRules;
}

// Adds what a list of effects is worth to the face's numbers and statuses.
function AddEffectsToFace(face, statuses, effects, def, scoring)
{
    for (const eff of effects || [])
    {
        if (!eff || typeof eff !== 'object')
        {
            continue;
        }
        // Conditions and a charge's later use are estimates from the authored
        // reliability model. Keep this projection shared by authoring and upgrade
        // eligibility; neither path may silently price these payloads as zero.
        const reliability = eff.if ? (scoring.conditionals?.inlineIf ?? 0.7) : 1;
        const amount = num(eff.amount, 0) * reliability;
        switch (eff.op)
        {
            case 'damage':
            {
                face.dmg += amount * Math.max(1, num(eff.hits, 1));
                face.hits = Math.max(face.hits, num(eff.hits, 1));
                const flatBreak = eff.breakBlock ?? eff.blockBreak;
                if (flatBreak > 0)
                {
                    face.blockBreak = (face.blockBreak || 0) + num(flatBreak, 0) * reliability;
                }
                break;
            }
            case 'block':
                face.blk += amount;
                break;
            case 'gainWard':
                face.blk += amount * 5;
                break;
            case 'gainBarrier':
                face.blk += amount * 5;
                break;
            case 'poiseDamage':
                face.poise += amount;
                break;
            case 'applyStatus':
                if (typeof eff.status === 'string')
                {
                    statuses.push([
                        eff.status,
                        num(eff.stacks, 1) * reliability,
                        eff.target === 'self' || eff.target === 'ally' ? 'self' : 'enemy',
                    ]);
                }
                break;
            case 'changeAttribute':
                if (eff.target === 'self' && typeof eff.attribute === 'string')
                {
                    statuses.push([eff.attribute, num(eff.amount, 1), 'self']);
                }
                break;
            case 'draw':
                face.draw += num(eff.amount, 1) * reliability;
                break;
            case 'heal':
                face.heal += amount;
                break;
            case 'loseHp':
                face.loseHp += amount;
                break;
            case 'discard':
                face.discard += num(eff.amount, 1);
                break;
            case 'restoreStamina':
            case 'gainEnergy':
                face.restoreSp += num(eff.amount, 1) * reliability;
                break;
            case 'restoreMana':
                face.restoreMp += num(eff.amount, 1) * reliability;
                break;
            // Spending an enemy debuff is not a cleanse benefit for the player.
            case 'removeStatus':
                if (['self', 'owner', 'player', 'ally'].includes(eff.target))
                {
                    face.cleanse += num(eff.amount, 1) * reliability;
                }
                break;
            case 'gainCounterStacks':
                face.counter += num(eff.amount, 1) * reliability;
                break;
            case 'grantCardCharge':
            {
                const used = reliability * (scoring.conditionals?.inlineIf ?? 0.7);
                face.dmg += num(eff.damage) * used;
                face.blk += num(eff.block) * used;
                face.heal += num(eff.heal) * used;
                face.poise += num(eff.break) * used;
                face.restoreMp += num(eff.manaDiscount) * used;
                if (eff.buildupStatus)
                {
                    statuses.push([eff.buildupStatus, num(eff.buildup) * used, 'enemy']);
                }
                break;
            }
            case 'applyReflect':
                face.reflect += num(eff.amount, 1);
                break;
            case 'pullEnemy':
            case 'swapRows':
                face.pull += 1;
                break;
            case 'moveEngagement':
                face.move += 1;
                break;
            case 'retain':
                face.holdOne += num(eff.amount, 1);
                break;
            case 'exhaust':
                if (!eff.self)
                {
                    face.cull += num(eff.amount, 1);
                }
                break;
            case 'shuffleDiscardIntoDraw':
                face.shuffle += 1;
                break;
            case 'addCard':
                if (eff.card === def.id)
                {
                    face.copy += num(eff.count, 1);
                }
                break;
            case 'restorePoise':
                face.blk += amount;
                break;
        }
    }
}

function everyNthOf(predicate)
{
    if (!predicate)
    {
        return 0;
    }
    if (Number.isInteger(predicate.n) && predicate.n > 1)
    {
        return predicate.n;
    }
    if (Array.isArray(predicate.preds))
    {
        for (const child of predicate.preds)
        {
            const nested = everyNthOf(child);
            if (nested > 1)
            {
                return nested;
            }
        }
    }
    return 0;
}

function effectiveCombatCap(trigger, propRules)
{
    const hasNumeric = Number.isInteger(trigger?.limitPerCombat) && trigger.limitPerCombat >= 1;
    if (trigger?.once && hasNumeric)
    {
        return Math.min(1, trigger.limitPerCombat);
    }
    if (hasNumeric)
    {
        return trigger.limitPerCombat;
    }
    if (trigger?.once)
    {
        return Number(propRules.onceCap) || 1;
    }
    return null;
}

/**
 * Expected frequency multiplier of one card trigger relative to a baseline fight length,
 * respecting event frequency, limitPerCombat/once, limitPerTurn, conditions, and chance.
 */
export function CardTriggerFactor(trigger, scoring = GetActiveScoring())
{
    const baseScale = scoring?.cardModel?.triggerScale ?? NO_TRIGGER_SCALE;
    if (baseScale <= 0)
    {
        return 0;
    }
    const propRules = scoring?.items?.propertyTriggers || {};
    const freqMap = propRules.frequencyIn3Rounds || {};
    const rounds = Math.max(1, Number(scoring?.model?.R) || 1);
    const defaultFreq = Number(propRules.defaultFrequency) || rounds;
    let expectedFires = Number.isFinite(freqMap[trigger?.on])
        ? freqMap[trigger.on]
        : defaultFreq;
    const combatLimit = effectiveCombatCap(trigger, propRules);
    if (combatLimit !== null)
    {
        expectedFires = Math.min(expectedFires, combatLimit);
    }
    if (Number.isInteger(trigger?.limitPerTurn) && trigger.limitPerTurn >= 1)
    {
        expectedFires = Math.min(expectedFires, trigger.limitPerTurn * rounds);
    }
    const everyNth = everyNthOf(trigger?.if);
    if (everyNth > 1)
    {
        expectedFires /= everyNth;
    }
    else if (trigger?.if)
    {
        expectedFires *= Number(propRules.conditionalFactor) || 1;
    }
    if (Number.isFinite(trigger?.chance) && trigger.chance >= 0 && trigger.chance <= 1)
    {
        expectedFires *= trigger.chance;
    }
    return baseScale * (expectedFires / rounds);
}

// A card trigger's effects price like effects, scaled by expected frequency and triggerScale.
function AddTriggerEffects(face, statuses, def, scoring, project)
{
    for (const trigger of def.triggers || [])
    {
        const scale = CardTriggerFactor(trigger, scoring);
        if (scale <= 0)
        {
            continue;
        }
        const scratch = BaseFace();
        const scratchStatuses = [];
        AddEffectsToFace(scratch, scratchStatuses, project(trigger.do), def, scoring);
        for (const key of TRIGGER_FACE_KEYS)
        {
            face[key] = (face[key] || 0) + (scratch[key] || 0) * scale;
        }
        face.hits = Math.max(face.hits, scratch.hits);
        for (const [status, stacks, side] of scratchStatuses)
        {
            statuses.push([status, stacks * scale, side]);
        }
    }
}

/**
 * Convert a resolved card definition into a `ScoreCard` face for CP/rank evaluation.
 */
export function CardDefinitionToScoreFace(
    def,
    { scoring = GetActiveScoring(), registries, rules, projectionScope } = {},
)
{
    const face = BaseFace();
    if (!def)
    {
        return face;
    }
    const customTags = rules?.customTags
        ?? rules?.balance?.customTags
        ?? registries?.customTags
        ?? registries?.balance?.customTags;
    def = ExpandCustomTags(def, customTags);
    const reference = registries && rules
        ? { registries, rules }
        : CardScoreReferenceContext(def, { registries });
    def = ProjectCardMechanicalValues(def, {
        registries: reference.registries,
        rules: OwnValueRules(reference.rules),
        projectionScope,
    }).card;
    const tags = [...(def.cardTags || def.tags || [])];
    const camp = def.camp
        || (tags.includes('camp:spell') || tags.includes('source:spell') ? 'spell' : 'physical');
    face.name = def.name || '';
    face.cls = def.class || 'colorless';
    face.rarity = RARITY_LADDER.includes(def.rarity) ? def.rarity : 'common';
    face.camp = camp;
    face.type = def.type || 'attack';
    const chargeRules = CardChargeRules(registries);
    const variableSp = IsVariableCost(def, chargeRules)
        ? 1
        : 0;
    face.sp = num(StaminaCostOf(def, chargeRules), variableSp);
    face.mp = num(def.manaCost, 0);
    face.kw = [...(def.keywords || [])];
    const {
        ops: lifecycleOps,
        keywords: lifecycleKeywords,
        tags: lifecycleTags,
    } = effectLifecycleConfig;
    const hasSelfExhaust = (def.effects || []).some(
        (eff) => eff?.op === lifecycleOps.exhaust && eff.self === true,
    );
    if (hasSelfExhaust && !face.kw.includes(lifecycleKeywords.exhaust))
    {
        face.kw.push(lifecycleKeywords.exhaust);
    }
    const hasRecurringEffect = (def.effects || []).some((eff) => eff?.recurring === true);
    if (hasRecurringEffect && !tags.includes(lifecycleTags.recurring))
    {
        tags.push(lifecycleTags.recurring);
    }
    face.drawbacks = CountCardParts(def).drawbacks;
    face.tags = tags;
    if (def.wither !== undefined)
    {
        face.wither = def.wither;
    }
    if (def.costGrowth !== undefined)
    {
        face.costGrowth = structuredClone(def.costGrowth);
    }
    if (def.blockBreak !== undefined)
    {
        face.blockBreak = num(def.blockBreak);
    }
    face.magicShare = num(def.magicShare, 0);

    const statuses = [];
    AddEffectsToFace(face, statuses, def.effects, def, scoring);
    // A trigger's effects take the same mechanical-value projection as the card's own effects.
    const projectEffects = (effects) => ProjectEffectsLikeCard(
        def,
        effects,
        {
            registries: reference.registries,
            rules: OwnValueRules(reference.rules),
            projectionScope,
        },
    );
    AddTriggerEffects(face, statuses, def, scoring, projectEffects);
    face.statuses = statuses;
    if (def.ramp && !face.tags.includes('ramp.honed'))
    {
        face.tags.push('ramp.honed');
    }
    if (def.runAttributeBonus)
    {
        face.attr += Object.values(def.runAttributeBonus).reduce((sum, n) => sum + num(n, 0), 0);
    }
    return face;
}

/**
 * Precompute the invariant "before" baseline for a card so evaluating multiple candidate steps
 * against the same `currentDef` does not re-run `ScoreCard(CardDefinitionToScoreFace(currentDef))`.
 */
export function PrepareUpgradeStepCpContext(
    {
        baseDef,
        currentDef,
        instance = null,
        playerLevel = 1,
        scoring = GetActiveScoring(),
        registries,
        projectionScope,
        scoreCard,
        mechanicsContext = null,
    },
)
{
    const refDef = currentDef || baseDef;
    const face = CardDefinitionToScoreFace(refDef, { scoring, registries, projectionScope });
    const rawBefore =
        (scoreCard ? scoreCard(face, mechanicsContext) : ScoreCard(face, scoring, mechanicsContext))
            .raw;
    const currentRarity = instance?.rarityOverride || currentDef?.rarity || baseDef?.rarity
        || 'common';
    const startIdx = Math.max(0, RARITY_LADDER.indexOf(currentRarity));
    const scoredBeforeRank = RankOf(CombatPower(rawBefore, currentRarity, scoring), scoring);
    const cardRank = Math.max(VisibleCardRank(instance || baseDef), scoredBeforeRank);
    const accessibleRank = Math.max(
        1,
        Math.min(scoring?.rank?.maxRank || 10, Math.trunc(Number(playerLevel) || 1)),
    );
    const maxAllowedRank = Math.max(cardRank, accessibleRank);
    return {
        rawBefore,
        mechanicsContext,
        currentRarity,
        startIdx,
        cardRank,
        maxAllowedRank,
        ...(registries ? { registries } : {}),
        ...(projectionScope ? { projectionScope } : {}),
        ...(scoreCard ? { scoreCard } : {}),
    };
}

/**
 * Evaluate whether an upgrade step keeps the card within its rank (possibly by bumping rarity up to `rare`)
 * or within a rank accessible to the player (`max(cardRank, playerLevel)`).
 */
export function EvaluateUpgradeStepCp(
    {
        baseDef,
        currentDef,
        instance = null,
        step,
        playerLevel = 1,
        scoring = GetActiveScoring(),
        registries,
        context = null,
        mechanicsContext = null,
    },
)
{
    if (!baseDef || !step)
    {
        return { allowed: true };
    }
    // Fast path: when currentDef is already resolved, apply just the single candidate step instead of replaying every prior step.
    const chargeRules = CardChargeRules(registries);
    const afterDef = currentDef
        ? applyUpgradeSteps(currentDef, [step], chargeRules)
        : applyUpgradeSteps(baseDef, [...upgradeStepsOf(instance || {}), step], chargeRules);
    const ctx = context
        || PrepareUpgradeStepCpContext({
            baseDef,
            currentDef,
            instance,
            playerLevel,
            scoring,
            registries,
            mechanicsContext,
        });
    const face = CardDefinitionToScoreFace(afterDef, {
        scoring,
        registries: ctx.registries || registries,
        projectionScope: ctx.projectionScope,
    });
    const rawAfter = (ctx.scoreCard
        ? ctx.scoreCard(face, ctx.mechanicsContext)
        : ScoreCard(face, scoring, ctx.mechanicsContext)).raw;
    const { startIdx, cardRank, maxAllowedRank } = ctx;

    // Pass 1: Check if the upgraded card stays within its current rank at current or higher rarity (up to rare).
    for (let i = startIdx; i < RARITY_LADDER.length; i++)
    {
        const rarity = RARITY_LADDER[i];
        const cp = CombatPower(rawAfter, rarity, scoring);
        const rank = RankOf(cp, scoring);
        if (rank <= cardRank)
        {
            return { allowed: true, rarity, rank: cardRank, raw: rawAfter, cp };
        }
    }

    // Pass 2: Check if the resulting rank is accessible to the player at current or higher rarity.
    for (let i = startIdx; i < RARITY_LADDER.length; i++)
    {
        const rarity = RARITY_LADDER[i];
        const cp = CombatPower(rawAfter, rarity, scoring);
        const rank = RankOf(cp, scoring);
        if (rank <= maxAllowedRank)
        {
            return { allowed: true, rarity, rank, raw: rawAfter, cp };
        }
    }

    return { allowed: false, raw: rawAfter };
}
