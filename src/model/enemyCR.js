// src/model/enemyCR.js — pure, headless Enemy Challenge Rating (CR) scorer,
// Floor/Act Encounter Budget validator, Auto-Adjust & Batch Rebalance solver (with Boss Lock),
// and Floor-by-Floor Difficulty Curve builder.
import { balanceLevels } from '../content/generated/balanceLevels.js';
import { levelsConfig } from '../content/generated/levelsConfig.js';
import { EvaluateFormula } from './formulaEngine.js';

const {
    flags: LEVEL_FLAGS,
    formulas: LEVEL_FORMULAS,
    crBreakdownKeys: BREAKDOWN_KEYS,
} = levelsConfig;

export const PROGRESSION_MODES = Object.freeze([
    levelsConfig.progressionModes.floorStep,
    levelsConfig.progressionModes.crBudget,
]);

export const DEFAULT_CR_FORMULA = Object.freeze({
    ...balanceLevels.crFormula,
});

export const DEFAULT_CR_BUDGETS = Object.freeze({
    ...balanceLevels.crBudgets,
});

export const DEFAULT_AUTO_ADJUST_CLAMPS = Object.freeze({
    ...balanceLevels.autoAdjust,
});

/** Resolves act-number -> seat-id and seat-id -> act-number maps from `crConfig.actSeats`. */
export function ResolveActSeats(crConfig = {})
{
    const raw = crConfig?.actSeats && typeof crConfig.actSeats === 'object'
        ? crConfig.actSeats
        : balanceLevels.actSeats;
    const seatByAct = {};
    const actBySeat = {};
    for (const [actKey, seatId] of Object.entries(raw || {}))
    {
        const actNum = Number(actKey);
        const validAct = Number.isInteger(actNum) && actNum > levelsConfig.zero;
        const validSeat = typeof seatId === 'string' && seatId.length > levelsConfig.zero;
        if (validAct && validSeat)
        {
            seatByAct[actNum] = seatId;
            actBySeat[seatId] = actNum;
        }
    }
    return { seatByAct, actBySeat };
}

/** Resolves `(act, floor)` for an encounter using `crConfig.actSeats`. */
export function ResolveEncounterActFloor(encounter, crConfig = {})
{
    const { actBySeat, seatByAct } = ResolveActSeats(crConfig);
    const maxAct = Math.max(levelsConfig.defaultAct, ...Object.keys(seatByAct).map(Number));
    const act = actBySeat[encounter?.seat] || maxAct;
    const floor = encounter?.floorBand?.min || levelsConfig.defaultFloor;
    return { act, floor };
}

/** Merges balanceLevels, crConfig, and caller overrides into one auto-adjust config. */
export function ResolveAutoAdjustConfig(crConfig = {}, overrides = null)
{
    return {
        ...DEFAULT_AUTO_ADJUST_CLAMPS,
        ...(crConfig?.autoAdjust || {}),
        ...(overrides || {}),
    };
}

function averageHp(enemyDef)
{
    const { fallbackStats, zero, stepIncrement } = levelsConfig;
    if (Array.isArray(enemyDef?.hp) && enemyDef.hp.length >= fallbackStats.hpPairCount)
    {
        const low = Number(enemyDef.hp[zero]);
        const high = Number(enemyDef.hp[stepIncrement]);
        return (low + high) / fallbackStats.hpPairCount;
    }
    if (Number.isFinite(enemyDef?.hp))
    {
        return Number(enemyDef.hp);
    }
    if (Number.isFinite(enemyDef?.maxHp))
    {
        return Number(enemyDef.maxHp);
    }
    return fallbackStats.hp;
}

function summarizeMoves(enemyDef)
{
    const {
        fallbackStats,
        moveOps,
        stepIncrement,
        zero,
    } = levelsConfig;
    const moves = Object.values(enemyDef?.moves || {});
    if (moves.length === zero)
    {
        return {
            avgDamage: fallbackStats.avgDamage,
            avgBlock: fallbackStats.avgBlock,
            avgStatus: fallbackStats.avgStatus,
        };
    }
    let totalWeight = zero;
    let damageSum = zero;
    let blockSum = zero;
    let statusSum = zero;
    for (const move of moves)
    {
        const weight = Number.isFinite(move?.weight) && move.weight > zero
            ? move.weight
            : stepIncrement;
        totalWeight += weight;
        const hits = Number.isFinite(move?.hits) && move.hits > zero
            ? move.hits
            : stepIncrement;
        const dmg = (Number(move?.damage) || zero) * hits;
        const blk = Number(move?.block) || zero;
        let effDmg = zero;
        let effBlk = zero;
        let effStatus = zero;
        for (const eff of move?.effects || [])
        {
            if (eff?.op === moveOps.damage)
            {
                const effHits = Number(eff.hits) || stepIncrement;
                effDmg += (Number(eff.amount) || zero) * effHits;
            }
            else if (eff?.op === moveOps.block)
            {
                effBlk += Number(eff.amount) || zero;
            }
            else if (eff?.op === moveOps.applyStatus || eff?.op === moveOps.buildup)
            {
                effStatus += Number(eff.stacks ?? eff.amount) || stepIncrement;
            }
        }
        damageSum += (dmg + effDmg) * weight;
        blockSum += (blk + effBlk) * weight;
        statusSum += effStatus * weight;
    }
    const denom = Math.max(stepIncrement, totalWeight);
    return {
        avgDamage: damageSum / denom,
        avgBlock: blockSum / denom,
        avgStatus: statusSum / denom,
    };
}

function sumAttributes(enemyDef)
{
    const { zero } = levelsConfig;
    const attrs = enemyDef?.attributes || enemyDef?.stats?.attributes || {};
    return Object.values(attrs).reduce((sum, val) => sum + (Number(val) || zero), zero);
}

function countTraits(enemyDef)
{
    const { largeSizes, stepIncrement, zero } = levelsConfig;
    let count = zero;
    if (Array.isArray(enemyDef?.phases))
    {
        count += enemyDef.phases.length;
    }
    if (Array.isArray(enemyDef?.behaviour?.phases))
    {
        count += enemyDef.behaviour.phases.length;
    }
    if (Array.isArray(enemyDef?.relics))
    {
        count += enemyDef.relics.length;
    }
    if (Array.isArray(enemyDef?.defaultRelics))
    {
        count += enemyDef.defaultRelics.length;
    }
    if (largeSizes.includes(enemyDef?.size))
    {
        count += stepIncrement;
    }
    return count;
}

function crBand(cr)
{
    const bands = levelsConfig.crBands;
    for (const band of bands)
    {
        if (band.maxExclusive === null || cr < band.maxExclusive)
        {
            return band.label;
        }
    }
    return bands[bands.length - levelsConfig.stepIncrement].label;
}

function roundTenth(value)
{
    const tenths = levelsConfig.roundTenths;
    return Math.round(value * tenths) / tenths;
}

/**
 * Compute an enemy's Challenge Rating (CR) with an itemized breakdown and optional manual override.
 */
export function ComputeEnemyCR(
    enemyDef,
    {
        level = levelsConfig.defaultLevel,
        hpMult = levelsConfig.defaultHpMult,
        damageMult = levelsConfig.defaultDamageMult,
        crConfig = {},
        deckCp = levelsConfig.zero,
    } = {},
)
{
    const {
        crBreakdownLabels: labels,
        defaultDamageMult,
        defaultHpMult,
        defaultLevel,
        fallbackPerLevel,
        stepIncrement,
        unknownEnemyId,
        zero,
    } = levelsConfig;
    const weights = {
        ...DEFAULT_CR_FORMULA,
        ...(crConfig.crFormula || crConfig),
    };
    const scaling = crConfig.enemyScaling || {};
    const extraLevels = Math.max(zero, (Number(level) || defaultLevel) - defaultLevel);

    const hpStep = Number(scaling.hp?.perLevel) || fallbackPerLevel.hp;
    const poiseStep = Number(scaling.poise?.perLevel) || fallbackPerLevel.poise;
    const dmgStep = Number(scaling.damage?.perLevel) || fallbackPerLevel.damage;
    const blkStep = Number(scaling.block?.perLevel) || fallbackPerLevel.block;

    const baseHp = averageHp(enemyDef) + extraLevels * hpStep;
    const effectiveHp = Math.max(
        stepIncrement,
        Math.round(baseHp * (Number(hpMult) || defaultHpMult)),
    );
    const rawPoise = Number(enemyDef?.poiseMax ?? enemyDef?.stats?.poiseMax) || zero;
    const poise = Math.max(zero, Math.round(rawPoise + extraLevels * poiseStep));
    const attrTotal = sumAttributes(enemyDef) + extraLevels;
    const moves = summarizeMoves(enemyDef);
    const activeDmgMult = Number(damageMult) || defaultDamageMult;
    const effectiveDmg = (moves.avgDamage + extraLevels * dmgStep) * activeDmgMult;
    const effectiveBlk = moves.avgBlock + extraLevels * blkStep;
    const traitCount = countTraits(enemyDef);

    const breakdown = [
        {
            key: BREAKDOWN_KEYS.hp,
            label: labels.hp,
            raw: effectiveHp,
            weight: weights.hpWeight,
            contribution: effectiveHp * weights.hpWeight,
        },
        {
            key: BREAKDOWN_KEYS.poise,
            label: labels.poise,
            raw: poise,
            weight: weights.poiseWeight,
            contribution: poise * weights.poiseWeight,
        },
        {
            key: BREAKDOWN_KEYS.attributes,
            label: labels.attributes,
            raw: attrTotal,
            weight: weights.attributeWeight,
            contribution: attrTotal * weights.attributeWeight,
        },
        {
            key: BREAKDOWN_KEYS.damage,
            label: labels.damage,
            raw: roundTenth(effectiveDmg),
            weight: weights.damageWeight,
            contribution: effectiveDmg * weights.damageWeight,
        },
        {
            key: BREAKDOWN_KEYS.block,
            label: labels.block,
            raw: roundTenth(effectiveBlk),
            weight: weights.blockWeight,
            contribution: effectiveBlk * weights.blockWeight,
        },
        {
            key: BREAKDOWN_KEYS.status,
            label: labels.status,
            raw: roundTenth(moves.avgStatus),
            weight: weights.statusWeight,
            contribution: moves.avgStatus * weights.statusWeight,
        },
        {
            key: BREAKDOWN_KEYS.deckCp,
            label: labels.deckCp,
            raw: roundTenth(deckCp),
            weight: weights.deckCpWeight,
            contribution: deckCp * weights.deckCpWeight,
        },
        {
            key: BREAKDOWN_KEYS.traits,
            label: labels.traits,
            raw: traitCount,
            weight: weights.traitWeight,
            contribution: traitCount * weights.traitWeight,
        },
    ].map(part => ({
        ...part,
        contribution: roundTenth(part.contribution),
    }));

    const rawCr = roundTenth(
        breakdown.reduce((sum, part) => sum + part.contribution, zero),
    );
    const overrideMap = crConfig.overrides || {};
    const overrideVal = Number.isFinite(overrideMap[enemyDef?.id])
        ? Number(overrideMap[enemyDef.id])
        : null;
    const manual = Number.isFinite(enemyDef?.crOverride)
        ? Number(enemyDef.crOverride)
        : overrideVal;
    const cr = manual !== null
        ? manual
        : rawCr;

    return {
        enemyId: enemyDef?.id || unknownEnemyId,
        cr,
        rawCr,
        manualOverride: manual,
        band: crBand(cr),
        effectiveHp,
        avgDamage: roundTenth(effectiveDmg),
        breakdown,
    };
}

/** Resolve the Target Combined CR budget for `(act, floor, pool)`. */
export function FloorCRBudget(
    crConfig = {},
    {
        act = levelsConfig.defaultAct,
        floor = levelsConfig.defaultFloor,
        pool = levelsConfig.defaultPool,
    } = {},
)
{
    const {
        defaultAct,
        defaultActCount,
        defaultFloor,
        zero,
    } = levelsConfig;
    const clampedAct = Math.max(defaultAct, Math.min(defaultActCount, Number(act) || defaultAct));
    const actKey = `act${clampedAct}`;
    const budgets = crConfig.crBudgets || DEFAULT_CR_BUDGETS;
    const base = budgets[actKey]?.[pool]
        || DEFAULT_CR_BUDGETS[actKey]?.[pool]
        || DEFAULT_CR_BUDGETS.act1.normal;
    const floorStep = Math.max(zero, (Number(floor) || defaultFloor) - defaultFloor);
    const slope = Number(base.perFloorSlope) || zero;
    const shift = floorStep * slope;
    return {
        min: Math.round(base.min + shift),
        target: Math.round(base.target + shift),
        max: Math.round(base.max + shift),
        minEnemies: base.minEnemies ?? levelsConfig.minEnemyCountFallback,
        maxEnemies: base.maxEnemies ?? levelsConfig.maxEnemyCountFallback,
    };
}

/** Whether an encounter is protected from batch auto-rebalance (Bosses locked by default). */
export function IsEncounterLocked(encounter, crConfig = {})
{
    const explicit = crConfig.lockedEncounters || {};
    if (Object.hasOwn(explicit, encounter?.id))
    {
        return Boolean(explicit[encounter.id]);
    }
    if (typeof encounter?.locked === 'boolean')
    {
        return encounter.locked;
    }
    return encounter?.pool === levelsConfig.bossPool;
}

/** Evaluate an encounter's Combined CR against its floor's target CR budget. */
export function EvaluateEncounterCR(
    encounter,
    enemiesById,
    {
        act = levelsConfig.defaultAct,
        floor = levelsConfig.defaultFloor,
        crConfig = {},
        adjustment = null,
    } = {},
)
{
    const {
        defaultAct,
        defaultDamageMult,
        defaultHpMult,
        defaultLevel,
        defaultPool,
        floorsPerLevelStep,
        levelsPerActStep,
        statusIds,
        unknownEnemyId,
        zero,
    } = levelsConfig;
    const pool = encounter?.pool || defaultPool;
    const budget = FloorCRBudget(crConfig, { act, floor, pool });
    const adj = adjustment || crConfig.encounterAdjustments?.[encounter?.id] || {};
    const hpMult = Number.isFinite(adj.hpMult)
        ? adj.hpMult
        : defaultHpMult;
    const damageMult = Number.isFinite(adj.damageMult)
        ? adj.damageMult
        : defaultDamageMult;
    const level = Number.isFinite(adj.level)
        ? adj.level
        : EvaluateFormula(LEVEL_FORMULAS.encounterLevel, {
            act,
            floor,
            defaultAct,
            defaultLevel,
            levelsPerActStep,
            floorsPerLevelStep,
        });

    const enemyIds = Array.isArray(adj.enemies) && adj.enemies.length > zero
        ? adj.enemies
        : (encounter?.enemies || []);

    const members = enemyIds.map(id =>
    {
        const def = enemiesById instanceof Map
            ? enemiesById.get(id)
            : enemiesById?.[id];
        return ComputeEnemyCR(def || { id }, {
            level,
            hpMult,
            damageMult,
            crConfig,
        });
    });

    const combinedCr = roundTenth(members.reduce((sum, item) => sum + item.cr, zero));
    const status = combinedCr < budget.min
        ? statusIds.underTuned
        : combinedCr > budget.max
            ? statusIds.overTuned
            : statusIds.onTarget;

    return {
        encounterId: encounter?.id || unknownEnemyId,
        pool,
        act,
        floor,
        locked: IsEncounterLocked(encounter, crConfig),
        enemyCount: members.length,
        members,
        combinedCr,
        budget,
        status,
        deltaFromTarget: roundTenth(combinedCr - budget.target),
        hpMult,
        damageMult,
        level,
    };
}

function selectCandidateEnemyId(
    members,
    squad,
    strategy,
    gap,
    pickCandidate,
)
{
    if (typeof pickCandidate === 'function')
    {
        return pickCandidate({
            members,
            squad,
            strategy,
            gap,
        });
    }
    if (!members.length)
    {
        return squad[levelsConfig.zero] || null;
    }
    const strategies = levelsConfig.compositionStrategies;
    if (strategy === strategies.heaviest)
    {
        const sorted = [...members].sort((left, right) => right.cr - left.cr);
        return sorted[levelsConfig.zero]?.enemyId || squad[levelsConfig.zero];
    }
    if (strategy === strategies.closestToGap)
    {
        const targetGap = Math.abs(gap);
        const sorted = [...members].sort(
            (left, right) => Math.abs(left.cr - targetGap) - Math.abs(right.cr - targetGap),
        );
        return sorted[levelsConfig.zero]?.enemyId || squad[levelsConfig.zero];
    }
    const sorted = [...members].sort((left, right) => left.cr - right.cr);
    return sorted[levelsConfig.zero]?.enemyId || squad[levelsConfig.zero];
}

function dropEnemyFromSquad(squad, candidateId)
{
    const dropIndex = squad.lastIndexOf(candidateId);
    const removeAt = dropIndex >= levelsConfig.zero
        ? dropIndex
        : squad.length - levelsConfig.stepIncrement;
    return squad.filter((_, index) => index !== removeAt);
}

/**
 * Pure squad composition tuner: adds or trims minions within `budget.minEnemies..maxEnemies`
 * when stat clamps alone cannot meet `budget.target`, stepping while distance shrinks.
 */
export function TuneSquadComposition(
    encounter,
    enemiesById,
    {
        act = levelsConfig.defaultAct,
        floor = levelsConfig.defaultFloor,
        crConfig = {},
        budget = null,
        clamps = null,
        level = levelsConfig.defaultLevel,
        strategy = null,
        pickCandidate = null,
    } = {},
)
{
    const baseSquad = [...(encounter?.enemies || [])];
    if (encounter?.pool === levelsConfig.bossPool || baseSquad.length === levelsConfig.zero)
    {
        return {
            enemies: baseSquad,
            changed: LEVEL_FLAGS.no,
        };
    }
    const pool = encounter?.pool || levelsConfig.defaultPool;
    const activeBudget = budget || FloorCRBudget(
        crConfig,
        {
            act,
            floor,
            pool,
        },
    );
    const cfg = ResolveAutoAdjustConfig(crConfig, clamps);
    const activeStrategy = strategy
        || cfg.compositionStrategy
        || levelsConfig.compositionStrategies.lightest;
    const minEnemies = Math.max(
        levelsConfig.minEnemyCountFallback,
        Number(activeBudget.minEnemies) || levelsConfig.minEnemyCountFallback,
    );
    const maxEnemies = Math.max(
        minEnemies,
        Number(activeBudget.maxEnemies) || levelsConfig.maxEnemyCountFallback,
    );

    const scoreSquad = squad => EvaluateEncounterCR(
        encounter,
        enemiesById,
        {
            act,
            floor,
            crConfig,
            adjustment: {
                hpMult: levelsConfig.defaultHpMult,
                damageMult: levelsConfig.defaultDamageMult,
                level,
                enemies: squad,
            },
        },
    );

    let squad = baseSquad;
    let currentEval = scoreSquad(squad);
    const initialRatio = currentEval.combinedCr > levelsConfig.zero
        ? activeBudget.target / currentEval.combinedCr
        : levelsConfig.defaultHpMult;
    const direction = initialRatio > cfg.maxHpMult
        ? levelsConfig.levelShiftUp
        : initialRatio < cfg.minHpMult
            ? levelsConfig.levelShiftDown
            : levelsConfig.levelShiftNone;
    if (direction === levelsConfig.levelShiftNone)
    {
        return {
            enemies: squad,
            changed: LEVEL_FLAGS.no,
        };
    }

    let changed = LEVEL_FLAGS.no;
    const canStep = () => (
        (direction > levelsConfig.zero && squad.length < maxEnemies)
        || (direction < levelsConfig.zero && squad.length > minEnemies)
    );
    while (canStep())
    {
        const gap = activeBudget.target - currentEval.combinedCr;
        const candidateId = selectCandidateEnemyId(
            currentEval.members,
            squad,
            activeStrategy,
            gap,
            pickCandidate,
        );
        if (!candidateId)
        {
            break;
        }
        const probe = direction > levelsConfig.zero
            ? [...squad, candidateId]
            : dropEnemyFromSquad(squad, candidateId);
        const probeEval = scoreSquad(probe);
        const probeDistance = Math.abs(probeEval.combinedCr - activeBudget.target);
        const currentDistance = Math.abs(currentEval.combinedCr - activeBudget.target);
        if (probeDistance < currentDistance)
        {
            squad = probe;
            currentEval = probeEval;
            changed = LEVEL_FLAGS.yes;
        }
        else
        {
            break;
        }
    }

    return {
        enemies: squad,
        changed,
    };
}

/**
 * Auto-adjust a single unlocked encounter to hit its floor's Target Combined CR within strict clamps.
 * Locked encounters (including handcrafted Bosses by default) are NEVER mutated.
 */
export function AutoAdjustEncounter(
    encounter,
    enemiesById,
    {
        act = levelsConfig.defaultAct,
        floor = levelsConfig.defaultFloor,
        crConfig = {},
        clamps = null,
        allowCompositionChange = null,
        compositionStrategy = null,
        pickCandidate = null,
    } = {},
)
{
    const before = EvaluateEncounterCR(
        encounter,
        enemiesById,
        {
            act,
            floor,
            crConfig,
        },
    );
    if (before.locked)
    {
        return {
            encounterId: encounter.id,
            skipped: LEVEL_FLAGS.yes,
            reason: levelsConfig.reasons.locked,
            before,
            after: before,
            adjustment: crConfig.encounterAdjustments?.[encounter.id] || null,
        };
    }

    const cfg = ResolveAutoAdjustConfig(crConfig, clamps);
    const shouldTuneSquad = allowCompositionChange === null
        ? Boolean(cfg.allowCompositionChange)
        : Boolean(allowCompositionChange);

    const tunedSquad = shouldTuneSquad
        ? TuneSquadComposition(
            encounter,
            enemiesById,
            {
                act,
                floor,
                crConfig,
                budget: before.budget,
                clamps: cfg,
                level: before.level,
                strategy: compositionStrategy || cfg.compositionStrategy,
                pickCandidate,
            },
        )
        : {
            enemies: [...(encounter?.enemies || [])],
            changed: LEVEL_FLAGS.no,
        };

    const baseAdjustment = {
        hpMult: levelsConfig.defaultHpMult,
        damageMult: levelsConfig.defaultDamageMult,
        level: before.level,
    };
    if (tunedSquad.changed)
    {
        baseAdjustment.enemies = tunedSquad.enemies;
    }
    const baseEval = EvaluateEncounterCR(
        encounter,
        enemiesById,
        {
            act,
            floor,
            crConfig,
            adjustment: baseAdjustment,
        },
    );
    const ratio = baseEval.combinedCr > levelsConfig.zero
        ? before.budget.target / baseEval.combinedCr
        : levelsConfig.defaultHpMult;
    const roundScale = levelsConfig.roundHundredths;
    const hpMult = EvaluateFormula(LEVEL_FORMULAS.clampedMult, {
        rawMult: ratio,
        minMult: cfg.minHpMult,
        maxMult: cfg.maxHpMult,
        roundScale,
    });
    const rawDmgMult = EvaluateFormula(LEVEL_FORMULAS.damageMultFromRatio, {
        ratio,
        defaultDamageMult: levelsConfig.defaultDamageMult,
        damageRatioScale: cfg.damageRatioScale,
    });
    const damageMult = EvaluateFormula(LEVEL_FORMULAS.clampedMult, {
        rawMult: rawDmgMult,
        minMult: cfg.minDamageMult,
        maxMult: cfg.maxDamageMult,
        roundScale,
    });
    const levelShift = ratio > cfg.levelUpRatio
        ? levelsConfig.levelShiftUp
        : ratio < cfg.levelDownRatio
            ? levelsConfig.levelShiftDown
            : levelsConfig.levelShiftNone;
    const level = Math.max(cfg.minLevel, Math.min(cfg.maxLevel, before.level + levelShift));

    const adjustment = {
        level,
        hpMult,
        damageMult,
    };
    if (tunedSquad.changed)
    {
        adjustment.enemies = tunedSquad.enemies;
    }
    const after = EvaluateEncounterCR(
        encounter,
        enemiesById,
        {
            act,
            floor,
            crConfig,
            adjustment,
        },
    );
    return {
        encounterId: encounter.id,
        skipped: LEVEL_FLAGS.no,
        reason: null,
        compositionChanged: tunedSquad.changed,
        before,
        after,
        adjustment,
    };
}

/** Batch Auto-Rebalance across a list of encounters, protecting all locked encounters. */
export function BatchRebalanceEncounters(
    encounters,
    enemiesById,
    {
        crConfig = {},
        clamps = null,
        allowCompositionChange = null,
        compositionStrategy = null,
        pickCandidate = null,
    } = {},
)
{
    const results = [];
    const nextAdjustments = { ...(crConfig.encounterAdjustments || {}) };
    let adjustedCount = levelsConfig.zero;
    let lockedCount = levelsConfig.zero;

    for (const encounter of encounters)
    {
        const { act, floor } = ResolveEncounterActFloor(encounter, crConfig);
        const res = AutoAdjustEncounter(
            encounter,
            enemiesById,
            {
                act,
                floor,
                crConfig,
                clamps,
                allowCompositionChange,
                compositionStrategy,
                pickCandidate,
            },
        );
        results.push(res);
        if (res.skipped)
        {
            lockedCount += levelsConfig.stepIncrement;
        }
        else
        {
            adjustedCount += levelsConfig.stepIncrement;
            nextAdjustments[encounter.id] = res.adjustment;
        }
    }

    return {
        results,
        adjustedCount,
        lockedCount,
        nextAdjustments,
    };
}

/**
 * Runtime scaling resolver consulted by combat creation (`runCombat.js` / Sandbox).
 * Actively enforces BOTH Mode A (`floorStep`) and Mode B (`crBudget`).
 */
export function ResolveRuntimeProgressionScale(
    balanceLevelsCfg,
    encounter,
    enemiesById,
    {
        act = levelsConfig.defaultAct,
        floor = levelsConfig.defaultFloor,
        pool = levelsConfig.defaultPool,
    } = {},
)
{
    const {
        defaultDamageMult,
        defaultHpMult,
        progressionModes,
        zero,
    } = levelsConfig;
    if (!balanceLevelsCfg || balanceLevelsCfg.mode !== progressionModes.crBudget)
    {
        return {
            mode: progressionModes.floorStep,
            hpMult: defaultHpMult,
            damageMult: defaultDamageMult,
            levelOverride: null,
        };
    }
    const existing = encounter?.id
        ? balanceLevelsCfg.encounterAdjustments?.[encounter.id]
        : null;
    if (existing)
    {
        const hasEnemies = Array.isArray(existing.enemies)
            && existing.enemies.length > zero;
        const enemies = hasEnemies
            ? [...existing.enemies]
            : null;
        return {
            mode: progressionModes.crBudget,
            hpMult: Number.isFinite(existing.hpMult)
                ? existing.hpMult
                : defaultHpMult,
            damageMult: Number.isFinite(existing.damageMult)
                ? existing.damageMult
                : defaultDamageMult,
            levelOverride: Number.isFinite(existing.level)
                ? existing.level
                : null,
            enemies,
        };
    }
    if (!encounter || IsEncounterLocked(encounter, balanceLevelsCfg))
    {
        return {
            mode: progressionModes.crBudget,
            hpMult: defaultHpMult,
            damageMult: defaultDamageMult,
            levelOverride: null,
        };
    }
    const tuned = AutoAdjustEncounter(encounter, enemiesById, {
        act,
        floor,
        crConfig: balanceLevelsCfg,
    });
    return {
        mode: progressionModes.crBudget,
        hpMult: tuned.adjustment?.hpMult ?? defaultHpMult,
        damageMult: tuned.adjustment?.damageMult ?? defaultDamageMult,
        levelOverride: tuned.adjustment?.level ?? null,
    };
}

/** Build a floor-by-floor difficulty curve across Acts 1-3 for Studio's chart. */
export function BuildDifficultyCurve(
    encounters,
    enemiesById,
    {
        crConfig = {},
        pool = levelsConfig.defaultPool,
    } = {},
)
{
    const { seatByAct } = ResolveActSeats(crConfig);
    const acts = Object.keys(seatByAct)
        .map(Number)
        .sort((left, right) => left - right);
    const maxAct = acts[acts.length - levelsConfig.stepIncrement] || levelsConfig.defaultAct;
    const configuredFloors = crConfig?.curveFloors?.[pool]
        || levelsConfig.curveFloors?.[pool]
        || levelsConfig.curveFloors[levelsConfig.defaultPool];
    const points = [];
    for (const act of acts)
    {
        const seat = seatByAct[act];
        const actEncounters = encounters.filter(
            encounter => encounter.pool === pool
                && (encounter.seat === seat || (act === maxAct && !encounter.seat)),
        );
        for (const floor of configuredFloors)
        {
            const evals = actEncounters.map(
                encounter => EvaluateEncounterCR(
                    encounter,
                    enemiesById,
                    {
                        act,
                        floor,
                        crConfig,
                    },
                ),
            );
            const budget = FloorCRBudget(
                crConfig,
                {
                    act,
                    floor,
                    pool,
                },
            );
            const totalCr = evals.reduce(
                (sum, entry) => sum + entry.combinedCr,
                levelsConfig.zero,
            );
            const tenths = levelsConfig.roundTenths;
            const avgCr = evals.length
                ? Math.round((totalCr / evals.length) * tenths) / tenths
                : budget.target;
            const avgHp = evals.length
                ? Math.round(
                    evals.reduce(
                        (sum, entry) => sum + entry.members.reduce(
                            (memberSum, member) => memberSum + member.effectiveHp,
                            levelsConfig.zero,
                        ),
                        levelsConfig.zero,
                    ) / evals.length,
                )
                : levelsConfig.zero;
            const avgDmg = evals.length
                ? Math.round(
                    (evals.reduce(
                        (sum, entry) => sum + entry.members.reduce(
                            (memberSum, member) => memberSum + member.avgDamage,
                            levelsConfig.zero,
                        ),
                        levelsConfig.zero,
                    ) / evals.length) * levelsConfig.roundTenths,
                ) / levelsConfig.roundTenths
                : levelsConfig.zero;
            const label = pool === levelsConfig.bossPool
                ? `Act ${act} Boss`
                : `A${act} F${floor}`;
            points.push({
                label,
                act,
                floor,
                avgCr,
                targetCr: budget.target,
                avgHp,
                avgDmg,
            });
        }
    }
    return points;
}
