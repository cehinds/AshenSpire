// src/engine/crCalibration.js — general headless combat runner (`RunHeadlessCombat`) with
// pluggable AI policy (`GreedyPlayPolicy`) and empirical Difficulty Curve calibration
// (`CalibrateDifficultyCurveWithCombat`) driven by `balanceLevels.json` and `levelsConfig.json`.
import { balanceLevels } from '../content/generated/balanceLevels.js';
import { levelsConfig } from '../content/generated/levelsConfig.js';
import { createRunState } from '../model/state.js';
import { createRng } from './rng.js';
import { createRunCombat } from './runCombat.js';
import { dispatch, previewCard } from './combat.js';
import { BuildDifficultyCurve, ResolveActSeats } from '../model/enemyCR.js';

const {
    defaultAct,
    defaultFloor,
    defaultSeed,
    stepIncrement,
    zero,
    percentScale,
    roundTenths,
    minFightsPerPoint,
    maxFightsPerPoint,
    reactionDeclineChoice,
    outcomes,
    intents,
} = levelsConfig;

/** Resolves calibration settings from `balanceLevels.calibration` and `crConfig.calibration`. */
export function ResolveCalibrationConfig(crConfig = {}, overrides = null)
{
    return {
        ...balanceLevels.calibration,
        ...(crConfig?.calibration || {}),
        ...(overrides || {}),
    };
}

/** Default headless bot policy: plays the first playable card targeting the first living enemy. */
export function GreedyPlayPolicy(combat, playableEntries)
{
    const entry = playableEntries[zero];
    if (!entry)
    {
        return null;
    }
    const livingEnemy = combat.enemies.find(enemy => (enemy.hp ?? zero) > zero);
    const targetId = entry.preview.needsTarget
        ? livingEnemy?.id
        : undefined;
    return {
        cardInstanceId: entry.instance.instanceId,
        targetId,
    };
}

function combatHasEnded(combat)
{
    return Boolean(
        combat.result
        || combat.outcome
        || combat.phase === outcomes.victory
        || combat.phase === outcomes.defeat
        || (combat.player?.hp ?? zero) <= zero
        || combat.enemies.every(enemy => (enemy.hp ?? zero) <= zero),
    );
}

function playableHandEntries(combat)
{
    const playable = [];
    for (const instance of [...(combat.piles?.hand || [])])
    {
        try
        {
            const preview = previewCard(combat, instance.instanceId);
            if (preview?.playable)
            {
                playable.push({
                    instance,
                    preview,
                });
            }
        }
        catch
        {
            // Skip cards that cannot be previewed in the current combat phase.
        }
    }
    return playable;
}

function resolveCombatOutcome(combat, won)
{
    if (won)
    {
        return outcomes.victory;
    }
    const playerDown = (combat.player?.hp ?? zero) <= zero;
    return playerDown
        ? outcomes.defeat
        : outcomes.timeout;
}

/**
 * Runs a single deterministic headless combat with an injectable `policy`.
 * Reusable across CR calibration, Card CP benchmarking, Deck probes, and automated tests.
 */
export function RunHeadlessCombat({
    registries,
    encounter,
    act = defaultAct,
    floor = defaultFloor,
    classId = balanceLevels.calibration.defaultClassId,
    seed = defaultSeed,
    maxTurns = balanceLevels.calibration.maxTurns,
    playLimitPerTurn = balanceLevels.calibration.playLimitPerTurn,
    reactionGuardLimit = balanceLevels.calibration.reactionGuardLimit,
    reactionsEnabled = balanceLevels.calibration.reactionsEnabled,
    policy = GreedyPlayPolicy,
    profileMeta = null,
})
{
    const runArgs = {
        registries,
        classId,
        seed,
    };
    if (profileMeta)
    {
        runArgs.profileMeta = profileMeta;
    }
    const run = createRunState(runArgs);
    run.actNumber = act;
    run.floor = floor;
    const startHp = run.hp;
    const combat = createRunCombat({
        registries,
        run,
        rng: createRng(seed),
        enemyIds: encounter.enemies,
        encounter,
    });
    dispatch(
        combat,
        {
            type: intents.setReactions,
            enabled: reactionsEnabled,
        },
    );

    let turns = zero;
    let cardsPlayed = zero;
    while (!combatHasEnded(combat) && turns < maxTurns)
    {
        turns += stepIncrement;
        let playsThisTurn = zero;
        while (!combatHasEnded(combat) && playsThisTurn < playLimitPerTurn)
        {
            const playable = playableHandEntries(combat);
            const decision = playable.length > zero
                ? policy(combat, playable)
                : null;
            if (!decision?.cardInstanceId)
            {
                break;
            }
            let result = null;
            try
            {
                const playAction = {
                    type: intents.playCard,
                    cardInstanceId: decision.cardInstanceId,
                };
                if (decision.targetId)
                {
                    playAction.targetId = decision.targetId;
                }
                result = dispatch(combat, playAction);
            }
            catch
            {
                break;
            }
            if (result?.error)
            {
                break;
            }
            playsThisTurn += stepIncrement;
            cardsPlayed += stepIncrement;
        }
        if (!combatHasEnded(combat))
        {
            try
            {
                dispatch(combat, { type: intents.endTurn });
            }
            catch
            {
                break;
            }
            let reactionGuard = zero;
            const hasPendingReaction = () => (
                !combatHasEnded(combat)
                && Boolean(combat.pendingReaction)
                && reactionGuard < reactionGuardLimit
            );
            while (hasPendingReaction())
            {
                try
                {
                    dispatch(
                        combat,
                        {
                            type: intents.chooseReaction,
                            choiceId: reactionDeclineChoice,
                        },
                    );
                }
                catch
                {
                    break;
                }
                reactionGuard += stepIncrement;
            }
        }
    }

    const won = combat.result === outcomes.victory
        || combat.outcome === outcomes.victory
        || combat.phase === outcomes.victory
        || combat.enemies.every(enemy => (enemy.hp ?? zero) <= zero);
    const hpLost = Math.max(zero, startHp - Math.max(zero, combat.player?.hp ?? zero));
    return {
        won,
        turns,
        hpLost,
        cardsPlayed,
        outcome: resolveCombatOutcome(combat, won),
    };
}

/**
 * Calibrates the Act 1-3 difficulty curve against real headless combat runs.
 * Enriches each curve point with `empirical` win rate, turns, and HP lost metrics.
 */
export function CalibrateDifficultyCurveWithCombat(
    encounters,
    enemiesById,
    {
        registries,
        crConfig = {},
        pool = null,
        classId = null,
        fightsPerPoint = null,
        maxTurns = null,
        seed = defaultSeed,
        policy = GreedyPlayPolicy,
        profileMeta = null,
    } = {},
)
{
    const cfg = ResolveCalibrationConfig(crConfig);
    const activePool = pool || cfg.defaultPool;
    const activeClass = classId || cfg.defaultClassId;
    const activeMaxTurns = Number.isFinite(maxTurns)
        ? maxTurns
        : cfg.maxTurns;
    const perPoint = Math.max(
        minFightsPerPoint,
        Math.min(maxFightsPerPoint, Math.floor(fightsPerPoint ?? cfg.fightsPerPoint)),
    );

    const baseCurve = BuildDifficultyCurve(
        encounters,
        enemiesById,
        {
            crConfig,
            pool: activePool,
        },
    );
    if (!registries)
    {
        return baseCurve;
    }
    const calibratedRegistries = {
        ...registries,
        balance: {
            ...(registries.balance || {}),
            levels: crConfig,
        },
    };
    const { seatByAct } = ResolveActSeats(crConfig);
    const maxAct = Math.max(defaultAct, ...Object.keys(seatByAct).map(Number));

    return baseCurve.map((point, pointIdx) =>
    {
        const seat = seatByAct[point.act];
        const actEncounters = encounters.filter(
            encounter => encounter.pool === activePool
                && (encounter.seat === seat || (point.act === maxAct && !encounter.seat))
                && Array.isArray(encounter.enemies)
                && encounter.enemies.length > zero,
        );
        if (!actEncounters.length)
        {
            return {
                ...point,
                empirical: {
                    sampleFights: zero,
                    winRatePct: zero,
                    avgTurns: zero,
                    avgHpLost: zero,
                },
            };
        }
        let wins = zero;
        let totalTurns = zero;
        let totalHpLost = zero;
        for (let fightIdx = zero; fightIdx < perPoint; fightIdx += stepIncrement)
        {
            const enc = actEncounters[fightIdx % actEncounters.length];
            const res = RunHeadlessCombat({
                registries: calibratedRegistries,
                encounter: enc,
                act: point.act,
                floor: point.floor,
                classId: activeClass,
                seed: seed + pointIdx * cfg.seedPointStride + fightIdx * cfg.seedFightStride,
                maxTurns: activeMaxTurns,
                playLimitPerTurn: cfg.playLimitPerTurn,
                reactionGuardLimit: cfg.reactionGuardLimit,
                reactionsEnabled: cfg.reactionsEnabled,
                policy,
                profileMeta,
            });
            if (res.won)
            {
                wins += stepIncrement;
            }
            totalTurns += res.turns;
            totalHpLost += res.hpLost;
        }
        return {
            ...point,
            empirical: {
                sampleFights: perPoint,
                winRatePct: Math.round((wins / perPoint) * percentScale),
                avgTurns: Math.round((totalTurns / perPoint) * roundTenths) / roundTenths,
                avgHpLost: Math.round((totalHpLost / perPoint) * roundTenths) / roundTenths,
            },
        };
    });
}
