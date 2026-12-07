// src/model/rewardRules.js — headless composable Reward Rules (`WHEN -> IF -> FREQUENCY / ODDS -> GIVE`),
// Named Loot Tables, Per-Enemy Drop Overrides, Effective Drop-Rate Calculator, and 100-Fight Simulator.
import { createRng } from '../engine/rng.js';
import { CHARGE_FLASK_KINDS } from './gracerefill.js';
import { rewardSettlementConfig } from '../content/generated/rewardSettlementConfig.js';

export const REWARD_TRIGGERS = Object.freeze([
    { id: 'combatWon', label: 'Combat Won (Normal / Elite / Boss)' },
    { id: 'enemyKilled', label: 'Individual Enemy Killed' },
    { id: 'levelUp', label: 'Level Up' },
    { id: 'floorCleared', label: 'Floor Cleared' },
    { id: 'actCleared', label: 'Act Cleared' },
    { id: 'nodeCleared', label: 'Event / Shrine / Treasure Node' },
    { id: 'everyNCombats', label: 'Every N Combats' },
    { id: 'firstClear', label: 'First Clear' },
]);

export const REWARD_GIVE_KINDS = Object.freeze([
    { id: 'cards', label: 'Card Reward' },
    { id: 'relics', label: 'Relic' },
    { id: 'weapons', label: 'Weapon' },
    { id: 'armors', label: 'Armor' },
    { id: 'cinders', label: 'Cinders (min-max)' },
    { id: 'flasks', label: 'Flask Charge' },
    { id: 'xp', label: 'Bonus XP' },
    { id: 'feats', label: 'Feat' },
    { id: 'lootTable', label: 'Named Loot Table' },
]);

const DEFAULT_RNG_STREAM = 'rewardRolls';
const PERCENT_SCALE = 100;

function safeFloat(rng, stream = DEFAULT_RNG_STREAM)
{
    if (typeof rng?.float === 'function')
    {
        return rng.float(stream);
    }
    if (typeof rng?.next === 'function')
    {
        return rng.next(stream);
    }
    return Math.random();
}

function safeIntRange(rng, min, max, stream = DEFAULT_RNG_STREAM)
{
    const lo = Math.floor(Number.isFinite(min) ? min : 0);
    const hi = Math.floor(Number.isFinite(max) ? max : lo);
    if (hi <= lo)
    {
        return lo;
    }
    return lo + Math.floor(safeFloat(rng, stream) * (hi - lo + 1));
}

function matchesCondition(cond, context)
{
    if (!cond || typeof cond !== 'object')
    {
        return true;
    }
    if (Number.isInteger(cond.act) && cond.act > 0 && context.act !== cond.act)
    {
        return false;
    }
    if (Number.isInteger(cond.floorMin) && cond.floorMin > 0 && (context.floor ?? 1) < cond.floorMin)
    {
        return false;
    }
    if (Number.isInteger(cond.floorMax) && cond.floorMax > 0 && (context.floor ?? 1) > cond.floorMax)
    {
        return false;
    }
    if (cond.pool && context.pool && cond.pool !== context.pool)
    {
        return false;
    }
    if (cond.enemyTier && context.enemyTier && cond.enemyTier !== context.enemyTier)
    {
        return false;
    }
    if (cond.enemyId)
    {
        const ids = Array.isArray(context.enemyIds)
            ? context.enemyIds
            : (context.enemyId ? [context.enemyId] : []);
        if (!ids.includes(cond.enemyId))
        {
            return false;
        }
    }
    if (cond.enemyTag)
    {
        const tags = Array.isArray(context.enemyTags) ? context.enemyTags : [];
        if (!tags.includes(cond.enemyTag))
        {
            return false;
        }
    }
    if (cond.classId && context.classId && cond.classId !== context.classId)
    {
        return false;
    }
    if (Number.isInteger(cond.difficulty) && cond.difficulty > 0 && (context.difficulty ?? 0) < cond.difficulty)
    {
        return false;
    }
    return true;
}

function ensureRuleState(state, ruleId)
{
    state.rules ||= {};
    state.rules[ruleId] ||= {
        triggersSeen: 0,
        fightCount: 0,
        floorCount: 0,
        actCount: 0,
        runCount: 0,
        pityMisses: 0,
        lastFloor: -1,
        lastAct: -1,
    };
    return state.rules[ruleId];
}

function resetScopedCounters(ruleState, context)
{
    if (ruleState.lastFloor !== (context.floor ?? 1))
    {
        ruleState.lastFloor = context.floor ?? 1;
        ruleState.floorCount = 0;
    }
    if (ruleState.lastAct !== (context.act ?? 1))
    {
        ruleState.lastAct = context.act ?? 1;
        ruleState.actCount = 0;
    }
}

function withinCaps(ruleState, caps)
{
    if (!caps || typeof caps !== 'object')
    {
        return true;
    }
    if (Number.isInteger(caps.maxPerFight) && caps.maxPerFight > 0 && ruleState.fightCount >= caps.maxPerFight)
    {
        return false;
    }
    if (Number.isInteger(caps.maxPerFloor) && caps.maxPerFloor > 0 && ruleState.floorCount >= caps.maxPerFloor)
    {
        return false;
    }
    if (Number.isInteger(caps.maxPerAct) && caps.maxPerAct > 0 && ruleState.actCount >= caps.maxPerAct)
    {
        return false;
    }
    if (Number.isInteger(caps.maxPerRun) && caps.maxPerRun > 0 && ruleState.runCount >= caps.maxPerRun)
    {
        return false;
    }
    return true;
}

function resolveEffectiveChance(freq, ruleState)
{
    if (freq?.guaranteed === true)
    {
        return PERCENT_SCALE;
    }
    if (freq?.pity?.enabled)
    {
        const base = Number.isFinite(freq.pity.basePct) ? freq.pity.basePct : (Number(freq.chancePct) || 0);
        const step = Number.isFinite(freq.pity.stepPct) ? freq.pity.stepPct : 0;
        return Math.max(0, Math.min(PERCENT_SCALE, base + step * (ruleState?.pityMisses || 0)));
    }
    const raw = Number.isFinite(freq?.chancePct) ? freq.chancePct : PERCENT_SCALE;
    return Math.max(0, Math.min(PERCENT_SCALE, raw));
}

function weightedPick(entries, rng, context, rewardsConfig)
{
    if (!Array.isArray(entries) || entries.length === 0)
    {
        return null;
    }
    const affinityClasses = rewardsConfig?.elementAffinity?.classes || {};
    const affinityElements = affinityClasses[context?.classId] || [];
    const affinityMult = Number(rewardsConfig?.elementAffinity?.offerWeightMult) || 1;

    const scored = entries.map(entry =>
    {
        let weight = Number.isFinite(entry.weight) && entry.weight > 0 ? entry.weight : 1;
        if (entry.classId && context?.classId && entry.classId === context.classId)
        {
            weight *= Number(entry.classAffinityMult) || 1.5;
        }
        if (entry.element && affinityElements.includes(entry.element))
        {
            weight *= Number(entry.elementAffinityMult) || affinityMult;
        }
        return { entry, weight };
    });
    const total = scored.reduce((sum, item) => sum + item.weight, 0);
    if (total <= 0)
    {
        return scored[0].entry;
    }
    let roll = safeFloat(rng) * total;
    for (const item of scored)
    {
        roll -= item.weight;
        if (roll <= 0)
        {
            return item.entry;
        }
    }
    return scored[scored.length - 1].entry;
}

/** Resolve one named loot table into `choices` distinct reward items. */
export function RollLootTable(table, { rng, context, rewardsConfig, choices = 1 })
{
    if (!table || !Array.isArray(table.entries) || table.entries.length === 0)
    {
        return [];
    }
    const count = Math.max(1, Math.min(table.entries.length, Number.isInteger(choices) ? choices : 1));
    const pool = table.entries.slice();
    const picks = [];
    for (let idx = 0; idx < count && pool.length > 0; idx += 1)
    {
        const picked = weightedPick(pool, rng, context, rewardsConfig);
        if (!picked)
        {
            break;
        }
        picks.push({ ...picked });
        const removeIdx = pool.indexOf(picked);
        if (removeIdx >= 0)
        {
            pool.splice(removeIdx, 1);
        }
    }
    return picks;
}

function applyGive(spoils, give, { rng, context, rewardsConfig, sourceLabel })
{
    if (!give || typeof give !== 'object')
    {
        return;
    }
    const kind = give.kind || 'cinders';
    const choices = Number.isInteger(give.choices) && give.choices > 0 ? give.choices : 1;

    if (kind === 'cinders')
    {
        const amount = safeIntRange(rng, give.min ?? 10, give.max ?? give.min ?? 10);
        spoils.cinders += amount;
        spoils.grants.push({ kind: 'cinders', amount, source: sourceLabel });
        return;
    }
    if (kind === 'xp')
    {
        const amount = safeIntRange(rng, give.min ?? 15, give.max ?? give.min ?? 15);
        spoils.xp += amount;
        spoils.grants.push({ kind: 'xp', amount, source: sourceLabel });
        return;
    }
    if (kind === 'flasks')
    {
        const amount = Math.max(1, Math.floor(give.amount ?? 1));
        spoils.flasks += amount;
        spoils.grants.push({ kind: 'flasks', amount, source: sourceLabel });
        return;
    }
    if (kind === 'feats')
    {
        const amount = Math.max(1, Math.floor(give.amount ?? 1));
        spoils.feats += amount;
        spoils.grants.push({ kind: 'feats', amount, choices, source: sourceLabel });
        return;
    }
    if (kind === 'lootTable')
    {
        const tables = Array.isArray(rewardsConfig?.lootTables) ? rewardsConfig.lootTables : [];
        const table = tables.find(entry => entry.id === give.lootTableId);
        const picks = RollLootTable(table, { rng, context, rewardsConfig, choices });
        for (const pick of picks)
        {
            const bucket = pick.kind === 'card' ? 'cards'
                : pick.kind === 'relic' ? 'relics'
                    : pick.kind === 'weapon' ? 'weapons'
                        : pick.kind === 'armor' ? 'armors'
                            : null;
            if (bucket)
            {
                spoils[bucket].push({ id: pick.id, name: pick.name || pick.id, rarity: pick.rarity || 'common', source: sourceLabel });
            }
            spoils.grants.push({ kind: pick.kind || 'item', id: pick.id, name: pick.name || pick.id, source: sourceLabel });
        }
        return;
    }
    if (['cards', 'relics', 'weapons', 'armors'].includes(kind))
    {
        const itemId = give.itemId || `${kind}_offer`;
        spoils[kind].push({ id: itemId, choices, rarity: give.rarity || 'any', source: sourceLabel });
        spoils.grants.push({ kind, id: itemId, choices, source: sourceLabel });
    }
}

/**
 * Evaluate composable reward rules AND per-enemy drop overrides for one gameplay event.
 * Pure & deterministic given `(rewardsConfig, event, context, rng, state)`.
 */
export function EvaluateRewardRules({
    rewardsConfig,
    event = 'combatWon',
    context = {},
    rng = createRng(42),
    state = {},
    includeBaseRewards = false,
})
{
    const spoils = {
        cinders: 0,
        flasks: 0,
        xp: 0,
        feats: 0,
        cards: [],
        relics: [],
        weapons: [],
        armors: [],
        grants: [],
        firedRules: [],
    };
    const pool = context.pool || 'normal';

    // Optional base balanceRewards.json rolls (used by the simulator & Sandbox spoils preview)
    if (includeBaseRewards && event === 'combatWon')
    {
        const cinderBand = rewardsConfig?.cinders?.[pool];
        if (Array.isArray(cinderBand) && cinderBand.length >= 2)
        {
            const baseCinders = safeIntRange(rng, cinderBand[0], cinderBand[1]);
            spoils.cinders += baseCinders;
            spoils.grants.push({ kind: 'cinders', amount: baseCinders, source: `base:${pool}` });
        }
        const cardEnabled = rewardsConfig?.cardRewards?.afterCombat?.[pool] !== false;
        const cardChance = Number(rewardsConfig?.cardRewards?.chancePct?.[pool] ?? 100);
        if (cardEnabled && safeFloat(rng) * PERCENT_SCALE < cardChance)
        {
            const choices = rewardsConfig?.cardChoices ?? 3;
            spoils.cards.push({ id: `pool:${pool}`, choices, source: `base:${pool}` });
            spoils.grants.push({ kind: 'cards', choices, source: `base:${pool}` });
        }
        // Flask pity roll
        const baseFlask = Number(rewardsConfig?.flaskDropBasePct ?? 35);
        const stepFlask = Number(rewardsConfig?.flaskDropStepPct ?? 10);
        const currentFlaskPct = Number.isFinite(state.flaskChancePct) ? state.flaskChancePct : baseFlask;
        if (safeFloat(rng) * PERCENT_SCALE < currentFlaskPct)
        {
            spoils.flasks += 1;
            spoils.grants.push({ kind: 'flasks', amount: 1, source: 'base:flaskPity' });
            state.flaskChancePct = Math.max(0, currentFlaskPct - stepFlask);
        }
        else
        {
            state.flaskChancePct = Math.min(PERCENT_SCALE, currentFlaskPct + stepFlask);
        }
        // Combat feat roll
        const featPct = Number(rewardsConfig?.sourceBonuses?.combatFeatChancePct ?? 0);
        if (featPct > 0 && safeFloat(rng) * PERCENT_SCALE < featPct)
        {
            spoils.feats += 1;
            spoils.grants.push({ kind: 'feats', amount: 1, source: 'base:combatFeat' });
        }
        if (pool === 'boss')
        {
            const bossRelicChoices = rewardsConfig?.bossRelicChoices ?? 3;
            spoils.relics.push({ id: 'boss_relic_offer', choices: bossRelicChoices, source: 'base:bossRelic' });
            spoils.grants.push({ kind: 'relics', choices: bossRelicChoices, source: 'base:bossRelic' });
        }
    }

    // 1. Composable custom reward rules (`balanceRewards.customRules`)
    const customRules = Array.isArray(rewardsConfig?.customRules) ? rewardsConfig.customRules : [];
    for (const rule of customRules)
    {
        if (!rule || rule.enabled === false)
        {
            continue;
        }
        const whenMatches = rule.when === event
            || (rule.when === 'everyNCombats' && event === 'combatWon');
        if (!whenMatches)
        {
            continue;
        }
        if (!matchesCondition(rule.if, context))
        {
            continue;
        }
        const ruleState = ensureRuleState(state, rule.id || rule.name || 'rule');
        resetScopedCounters(ruleState, context);
        if (context.resetFightCounters)
        {
            ruleState.fightCount = 0;
        }
        if (!withinCaps(ruleState, rule.caps || rule.frequency?.caps))
        {
            continue;
        }
        ruleState.triggersSeen += 1;
        const everyN = Number(rule.frequency?.everyN || rule.everyN || 0);
        if (everyN > 1 && ruleState.triggersSeen % everyN !== 0)
        {
            continue;
        }
        const chance = resolveEffectiveChance(rule.frequency || rule.odds || {}, ruleState);
        const passed = chance >= PERCENT_SCALE || (chance > 0 && safeFloat(rng) * PERCENT_SCALE < chance);
        if (!passed)
        {
            ruleState.pityMisses += 1;
            continue;
        }
        if (rule.frequency?.pity?.resetOnDrop !== false)
        {
            ruleState.pityMisses = 0;
        }
        ruleState.fightCount += 1;
        ruleState.floorCount += 1;
        ruleState.actCount += 1;
        ruleState.runCount += 1;
        spoils.firedRules.push(rule.id || rule.name || 'rule');
        const gives = Array.isArray(rule.give) ? rule.give : (rule.give ? [rule.give] : []);
        for (const give of gives)
        {
            applyGive(spoils, give, { rng, context, rewardsConfig, sourceLabel: `rule:${rule.id || rule.name}` });
        }
    }

    // 2. Per-Enemy Drop Overrides (`balanceRewards.enemyDrops`)
    const enemyDrops = rewardsConfig?.enemyDrops || {};
    const killedIds = Array.isArray(context.enemyIds)
        ? context.enemyIds
        : (context.enemyId ? [context.enemyId] : []);
    if ((event === 'combatWon' || event === 'enemyKilled') && killedIds.length > 0)
    {
        for (const enemyId of killedIds)
        {
            const override = enemyDrops[enemyId];
            if (!override || override.enabled === false)
            {
                continue;
            }
            if (Array.isArray(override.cinders) && override.cinders.length >= 2)
            {
                const bonusCinders = safeIntRange(rng, override.cinders[0], override.cinders[1]);
                spoils.cinders += bonusCinders;
                spoils.grants.push({ kind: 'cinders', amount: bonusCinders, source: `enemy:${enemyId}` });
            }
            if (Number.isFinite(override.xpBonus) && override.xpBonus > 0)
            {
                spoils.xp += override.xpBonus;
                spoils.grants.push({ kind: 'xp', amount: override.xpBonus, source: `enemy:${enemyId}` });
            }
            for (const guaranteed of override.guaranteedDrops || [])
            {
                applyGive(spoils, guaranteed, { rng, context, rewardsConfig, sourceLabel: `enemy:${enemyId}:guaranteed` });
            }
            const bonusPct = Number(override.bonusDropChancePct ?? 0);
            if (bonusPct > 0 && Array.isArray(override.bonusDrops) && override.bonusDrops.length > 0)
            {
                if (bonusPct >= PERCENT_SCALE || safeFloat(rng) * PERCENT_SCALE < bonusPct)
                {
                    for (const drop of override.bonusDrops)
                    {
                        applyGive(spoils, drop, { rng, context, rewardsConfig, sourceLabel: `enemy:${enemyId}:bonus` });
                    }
                }
            }
        }
    }

    return spoils;
}

/** Calculate real-time effective drop odds per encounter type for Studio preview. */
export function EffectiveDropOdds(rewardsConfig, { act = 1, floor = 1, classId = 'reaver', enemyId = null } = {})
{
    const pools = ['normal', 'elite', 'boss'];
    const result = {};
    for (const pool of pools)
    {
        const context = {
            act,
            floor,
            pool,
            classId,
            enemyIds: enemyId ? [enemyId] : [],
        };
        const matchingRules = (rewardsConfig?.customRules || [])
            .filter(rule => rule && rule.enabled !== false && matchesCondition(rule.if, context))
            .map(rule => ({
                id: rule.id,
                name: rule.name || rule.id,
                when: rule.when,
                chancePct: resolveEffectiveChance(rule.frequency || rule.odds || {}, null),
                pityStepPct: rule.frequency?.pity?.enabled ? (rule.frequency.pity.stepPct || 0) : 0,
            }));
        const cinderBand = rewardsConfig?.cinders?.[pool] || [0, 0];
        result[pool] = {
            cardOfferPct: rewardsConfig?.cardRewards?.afterCombat?.[pool] === false
                ? 0
                : Number(rewardsConfig?.cardRewards?.chancePct?.[pool] ?? 100),
            flaskBasePct: Number(rewardsConfig?.flaskDropBasePct ?? 35),
            featPct: Number(rewardsConfig?.sourceBonuses?.combatFeatChancePct ?? 0),
            cindersAvg: Math.round(((cinderBand[0] || 0) + (cinderBand[1] || 0)) / 2),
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
    fights = 100,
    act = 1,
    floorStart = 1,
    pool = 'normal',
    enemyIds = [],
    classId = 'reaver',
    seed = 42,
})
{
    const rng = createRng(seed);
    const state = {};
    const totals = {
        fights,
        cinders: 0,
        flasks: 0,
        xp: 0,
        feats: 0,
        cards: 0,
        relics: 0,
        weapons: 0,
        armors: 0,
        ruleFires: {},
    };
    const count = Math.max(1, Math.min(2000, Math.floor(fights)));
    for (let idx = 0; idx < count; idx += 1)
    {
        const floor = floorStart + (idx % 12);
        const spoils = EvaluateRewardRules({
            rewardsConfig,
            event: 'combatWon',
            context: {
                act,
                floor,
                pool,
                classId,
                enemyIds,
                resetFightCounters: true,
            },
            rng,
            state,
            includeBaseRewards: true,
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
            totals.ruleFires[ruleId] = (totals.ruleFires[ruleId] || 0) + 1;
        }
    }
    const perFight = key => Math.round((totals[key] / count) * 100) / 100;
    // Standard Act estimate: 12 normal-equivalent fights
    const perAct = key => Math.round((totals[key] / count) * 12 * 10) / 10;
    return {
        fights: count,
        totals,
        averagesPerFight: {
            cinders: perFight('cinders'),
            flasks: perFight('flasks'),
            xp: perFight('xp'),
            feats: perFight('feats'),
            cards: perFight('cards'),
            relics: perFight('relics'),
            weapons: perFight('weapons'),
            armors: perFight('armors'),
        },
        expectedPerAct: {
            cinders: perAct('cinders'),
            flasks: perAct('flasks'),
            xp: perAct('xp'),
            feats: perAct('feats'),
            cards: perAct('cards'),
            relics: perAct('relics'),
            weapons: perAct('weapons'),
            armors: perAct('armors'),
        },
    };
}

const {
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
            source: drop.source || '',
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
            upgraded: false,
        });
        const def = registries.cards.get(drop.id);
        applied.push({
            kind: spoilKinds.card,
            id: drop.id,
            name: def?.name || drop.id,
            source: drop.source || '',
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
            source: drop.source || '',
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
            source: drop.source || '',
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
