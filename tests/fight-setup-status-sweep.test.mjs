// Every status in the registry, set on the player and on an enemy, survives a save and a load
// at its exact total, opening turn included.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { dispatch } from '../src/engine/combat.js';
import debugRegistry from '../src/engine/debugActions.json' with { type: 'json' };
import { RevertOf } from '../src/engine/debugActions.js';
import { StackPoolPart } from '../src/model/features/stackPool.js';
import { getStacks, SetStatusTotal, StatusState } from '../src/engine/statuses.js';
import { DescribeFight } from '../src/dev/studioDebugDescribe.js';
import { FightSetupOf } from '../tools/score-studio/studio/playDebug/bossSetup.js';
import { FightSetupHooks, FightSetupPlan } from '../src/dev/fightSetup.js';

const SEED = 11;
const CLASS_ID = 'reaver';
const ENEMY_ID = 'wanderingSoldier';
const EXPANSION_VERSION = 2;
const SWEPT_TOTAL = 3;
const SHORT_DURATION = 1;
const SWEPT_POOL_POINTS = 5;
const GROWN_METER_MAX = 4;
const FIRST = 0;
const FIX_CORE_PROFILE = { formatVersion: 1, modules: { effects: { fixCoreVersion: 1 } } };
const RECORDING = {
    seed: String(SEED),
    params: {},
};

function fight(registries, extra = {})
{
    const run = createRunState({
        registries,
        classId: CLASS_ID,
        seed: SEED,
        combatExpansionVersion: EXPANSION_VERSION,
    });
    run.gameProfile = FIX_CORE_PROFILE;
    return createRunCombat({
        registries,
        run,
        rng: createRng(SEED),
        enemyIds: [ENEMY_ID],
        ...extra,
    });
}

// What a fighter holds that a save must bring back: the swept status (total, turns left, meter),
// HP and energy.
function viewOf(fighter, statusId)
{
    return {
        total: getStacks(fighter, statusId),
        duration: fighter.statuses[statusId]?.duration,
        meter: fighter.statuses[statusId]?.meter,
        linked: StatusState(fighter, statusId)?.linked,
        hp: fighter.hp,
        maxHp: fighter.maxHp,
        energy: fighter.energy,
    };
}

function mismatchesFor(registries, statusId)
{
    const source = fight(registries);
    const fighters = (combat) => [combat.player, combat.enemies[FIRST]];
    fighters(source).forEach((fighter) =>
    {
        SetStatusTotal(source, fighter, statusId, SWEPT_TOTAL);
        const held = fighter.statuses[statusId];
        if (held?.duration !== undefined)
        {
            held.duration = SHORT_DURATION;
        }
        if (held?.meter)
        {
            held.meter.max += GROWN_METER_MAX;
        }
        const pool = StackPoolPart(statusId);
        if (pool)
        {
            fighter[pool.field] = SWEPT_POOL_POINTS;
        }
    });
    const setup = FightSetupOf(DescribeFight(source), RECORDING, 'fight_x', 'Saved');
    const loaded = fight(registries, FightSetupHooks(FightSetupPlan(setup)));
    return fighters(loaded)
        .map((fighter, index) => ({
            status: statusId,
            side: index === FIRST ? 'player' : 'enemy',
            held: viewOf(fighter, statusId),
            saved: viewOf(fighters(source)[index], statusId),
        }))
        .filter((entry) => JSON.stringify(entry.held) !== JSON.stringify(entry.saved));
}

test('every registry status reloads at its saved total on both sides', () =>
{
    const registries = createRegistries(contentBundle);
    const wrong = registries.statuses.ids().flatMap((id) => mismatchesFor(registries, id));
    assert.deepEqual(wrong, []);
});

// Removing a status and taking the removal back leaves the fighter holding what it held.
test('every registry status comes back whole after Remove status and its revert', () =>
{
    const registries = createRegistries(contentBundle);
    const wrong = registries.statuses.ids().flatMap((statusId) =>
    {
        const combat = fight(registries);
        const enemy = combat.enemies[FIRST];
        SetStatusTotal(combat, enemy, statusId, SWEPT_TOTAL);
        const pool = StackPoolPart(statusId);
        if (pool)
        {
            enemy[pool.field] = SWEPT_POOL_POINTS;
        }
        if (enemy.statuses[statusId].duration !== undefined)
        {
            enemy.statuses[statusId].duration = SHORT_DURATION;
        }
        if (enemy.statuses[statusId].meter)
        {
            enemy.statuses[statusId].meter.max += GROWN_METER_MAX;
        }
        const intent = {
            type: debugRegistry.intentType,
            action: 'removeStatus',
            args: {
                targetId: enemy.id,
                status: statusId,
            },
        };
        const before = viewOf(enemy, statusId);
        const back = RevertOf(combat, intent);
        dispatch(combat, intent);
        dispatch(combat, back);
        const after = viewOf(enemy, statusId);
        return JSON.stringify(before) === JSON.stringify(after)
            ? []
            : [{ statusId, before, after }];
    });
    assert.deepEqual(wrong, []);
});
