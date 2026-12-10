// src/model/rewardRules.js — headless composable Reward Rules (`WHEN -> IF -> FREQUENCY / ODDS -> GIVE`),
// Named Loot Tables, Per-Enemy Drop Overrides, Effective Drop-Rate Calculator, and 100-Fight Simulator.
import { createRng } from '../engine/rng.js';
import { CHARGE_FLASK_KINDS } from './gracerefill.js';
import { EvaluateFormula } from './formulaEngine.js';
import { rewardSettlementConfig } from '../content/generated/rewardSettlementConfig.js';

export const REWARD_TRIGGERS = rewardSettlementConfig.triggers;
export const REWARD_GIVE_KINDS = rewardSettlementConfig.giveKinds;

const {
    numbers: REWARD_NUMS,
    flags: REWARD_FLAGS,
    tokens: REWARD_TOKENS,
    formulas: REWARD_FORMULAS,
    defaultRngStream: DEFAULT_RNG_STREAM,
    percentScale: PERCENT_SCALE,
    defaultPool: DEFAULT_POOL,
    bossPool: BOSS_POOL,
    pools: REWARD_POOLS,
    defaultClassId: DEFAULT_CLASS_ID,
    defaultRarity: DEFAULT_RARITY,
    anyRarity: ANY_RARITY,
    defaults: REWARD_DEFAULTS,
    eventIds: EVENT_IDS,
    giveKindIds: GIVE_KINDS,
    offerGiveKinds: OFFER_GIVE_KINDS,
    pickKindToBucket: PICK_KIND_TO_BUCKET,
    dynamicInstancePrefix,
    instanceDelimiter,
    instanceKindSegment,
    flaskChargeSuffix,
    chargeStep,
    minCount,
    defaultStampAct,
    defaultStampFloor,
    defaultFightsWon,
    spoilKinds,
} = rewardSettlementConfig;

const FUNCTION_TYPE = 'function';

/**
 * The rng to roll on: the given one when it can roll, else one seeded from the reward defaults.
 * @param {object} [rng] The caller's rng.
 * @returns {object} An rng with `float` or `next`.
 */
function seededRng(rng)
{
    const canRoll = typeof rng?.float === FUNCTION_TYPE
        || typeof rng?.next === FUNCTION_TYPE;
    return canRoll
        ? rng
        : createRng(REWARD_DEFAULTS.seed);
}

function safeFloat(rng, stream = DEFAULT_RNG_STREAM)
{
    return typeof rng.float === FUNCTION_TYPE
        ? rng.float(stream)
        : rng.next(stream);
}

function safeIntRange(
    rng,
    min,
    max,
    stream = DEFAULT_RNG_STREAM,
)
{
    const lo = Math.floor(Number.isFinite(min) ? min : REWARD_NUMS.zero);
    const hi = Math.floor(Number.isFinite(max) ? max : lo);
    if (hi <= lo)
    {
        return lo;
    }
    return lo + Math.floor(safeFloat(rng, stream) * (hi - lo + REWARD_NUMS.one));
}

function matchesCondition(cond, context)
{
    if (!cond || typeof cond !== 'object')
    {
        return REWARD_FLAGS.yes;
    }
    if (Number.isInteger(cond.act) && cond.act > REWARD_NUMS.zero && context.act !== cond.act)
    {
        return REWARD_FLAGS.no;
    }
    const currentFloor = context.floor ?? defaultStampFloor;
    const failsMin = Number.isInteger(cond.floorMin)
        && cond.floorMin > REWARD_NUMS.zero
        && currentFloor < cond.floorMin;
    if (failsMin)
    {
        return REWARD_FLAGS.no;
    }
    const failsMax = Number.isInteger(cond.floorMax)
        && cond.floorMax > REWARD_NUMS.zero
        && currentFloor > cond.floorMax;
    if (failsMax)
    {
        return REWARD_FLAGS.no;
    }
    if (cond.pool && context.pool && cond.pool !== context.pool)
    {
        return REWARD_FLAGS.no;
    }
    if (cond.enemyTier && context.enemyTier && cond.enemyTier !== context.enemyTier)
    {
        return REWARD_FLAGS.no;
    }
    if (cond.enemyId)
    {
        const ids = Array.isArray(context.enemyIds)
            ? context.enemyIds
            : (context.enemyId ? [context.enemyId] : []);
        if (!ids.includes(cond.enemyId))
        {
            return REWARD_FLAGS.no;
        }
    }
    if (cond.enemyTag)
    {
        const tags = Array.isArray(context.enemyTags) ? context.enemyTags : [];
        if (!tags.includes(cond.enemyTag))
        {
            return REWARD_FLAGS.no;
        }
    }
    if (cond.classId && context.classId && cond.classId !== context.classId)
    {
        return REWARD_FLAGS.no;
    }
    const currentDiff = context.difficulty ?? REWARD_NUMS.zero;
    const failsDiff = Number.isInteger(cond.difficulty)
        && cond.difficulty > REWARD_NUMS.zero
        && currentDiff < cond.difficulty;
    if (failsDiff)
    {
        return REWARD_FLAGS.no;
    }
    return REWARD_FLAGS.yes;
}

function ensureRuleState(state, ruleId)
{
    state.rules ||= {};
    state.rules[ruleId] ||= {
        triggersSeen: REWARD_NUMS.zero,
        fightCount: REWARD_NUMS.zero,
        floorCount: REWARD_NUMS.zero,
        actCount: REWARD_NUMS.zero,
        runCount: REWARD_NUMS.zero,
        pityMisses: REWARD_NUMS.zero,
        lastFloor: REWARD_NUMS.unsetScope,
        lastAct: REWARD_NUMS.unsetScope,
    };
    return state.rules[ruleId];
}

function resetScopedCounters(ruleState, context)
{
    const floor = context.floor ?? defaultStampFloor;
    if (ruleState.lastFloor !== floor)
    {
        ruleState.lastFloor = floor;
        ruleState.floorCount = REWARD_NUMS.zero;
    }
    const act = context.act ?? defaultStampAct;
    if (ruleState.lastAct !== act)
    {
        ruleState.lastAct = act;
        ruleState.actCount = REWARD_NUMS.zero;
    }
}

function withinCaps(ruleState, caps)
{
    if (!caps || typeof caps !== 'object')
    {
        return REWARD_FLAGS.yes;
    }
    const checkCap = (limit, current) =>
        Number.isInteger(limit) && limit > REWARD_NUMS.zero && current >= limit;
    if (checkCap(caps.maxPerFight, ruleState.fightCount))
    {
        return REWARD_FLAGS.no;
    }
    if (checkCap(caps.maxPerFloor, ruleState.floorCount))
    {
        return REWARD_FLAGS.no;
    }
    if (checkCap(caps.maxPerAct, ruleState.actCount))
    {
        return REWARD_FLAGS.no;
    }
    if (checkCap(caps.maxPerRun, ruleState.runCount))
    {
        return REWARD_FLAGS.no;
    }
    return REWARD_FLAGS.yes;
}

function resolveEffectiveChance(freq, ruleState)
{
    if (freq?.guaranteed === REWARD_FLAGS.yes)
    {
        return PERCENT_SCALE;
    }
    if (freq?.pity?.enabled)
    {
        const base = Number.isFinite(freq.pity.basePct)
            ? freq.pity.basePct
            : (Number(freq.chancePct) || REWARD_NUMS.zero);
        const step = Number.isFinite(freq.pity.stepPct) ? freq.pity.stepPct : REWARD_NUMS.zero;
        return EvaluateFormula(freq.pity.formula || REWARD_FORMULAS.pityChance, {
            base,
            step,
            pityMisses: ruleState?.pityMisses || REWARD_NUMS.zero,
            percentScale: PERCENT_SCALE,
        });
    }
    const raw = Number.isFinite(freq?.chancePct) ? freq.chancePct : PERCENT_SCALE;
    return Math.max(REWARD_NUMS.zero, Math.min(PERCENT_SCALE, raw));
}

function weightedPick(
    entries,
    rng,
    context,
    rewardsConfig,
)
{
    if (!Array.isArray(entries) || entries.length === REWARD_NUMS.zero)
    {
        return null;
    }
    const affinityClasses = rewardsConfig?.elementAffinity?.classes || {};
    const affinityElements = affinityClasses[context?.classId] || [];
    const affinityMult = Number(rewardsConfig?.elementAffinity?.offerWeightMult) || REWARD_NUMS.one;

    const scored = entries.map(entry =>
    {
        let weight = Number.isFinite(entry.weight) && entry.weight > REWARD_NUMS.zero
            ? entry.weight
            : REWARD_NUMS.one;
        if (entry.classId && context?.classId && entry.classId === context.classId)
        {
            weight *= Number(entry.classAffinityMult) || REWARD_DEFAULTS.classAffinityMult;
        }
        if (entry.element && affinityElements.includes(entry.element))
        {
            weight *= Number(entry.elementAffinityMult) || affinityMult;
        }
        return { entry, weight };
    });
    const total = scored.reduce((sum, item) => sum + item.weight, REWARD_NUMS.zero);
    if (total <= REWARD_NUMS.zero)
    {
        return scored[REWARD_NUMS.zero].entry;
    }
    let roll = safeFloat(rng) * total;
    for (const item of scored)
    {
        roll -= item.weight;
        if (roll <= REWARD_NUMS.zero)
        {
            return item.entry;
        }
    }
    return scored[scored.length - REWARD_NUMS.one].entry;
}

/** Resolve one named loot table into `choices` distinct reward items. */
export function RollLootTable(
    table,
    {
        rng: suppliedRng,
        context,
        rewardsConfig,
        choices = REWARD_NUMS.one,
    },
)
{
    const rng = seededRng(suppliedRng);
    if (!table || !Array.isArray(table.entries) || table.entries.length === REWARD_NUMS.zero)
    {
        return [];
    }
    const wanted = Number.isInteger(choices) ? choices : REWARD_NUMS.one;
    const count = Math.max(REWARD_NUMS.one, Math.min(table.entries.length, wanted));
    const pool = table.entries.slice();
    const picks = [];
    for (
        let idx = REWARD_NUMS.zero;
        idx < count && pool.length > REWARD_NUMS.zero;
        idx += REWARD_NUMS.one
    )
    {
        const picked = weightedPick(
            pool,
            rng,
            context,
            rewardsConfig,
        );
        if (!picked)
        {
            break;
        }
        picks.push({ ...picked });
        const removeIdx = pool.indexOf(picked);
        if (removeIdx >= REWARD_NUMS.zero)
        {
            pool.splice(removeIdx, REWARD_NUMS.one);
        }
    }
    return picks;
}

function applyGive(
    spoils,
    give,
    {
        rng,
        context,
        rewardsConfig,
        sourceLabel,
    },
)
{
    if (!give || typeof give !== 'object')
    {
        return;
    }
    const kind = give.kind || GIVE_KINDS.cinders;
    const choices = Number.isInteger(give.choices) && give.choices > REWARD_NUMS.zero
        ? give.choices
        : REWARD_NUMS.one;

    if (kind === GIVE_KINDS.cinders)
    {
        const lo = give.min ?? REWARD_DEFAULTS.cindersMin;
        const hi = give.max ?? give.min ?? REWARD_DEFAULTS.cindersMin;
        const amount = safeIntRange(rng, lo, hi);
        spoils.cinders += amount;
        spoils.grants.push({
            kind: GIVE_KINDS.cinders,
            amount,
            source: sourceLabel,
        });
        return;
    }
    if (kind === GIVE_KINDS.xp)
    {
        const lo = give.min ?? REWARD_DEFAULTS.xpMin;
        const hi = give.max ?? give.min ?? REWARD_DEFAULTS.xpMin;
        const amount = safeIntRange(rng, lo, hi);
        spoils.xp += amount;
        spoils.grants.push({
            kind: GIVE_KINDS.xp,
            amount,
            source: sourceLabel,
        });
        return;
    }
    if (kind === GIVE_KINDS.flasks)
    {
        const amount = Math.max(REWARD_NUMS.one, Math.floor(give.amount ?? REWARD_NUMS.one));
        spoils.flasks += amount;
        spoils.grants.push({
            kind: GIVE_KINDS.flasks,
            amount,
            source: sourceLabel,
        });
        return;
    }
    if (kind === GIVE_KINDS.feats)
    {
        const amount = Math.max(REWARD_NUMS.one, Math.floor(give.amount ?? REWARD_NUMS.one));
        spoils.feats += amount;
        spoils.grants.push({
            kind: GIVE_KINDS.feats,
            amount,
            choices,
            source: sourceLabel,
        });
        return;
    }
    if (kind === GIVE_KINDS.lootTable)
    {
        const tables = Array.isArray(rewardsConfig?.lootTables) ? rewardsConfig.lootTables : [];
        const table = tables.find(entry => entry.id === give.lootTableId);
        const picks = RollLootTable(table, {
            rng,
            context,
            rewardsConfig,
            choices,
        });
        for (const pick of picks)
        {
            const bucket = PICK_KIND_TO_BUCKET[pick.kind] || null;
            if (bucket)
            {
                spoils[bucket].push({
                    id: pick.id,
                    name: pick.name || pick.id,
                    rarity: pick.rarity || DEFAULT_RARITY,
                    source: sourceLabel,
                });
            }
            spoils.grants.push({
                kind: pick.kind || REWARD_TOKENS.fallbackItemKind,
                id: pick.id,
                name: pick.name || pick.id,
                source: sourceLabel,
            });
        }
        return;
    }
    if (OFFER_GIVE_KINDS.includes(kind))
    {
        const itemId = give.itemId || `${kind}_offer`;
        spoils[kind].push({
            id: itemId,
            choices,
            rarity: give.rarity || ANY_RARITY,
            source: sourceLabel,
        });
        spoils.grants.push({
            kind,
            id: itemId,
            choices,
            source: sourceLabel,
        });
    }
}

/**
 * Evaluate composable reward rules AND per-enemy drop overrides for one gameplay event.
 * Pure & deterministic given `(rewardsConfig, event, context, rng, state)`.
 */
export function EvaluateRewardRules({
    rewardsConfig,
    event = EVENT_IDS.combatWon,
    context = {},
    rng: suppliedRng,
    state = {},
    includeBaseRewards = REWARD_FLAGS.no,
})
{
    const rng = seededRng(suppliedRng);
    const spoils = {
        cinders: REWARD_NUMS.zero,
        flasks: REWARD_NUMS.zero,
        xp: REWARD_NUMS.zero,
        feats: REWARD_NUMS.zero,
        cards: [],
        relics: [],
        weapons: [],
        armors: [],
        grants: [],
        firedRules: [],
    };
    const pool = context.pool || DEFAULT_POOL;

    // Optional base balanceRewards.json rolls (used by the simulator & Sandbox spoils preview)
    if (includeBaseRewards && event === EVENT_IDS.combatWon)
    {
        const cinderBand = rewardsConfig?.cinders?.[pool];
        if (Array.isArray(cinderBand) && cinderBand.length >= REWARD_NUMS.two)
        {
            const baseCinders = safeIntRange(
                rng,
                cinderBand[REWARD_NUMS.zero],
                cinderBand[REWARD_NUMS.one],
            );
            spoils.cinders += baseCinders;
            spoils.grants.push({
                kind: GIVE_KINDS.cinders,
                amount: baseCinders,
                source: `base:${pool}`,
            });
        }
        const cardEnabled = rewardsConfig?.cardRewards?.afterCombat?.[pool] !== REWARD_FLAGS.no;
        const cardChance = Number(rewardsConfig?.cardRewards?.chancePct?.[pool] ?? PERCENT_SCALE);
        if (cardEnabled && safeFloat(rng) * PERCENT_SCALE < cardChance)
        {
            const choices = rewardsConfig?.cardChoices ?? REWARD_DEFAULTS.cardChoices;
            spoils.cards.push({
                id: `pool:${pool}`,
                choices,
                source: `base:${pool}`,
            });
            spoils.grants.push({
                kind: GIVE_KINDS.cards,
                choices,
                source: `base:${pool}`,
            });
        }
        // Flask pity roll
        const baseFlask = Number(
            rewardsConfig?.flaskDropBasePct ?? REWARD_DEFAULTS.flaskDropBasePct,
        );
        const stepFlask = Number(
            rewardsConfig?.flaskDropStepPct ?? REWARD_DEFAULTS.flaskDropStepPct,
        );
        const currentFlaskPct = Number.isFinite(state.flaskChancePct)
            ? state.flaskChancePct
            : baseFlask;
        if (safeFloat(rng) * PERCENT_SCALE < currentFlaskPct)
        {
            spoils.flasks += REWARD_NUMS.one;
            spoils.grants.push({
                kind: GIVE_KINDS.flasks,
                amount: REWARD_NUMS.one,
                source: REWARD_TOKENS.sourceFlaskPity,
            });
            state.flaskChancePct = Math.max(REWARD_NUMS.zero, currentFlaskPct - stepFlask);
        }
        else
        {
            state.flaskChancePct = Math.min(PERCENT_SCALE, currentFlaskPct + stepFlask);
        }
        // Combat feat roll
        const featPct = Number(
            rewardsConfig?.sourceBonuses?.combatFeatChancePct ?? REWARD_NUMS.zero,
        );
        if (featPct > REWARD_NUMS.zero && safeFloat(rng) * PERCENT_SCALE < featPct)
        {
            spoils.feats += REWARD_NUMS.one;
            spoils.grants.push({
                kind: GIVE_KINDS.feats,
                amount: REWARD_NUMS.one,
                source: REWARD_TOKENS.sourceCombatFeat,
            });
        }
        if (pool === BOSS_POOL)
        {
            const bossRelicChoices = rewardsConfig?.bossRelicChoices
                ?? REWARD_DEFAULTS.bossRelicChoices;
            spoils.relics.push({
                id: REWARD_TOKENS.bossRelicOfferId,
                choices: bossRelicChoices,
                source: REWARD_TOKENS.sourceBossRelic,
            });
            spoils.grants.push({
                kind: GIVE_KINDS.relics,
                choices: bossRelicChoices,
                source: REWARD_TOKENS.sourceBossRelic,
            });
        }
    }

    // 1. Composable custom reward rules (`balanceRewards.customRules`)
    const customRules = Array.isArray(rewardsConfig?.customRules)
        ? rewardsConfig.customRules
        : [];
    for (const rule of customRules)
    {
        if (!rule || rule.enabled === REWARD_FLAGS.no)
        {
            continue;
        }
        const whenMatches = rule.when === event
            || (rule.when === EVENT_IDS.everyNCombats && event === EVENT_IDS.combatWon);
        if (!whenMatches)
        {
            continue;
        }
        if (!matchesCondition(rule.if, context))
        {
            continue;
        }
        const ruleId = rule.id || rule.name || REWARD_TOKENS.fallbackRuleId;
        const ruleState = ensureRuleState(state, ruleId);
        resetScopedCounters(ruleState, context);
        if (context.resetFightCounters)
        {
            ruleState.fightCount = REWARD_NUMS.zero;
        }
        if (!withinCaps(ruleState, rule.caps || rule.frequency?.caps))
        {
            continue;
        }
        ruleState.triggersSeen += REWARD_NUMS.one;
        const everyN = Number(rule.frequency?.everyN || rule.everyN || REWARD_NUMS.zero);
        if (everyN > REWARD_NUMS.one && ruleState.triggersSeen % everyN !== REWARD_NUMS.zero)
        {
            continue;
        }
        const chance = resolveEffectiveChance(rule.frequency || rule.odds || {}, ruleState);
        const passed = chance >= PERCENT_SCALE
            || (chance > REWARD_NUMS.zero && safeFloat(rng) * PERCENT_SCALE < chance);
        if (!passed)
        {
            ruleState.pityMisses += REWARD_NUMS.one;
            continue;
        }
        if (rule.frequency?.pity?.resetOnDrop !== REWARD_FLAGS.no)
        {
            ruleState.pityMisses = REWARD_NUMS.zero;
        }
        ruleState.fightCount += REWARD_NUMS.one;
        ruleState.floorCount += REWARD_NUMS.one;
        ruleState.actCount += REWARD_NUMS.one;
        ruleState.runCount += REWARD_NUMS.one;
        spoils.firedRules.push(ruleId);
        const gives = Array.isArray(rule.give) ? rule.give : (rule.give ? [rule.give] : []);
        for (const give of gives)
        {
            applyGive(spoils, give, {
                rng,
                context,
                rewardsConfig,
                sourceLabel: `rule:${rule.id || rule.name}`,
            });
        }
    }

    // 2. Per-Enemy Drop Overrides (`balanceRewards.enemyDrops`)
    const enemyDrops = rewardsConfig?.enemyDrops || {};
    const killedIds = Array.isArray(context.enemyIds)
        ? context.enemyIds
        : (context.enemyId ? [context.enemyId] : []);
    const isKillEvent = event === EVENT_IDS.combatWon || event === EVENT_IDS.enemyKilled;
    if (isKillEvent && killedIds.length > REWARD_NUMS.zero)
    {
        for (const enemyId of killedIds)
        {
            const override = enemyDrops[enemyId];
            if (!override || override.enabled === REWARD_FLAGS.no)
            {
                continue;
            }
            if (Array.isArray(override.cinders) && override.cinders.length >= REWARD_NUMS.two)
            {
                const bonusCinders = safeIntRange(
                    rng,
                    override.cinders[REWARD_NUMS.zero],
                    override.cinders[REWARD_NUMS.one],
                );
                spoils.cinders += bonusCinders;
                spoils.grants.push({
                    kind: GIVE_KINDS.cinders,
                    amount: bonusCinders,
                    source: `enemy:${enemyId}`,
                });
            }
            if (Number.isFinite(override.xpBonus) && override.xpBonus > REWARD_NUMS.zero)
            {
                spoils.xp += override.xpBonus;
                spoils.grants.push({
                    kind: GIVE_KINDS.xp,
                    amount: override.xpBonus,
                    source: `enemy:${enemyId}`,
                });
            }
            for (const guaranteed of override.guaranteedDrops || [])
            {
                applyGive(spoils, guaranteed, {
                    rng,
                    context,
                    rewardsConfig,
                    sourceLabel: `enemy:${enemyId}:guaranteed`,
                });
            }
            const bonusPct = Number(override.bonusDropChancePct ?? REWARD_NUMS.zero);
            const hasBonusDrops = bonusPct > REWARD_NUMS.zero
                && Array.isArray(override.bonusDrops)
                && override.bonusDrops.length > REWARD_NUMS.zero;
            if (hasBonusDrops)
            {
                const bonusPassed = bonusPct >= PERCENT_SCALE
                    || safeFloat(rng) * PERCENT_SCALE < bonusPct;
                if (bonusPassed)
                {
                    for (const drop of override.bonusDrops)
                    {
                        applyGive(spoils, drop, {
                            rng,
                            context,
                            rewardsConfig,
                            sourceLabel: `enemy:${enemyId}:bonus`,
                        });
                    }
                }
            }
        }
    }

    return spoils;
}

/** Calculate real-time effective drop odds per encounter type for Studio preview. */
export function EffectiveDropOdds(
    rewardsConfig,
    {
        act = defaultStampAct,
        floor = defaultStampFloor,
        classId = DEFAULT_CLASS_ID,
        enemyId = null,
    } = {},
)
{
    const result = {};
    for (const pool of REWARD_POOLS)
    {
        const context = {
            act,
            floor,
            pool,
            classId,
            enemyIds: enemyId ? [enemyId] : [],
        };
        const matchingRules = (rewardsConfig?.customRules || [])
            .filter(rule =>
                rule
                && rule.enabled !== REWARD_FLAGS.no
                && matchesCondition(rule.if, context))
            .map(rule => ({
                id: rule.id,
                name: rule.name || rule.id,
                when: rule.when,
                chancePct: resolveEffectiveChance(rule.frequency || rule.odds || {}, null),
                pityStepPct: rule.frequency?.pity?.enabled
                    ? (rule.frequency.pity.stepPct || REWARD_NUMS.zero)
                    : REWARD_NUMS.zero,
            }));
        const cinderBand = rewardsConfig?.cinders?.[pool] || [REWARD_NUMS.zero, REWARD_NUMS.zero];
        const cardDisabled = rewardsConfig?.cardRewards?.afterCombat?.[pool] === REWARD_FLAGS.no;
        result[pool] = {
            cardOfferPct: cardDisabled
                ? REWARD_NUMS.zero
                : Number(rewardsConfig?.cardRewards?.chancePct?.[pool] ?? PERCENT_SCALE),
            flaskBasePct: Number(
                rewardsConfig?.flaskDropBasePct ?? REWARD_DEFAULTS.flaskDropBasePct,
            ),
            featPct: Number(rewardsConfig?.sourceBonuses?.combatFeatChancePct ?? REWARD_NUMS.zero),
            cindersAvg: EvaluateFormula(REWARD_FORMULAS.cindersAvg, {
                min: cinderBand[REWARD_NUMS.zero] || REWARD_NUMS.zero,
                max: cinderBand[REWARD_NUMS.one] || REWARD_NUMS.zero,
            }),
            matchingRules,
        };
    }
    return result;
}

/**
 * Deterministic N-fight Monte Carlo simulator ("Simulate 100 Fights") for live Rewards Designer readout.
 */
export function SimulateRewardFights({
    rewardsConfig,
    fights = REWARD_DEFAULTS.fights,
    act = defaultStampAct,
    floorStart = defaultStampFloor,
    pool = DEFAULT_POOL,
    enemyIds = [],
    classId = DEFAULT_CLASS_ID,
    seed = REWARD_DEFAULTS.seed,
})
{
    const rng = createRng(seed);
    const state = {};
    const totals = {
        fights,
        cinders: REWARD_NUMS.zero,
        flasks: REWARD_NUMS.zero,
        xp: REWARD_NUMS.zero,
        feats: REWARD_NUMS.zero,
        cards: REWARD_NUMS.zero,
        relics: REWARD_NUMS.zero,
        weapons: REWARD_NUMS.zero,
        armors: REWARD_NUMS.zero,
        ruleFires: {},
    };
    const count = Math.max(
        REWARD_NUMS.one,
        Math.min(REWARD_DEFAULTS.maxFights, Math.floor(fights)),
    );
    for (let idx = REWARD_NUMS.zero; idx < count; idx += REWARD_NUMS.one)
    {
        const floor = EvaluateFormula(REWARD_FORMULAS.simFloor, {
            floorStart,
            idx,
            floorsPerAct: REWARD_DEFAULTS.floorsPerAct,
        });
        const spoils = EvaluateRewardRules({
            rewardsConfig,
            event: EVENT_IDS.combatWon,
            context: {
                act,
                floor,
                pool,
                classId,
                enemyIds,
                resetFightCounters: REWARD_FLAGS.yes,
            },
            rng,
            state,
            includeBaseRewards: REWARD_FLAGS.yes,
        });
        totals.cinders += spoils.cinders;
        totals.flasks += spoils.flasks;
        totals.xp += spoils.xp;
        totals.feats += spoils.feats;
        totals.cards += spoils.cards.length;
        totals.relics += spoils.relics.length;
        totals.weapons += spoils.weapons.length;
        totals.armors += spoils.armors.length;
        for (const ruleId of spoils.firedRules)
        {
            const prevFires = totals.ruleFires[ruleId] || REWARD_NUMS.zero;
            totals.ruleFires[ruleId] = prevFires + REWARD_NUMS.one;
        }
    }
    const perFight = key => EvaluateFormula(REWARD_FORMULAS.perFight, {
        total: totals[key],
        count,
        roundScale: REWARD_DEFAULTS.roundScale,
    });
    const perAct = key => EvaluateFormula(REWARD_FORMULAS.perAct, {
        total: totals[key],
        count,
        floorsPerAct: REWARD_DEFAULTS.floorsPerAct,
        actRoundScale: REWARD_DEFAULTS.actRoundScale,
    });
    return {
        fights: count,
        totals,
        averagesPerFight: {
            cinders: perFight(GIVE_KINDS.cinders),
            flasks: perFight(GIVE_KINDS.flasks),
            xp: perFight(GIVE_KINDS.xp),
            feats: perFight(GIVE_KINDS.feats),
            cards: perFight(GIVE_KINDS.cards),
            relics: perFight(GIVE_KINDS.relics),
            weapons: perFight(GIVE_KINDS.weapons),
            armors: perFight(GIVE_KINDS.armors),
        },
        expectedPerAct: {
            cinders: perAct(GIVE_KINDS.cinders),
            flasks: perAct(GIVE_KINDS.flasks),
            xp: perAct(GIVE_KINDS.xp),
            feats: perAct(GIVE_KINDS.feats),
            cards: perAct(GIVE_KINDS.cards),
            relics: perAct(GIVE_KINDS.relics),
            weapons: perAct(GIVE_KINDS.weapons),
            armors: perAct(GIVE_KINDS.armors),
        },
    };
}

function applyRelicSpoils({
    registries,
    run,
    drops,
    applied,
})
{
    for (const drop of drops || [])
    {
        if (!drop?.id || !registries?.relics?.has?.(drop.id))
        {
            continue;
        }
        run.relics ||= [];
        if (run.relics.includes(drop.id))
        {
            continue;
        }
        run.relics.push(drop.id);
        const def = registries.relics.get(drop.id);
        applied.push({
            kind: spoilKinds.relic,
            id: drop.id,
            name: def?.name || drop.id,
            source: drop.source || REWARD_TOKENS.empty,
        });
    }
}

function applyCardSpoils({
    registries,
    run,
    drops,
    stamp,
    applied,
})
{
    let sequence = minCount;
    for (const drop of drops || [])
    {
        if (!drop?.id || !registries?.cards?.has?.(drop.id))
        {
            continue;
        }
        run.sideboard ||= [];
        sequence += chargeStep;
        const instanceId = [
            dynamicInstancePrefix,
            stamp,
            instanceKindSegment,
            sequence,
        ].join(instanceDelimiter);
        run.sideboard.push({
            instanceId,
            cardId: drop.id,
            upgraded: REWARD_FLAGS.no,
        });
        const def = registries.cards.get(drop.id);
        applied.push({
            kind: spoilKinds.card,
            id: drop.id,
            name: def?.name || drop.id,
            source: drop.source || REWARD_TOKENS.empty,
        });
    }
}

function applyWeaponSpoils({
    registries,
    run,
    drops,
    applied,
})
{
    const armaments = registries?.equipment?.armaments || [];
    for (const drop of drops || [])
    {
        const piece = drop?.id
            ? armaments.find(row => row.id === drop.id)
            : null;
        if (!piece || !run.loadout)
        {
            continue;
        }
        run.loadout.storage ||= [];
        if (run.loadout.storage.includes(piece.id))
        {
            continue;
        }
        run.loadout.storage.push(piece.id);
        applied.push({
            kind: spoilKinds.weapon,
            id: piece.id,
            name: piece.name || piece.id,
            source: drop.source || REWARD_TOKENS.empty,
        });
    }
}

function applyArmorSpoils({
    registries,
    run,
    drops,
    applied,
})
{
    const armours = registries?.equipment?.armour || [];
    for (const drop of drops || [])
    {
        const piece = drop?.id
            ? armours.find(row => row.id === drop.id && (!row.classId || row.classId === run.class))
            : null;
        if (!piece || !run.loadout)
        {
            continue;
        }
        run.loadout.boughtArmour ||= [];
        const alreadyOwned = run.loadout.boughtArmour.some(
            entry => entry.id === piece.id && entry.classId === run.class,
        );
        if (alreadyOwned)
        {
            continue;
        }
        run.loadout.boughtArmour.push({
            classId: run.class,
            id: piece.id,
        });
        applied.push({
            kind: spoilKinds.armor,
            id: piece.id,
            name: piece.name || piece.id,
            source: drop.source || REWARD_TOKENS.empty,
        });
    }
}

function applyFlaskSpoils({
    run,
    amount,
    flaskRefillOrder,
    applied,
})
{
    const flaskCount = Math.max(minCount, Math.floor(Number(amount) || minCount));
    if (flaskCount <= minCount || !run.flaskCharges)
    {
        return;
    }
    const order = Array.isArray(flaskRefillOrder) && flaskRefillOrder.length > minCount
        ? flaskRefillOrder
        : CHARGE_FLASK_KINDS;
    let restored = minCount;
    for (let step = minCount; step < flaskCount; step += chargeStep)
    {
        for (const kind of order)
        {
            const currentKey = `${kind}${flaskChargeSuffix}`;
            const currentCharges = run.flaskCharges[currentKey] ?? minCount;
            const maxCharges = run.flaskCharges[kind] ?? minCount;
            if (currentCharges < maxCharges)
            {
                run.flaskCharges[currentKey] = currentCharges + chargeStep;
                restored += chargeStep;
                break;
            }
        }
    }
    applied.push({
        kind: spoilKinds.flasks,
        amount: restored || flaskCount,
    });
}

function applyXpSpoils({
    amount,
    awardXp,
    applied,
})
{
    const bonusXp = Math.max(minCount, Math.floor(Number(amount) || minCount));
    if (bonusXp <= minCount)
    {
        return null;
    }
    const award = typeof awardXp === 'function'
        ? awardXp(bonusXp)
        : null;
    applied.push({
        kind: spoilKinds.xp,
        amount: bonusXp,
    });
    return award;
}

function applyFeatSpoils({
    run,
    amount,
    applied,
})
{
    const bonusFeats = Math.max(minCount, Math.floor(Number(amount) || minCount));
    if (bonusFeats <= minCount)
    {
        return;
    }
    run.bonusFeats = (run.bonusFeats || minCount) + bonusFeats;
    if (run.level && typeof run.level === 'object')
    {
        run.level.pendingPoints = (run.level.pendingPoints || minCount) + bonusFeats;
    }
    applied.push({
        kind: spoilKinds.feats,
        amount: bonusFeats,
    });
}

const defaultSpoilHandlers = Object.freeze({
    relics: applyRelicSpoils,
    cards: applyCardSpoils,
    weapons: applyWeaponSpoils,
    armors: applyArmorSpoils,
    flasks: applyFlaskSpoils,
    xp: applyXpSpoils,
    feats: applyFeatSpoils,
});

/**
 * Applies non-cinder dynamic spoils directly to a live `run` via composable per-kind handlers,
 * preserving run invariants. Callers may pass custom `handlers` or `flaskRefillOrder`.
 */
export function ApplyDynamicSpoilsToRun(
    registries,
    run,
    dynamicSpoils,
    {
        awardXp = null,
        handlers = null,
        flaskRefillOrder = CHARGE_FLASK_KINDS,
    } = {},
)
{
    const applied = [];
    let xpAward = null;
    if (!run || !dynamicSpoils || typeof dynamicSpoils !== 'object')
    {
        return {
            applied,
            xpAward,
        };
    }
    const activeHandlers = handlers
        ? {
            ...defaultSpoilHandlers,
            ...handlers,
        }
        : defaultSpoilHandlers;
    const stamp = [
        run.actNumber ?? defaultStampAct,
        run.floor ?? defaultStampFloor,
        run.stats?.fightsWon ?? defaultFightsWon,
    ].join(instanceDelimiter);
    const ctx = {
        registries,
        run,
        stamp,
        awardXp,
        flaskRefillOrder,
        applied,
    };

    activeHandlers.relics?.({
        ...ctx,
        drops: dynamicSpoils.relics,
    });
    activeHandlers.cards?.({
        ...ctx,
        drops: dynamicSpoils.cards,
    });
    activeHandlers.weapons?.({
        ...ctx,
        drops: dynamicSpoils.weapons,
    });
    activeHandlers.armors?.({
        ...ctx,
        drops: dynamicSpoils.armors,
    });
    activeHandlers.flasks?.({
        ...ctx,
        amount: dynamicSpoils.flasks,
    });
    xpAward = activeHandlers.xp?.({
        ...ctx,
        amount: dynamicSpoils.xp,
    }) ?? null;
    activeHandlers.feats?.({
        ...ctx,
        amount: dynamicSpoils.feats,
    });

    return {
        applied,
        xpAward,
    };
}
