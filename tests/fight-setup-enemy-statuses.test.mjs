// A setup's per-enemy statuses are absolute totals that replace what the fight start gave; the
// old setup-wide `enemyStatuses` list stays additive.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { applyStatus, decayAtTurnEnd, getStacks, SetStatusTotal } from '../src/engine/statuses.js';
import { DescribeFight } from '../src/dev/studioDebugDescribe.js';
import { FightSetupOf } from '../tools/score-studio/studio/playDebug/bossSetup.js';
import {
    FighterStatusRows,
    FightSetupHooks,
    FightSetupPlan,
    RestoreFighterStatuses,
} from '../src/dev/fightSetup.js';

const SEED = 11;
const CLASS_ID = 'reaver';
const SOLDIER_ID = 'wanderingSoldier';
const GUARDED_ID = 'stitchCrab';
const EXPANSION_VERSION = 2;
const BURN = 'burn';
const BARRIER = 'barrier';
const SKIP_TURN_STATUS = 'entombed';
const SKIP_INTENT = 'staggered';
const STATUS_STACKS = 1;
const BURN_STACKS = 2;
const FIRST = 0;
const SECOND = 1;
const SAVE_LOAD_ROUNDS = 3;
const RECORDING = {
    seed: String(SEED),
    params: {},
};

function fight(enemyIds, extra = {}, gameProfile = null)
{
    const registries = createRegistries(contentBundle);
    const run = createRunState({
        registries,
        classId: CLASS_ID,
        seed: SEED,
        combatExpansionVersion: EXPANSION_VERSION,
    });
    if (gameProfile)
    {
        run.gameProfile = gameProfile;
    }
    return createRunCombat({
        registries,
        run,
        rng: createRng(SEED),
        enemyIds,
        ...extra,
    });
}

function totalsOf(enemy)
{
    return Object.fromEntries(
        Object.entries(enemy.statuses)
            .map(([status, held]) => [status, held.stacks]),
    );
}

function savedLinesOf(combat)
{
    return combat.enemies.map((enemy) => (
        {
            enemy: enemy.id,
            hp: enemy.hp,
            maxHp: enemy.maxHp,
            statuses: Object.entries(enemy.statuses)
                .map(([status, held]) => ({ status, stacks: held.stacks })),
        }
    ));
}

function saveThenLoad(combat, enemyIds)
{
    const description = { classId: CLASS_ID, enemies: savedLinesOf(combat) };
    const setup = FightSetupOf(description, RECORDING, 'fight_x', 'Saved');
    return fight(enemyIds, FightSetupHooks(FightSetupPlan(setup)));
}

test('an unmodified fight keeps its statuses through every save and load', () =>
{
    const enemyIds = [GUARDED_ID];
    let combat = fight(enemyIds);
    const before = totalsOf(combat.enemies[FIRST]);
    assert.ok(before[BARRIER] > 0, 'the enemy starts with a barrier');
    for (let round = 0; round < SAVE_LOAD_ROUNDS; round += 1)
    {
        combat = saveThenLoad(combat, enemyIds);
        assert.deepEqual(totalsOf(combat.enemies[FIRST]), before);
    }
});

test('a saved status loads as exactly its saved total', () =>
{
    const combat = fight([SOLDIER_ID, SOLDIER_ID]);
    RestoreFighterStatuses(combat, [null, ...[[{ status: BURN, stacks: BURN_STACKS }], []]]);
    assert.equal(combat.enemies[FIRST].statuses[BURN].stacks, BURN_STACKS);
    assert.equal(combat.enemies[SECOND].statuses[BURN], undefined);
    RestoreFighterStatuses(combat, [null, ...[[{ status: BURN, stacks: BURN_STACKS }], []]]);
    assert.equal(combat.enemies[FIRST].statuses[BURN].stacks, BURN_STACKS, 'a set, not an add');
});

test('a status the fight start gave but the save lacks is cleared', () =>
{
    const combat = fight([GUARDED_ID]);
    RestoreFighterStatuses(combat, [null, ...[[]]]);
    assert.equal(combat.enemies[FIRST].statuses[BARRIER], undefined);
});

test('a line with no saved statuses leaves the fight start alone', () =>
{
    const combat = fight([GUARDED_ID]);
    const before = totalsOf(combat.enemies[FIRST]);
    RestoreFighterStatuses(combat, [null, ...[null]]);
    assert.deepEqual(totalsOf(combat.enemies[FIRST]), before);
});

test('an old setup-wide list still adds to every enemy at the fight start', () =>
{
    const plan = FightSetupPlan({
        enemies: [
            {
                enemy: SOLDIER_ID,
                count: 2,
            },
        ],
        enemyStatuses: [{ status: BURN, stacks: BURN_STACKS }],
    });
    const combat = fight([SOLDIER_ID, SOLDIER_ID], { enemyStatuses: plan.enemyStatuses });
    assert.equal(combat.enemies[FIRST].statuses[BURN]?.stacks, BURN_STACKS);
    assert.equal(combat.enemies[SECOND].statuses[BURN]?.stacks, BURN_STACKS);
});

test('a saved status that skips the turn shows on the first intent', () =>
{
    const skipRows = [[{ status: SKIP_TURN_STATUS, stacks: STATUS_STACKS }]];
    const hooked = fight([SOLDIER_ID], {
        beforeFirstIntents: (started) => RestoreFighterStatuses(started, [null, ...skipRows]),
    });
    assert.equal(hooked.enemies[FIRST].intent.kind, SKIP_INTENT);
    const after = fight([SOLDIER_ID]);
    RestoreFighterStatuses(after, [null, ...skipRows]);
    assert.notEqual(after.enemies[FIRST].intent.kind, SKIP_INTENT, 'setting it later is too late');
});

const PROC_STATUSES = ['bleed', 'frost'];
const PROC_TOTAL = 3;
const ONE_MORE = 1;

for (const status of PROC_STATUSES)
{
    test(`a saved ${status} reloads at its total and keeps applying`, () =>
    {
        const source = fight([SOLDIER_ID]);
        SetStatusTotal(source, source.enemies[FIRST], status, PROC_TOTAL);
        const description = DescribeFight(source);
        const saved = description.enemies[FIRST].statuses;
        assert.deepEqual(saved.find((entry) => entry.status === status)?.stacks, PROC_TOTAL);
        const setup = FightSetupOf(description, RECORDING, 'fight_x', 'Saved');
        const loaded = fight([SOLDIER_ID]);
        RestoreFighterStatuses(loaded, FighterStatusRows(FightSetupPlan(setup)));
        const enemy = loaded.enemies[FIRST];
        assert.equal(getStacks(enemy, status), PROC_TOTAL, 'it reloads at the saved total');
        assert.doesNotThrow(() => applyStatus(loaded, enemy, status, ONE_MORE));
        assert.equal(getStacks(enemy, status), PROC_TOTAL + ONE_MORE, 'one more adds to it');
    });
}

const DURATION_STATUS = 'frostExposed';
const ONE_TURN_LEFT = 1;
const AUTHORED_DURATION = 2;

test('a restored duration status expires after its authored duration', () =>
{
    const combat = fight([SOLDIER_ID]);
    const enemy = combat.enemies[FIRST];
    SetStatusTotal(combat, enemy, DURATION_STATUS, STATUS_STACKS);
    assert.equal(enemy.statuses[DURATION_STATUS].duration, AUTHORED_DURATION);
    for (let turn = 1; turn < AUTHORED_DURATION; turn += 1)
    {
        decayAtTurnEnd(combat, enemy);
        assert.equal(getStacks(enemy, DURATION_STATUS), STATUS_STACKS, 'still there');
    }
    decayAtTurnEnd(combat, enemy);
    assert.equal(getStacks(enemy, DURATION_STATUS), 0, 'gone after its duration');
});

test('a restored Bleed procs as normal when applied up to its threshold', () =>
{
    const combat = fight([SOLDIER_ID]);
    const enemy = combat.enemies[FIRST];
    SetStatusTotal(combat, enemy, 'bleed', PROC_TOTAL);
    const threshold = enemy.statuses.bleed.meter.max;
    assert.doesNotThrow(() => applyStatus(combat, enemy, 'bleed', threshold - PROC_TOTAL));
    assert.equal(getStacks(enemy, 'bleed'), 0, 'the proc reset the build-up');
});

const POOL_RATING = 3;
const POISE_BARRIER = 3;
const BARRIER_POISE_EACH = 5;

test('a restored Barrier sizes the poise pool, and clearing it takes the size back', () =>
{
    const combat = fight([SOLDIER_ID]);
    const enemy = combat.enemies[FIRST];
    enemy.ratings = { poise: POOL_RATING };
    enemy.persistentPoise = {
        max: POOL_RATING,
        value: POOL_RATING,
    };
    SetStatusTotal(combat, enemy, BARRIER, POISE_BARRIER);
    const bonus = POISE_BARRIER * BARRIER_POISE_EACH;
    assert.equal(enemy.persistentPoise.barrierBonus, bonus);
    assert.ok(enemy.persistentPoise.max >= bonus, 'the pool holds the barrier points');
    RestoreFighterStatuses(combat, [null, ...[[]]]);
    assert.equal(
        enemy.persistentPoise.barrierBonus,
        undefined,
        'a cleared Barrier drops its bonus',
    );
});

const PHASE_ENEMY = 'fellWarden';
const PHASE_HP = 1;
const PHASE_MAX_HP = 120;
const LOCKED_MOVE = 'twinDaggers';

test('a saved low HP fires its passed phase before turn 1', () =>
{
    const setup = FightSetupOf(
        {
            classId: CLASS_ID,
            enemies: [
                {
                    enemy: PHASE_ENEMY,
                    hp: PHASE_HP,
                    maxHp: PHASE_MAX_HP,
                    statuses: [],
                },
            ],
        },
        RECORDING,
        'fight_x',
        'Saved',
    );
    const loaded = fight([PHASE_ENEMY], FightSetupHooks(FightSetupPlan(setup)));
    const enemy = loaded.enemies[FIRST];
    assert.equal(enemy.hp, PHASE_HP);
    assert.equal(loaded.triggerState.get(`phase:${enemy.id}:0`).fires, 1);
    assert.ok(enemy.unlockedMoves.includes(LOCKED_MOVE), 'the phase unlocked its move');
});

const RESIST_STATUS = 'bleedResist';
const RESISTED_STATUS = 'bleed';
const SAVED_PLAYER_BLEED = 2;

function playerTotalsOf(combat)
{
    return Object.fromEntries(
        Object.entries(combat.player.statuses)
            .map(([status, held]) => [status, held.stacks]),
    );
}

test('a saved player status reloads at its total even when a gain modifier resists it', () =>
{
    const source = fight([SOLDIER_ID]);
    SetStatusTotal(source, source.player, RESIST_STATUS, STATUS_STACKS);
    SetStatusTotal(source, source.player, RESISTED_STATUS, SAVED_PLAYER_BLEED);
    const description = DescribeFight(source);
    const setup = FightSetupOf(description, RECORDING, 'fight_x', 'Saved');
    const loaded = fight([SOLDIER_ID], FightSetupHooks(FightSetupPlan(setup)));
    assert.equal(getStacks(loaded.player, RESISTED_STATUS), SAVED_PLAYER_BLEED);
    assert.equal(getStacks(loaded.player, RESIST_STATUS), STATUS_STACKS);
    assert.deepEqual(playerTotalsOf(loaded), playerTotalsOf(source));
});

test('an old setup with player statuses still applies them as buffs', () =>
{
    const setup = FightSetupOf({ classId: CLASS_ID, enemies: [] }, RECORDING, 'fight_x', 'Saved');
    delete setup.player.statusTotals;
    setup.player.statuses = [{ status: RESISTED_STATUS, stacks: SAVED_PLAYER_BLEED }];
    const plan = FightSetupPlan(setup);
    assert.equal(plan.playerStatusRows, null);
    assert.deepEqual(plan.playerStatuses, setup.player.statuses);
});

const FIX_CORE_PROFILE = { formatVersion: 1, modules: { effects: { fixCoreVersion: 1 } } };
const TURN_START_STATUS = 'precision';
const SAVED_TURN_START_TOTAL = 3;

test('a saved status that decays at turn start reloads at its saved total', () =>
{
    const source = fight([SOLDIER_ID], {}, FIX_CORE_PROFILE);
    SetStatusTotal(source, source.player, TURN_START_STATUS, SAVED_TURN_START_TOTAL);
    const setup = FightSetupOf(DescribeFight(source), RECORDING, 'fight_x', 'Saved');
    const hooks = FightSetupHooks(FightSetupPlan(setup));
    const loaded = fight([SOLDIER_ID], hooks, FIX_CORE_PROFILE);
    assert.equal(getStacks(loaded.player, TURN_START_STATUS), SAVED_TURN_START_TOTAL);
});

const EXCESS_HP = 90;
const SMALL_MAX_HP = 50;

test('a saved hp above its max loads at the max', () =>
{
    const source = fight([SOLDIER_ID]);
    const setup = FightSetupOf(DescribeFight(source), RECORDING, 'fight_x', 'Saved');
    setup.player.maxHp = SMALL_MAX_HP;
    setup.player.hp = EXCESS_HP;
    const loaded = fight([SOLDIER_ID], FightSetupHooks(FightSetupPlan(setup)));
    assert.equal(loaded.player.maxHp, SMALL_MAX_HP);
    assert.equal(loaded.player.hp, SMALL_MAX_HP);
});

test('a setup saved with a duration status keeps its remaining turns', () =>
{
    const source = fight([SOLDIER_ID]);
    SetStatusTotal(source, source.enemies[FIRST], DURATION_STATUS, STATUS_STACKS);
    source.enemies[FIRST].statuses[DURATION_STATUS].duration = ONE_TURN_LEFT;
    const setup = FightSetupOf(DescribeFight(source), RECORDING, 'fight_x', 'Saved');
    const loaded = fight([SOLDIER_ID], FightSetupHooks(FightSetupPlan(setup)));
    assert.equal(loaded.enemies[FIRST].statuses[DURATION_STATUS].duration, ONE_TURN_LEFT);
});

const BAD_DURATIONS = ['2', -1, 1.5, null];

test('a saved duration that is not a whole number of turns is dropped, not loaded', () =>
{
    const source = fight([SOLDIER_ID]);
    SetStatusTotal(source, source.enemies[FIRST], DURATION_STATUS, STATUS_STACKS);
    const setup = FightSetupOf(DescribeFight(source), RECORDING, 'fight_x', 'Saved');
    BAD_DURATIONS.forEach((duration) =>
    {
        setup.enemies[FIRST].statuses[FIRST].duration = duration;
        const rows = FightSetupPlan(setup).enemyStatusRows[FIRST];
        assert.equal(Object.hasOwn(rows[FIRST], 'duration'), false);
        const loaded = fight([SOLDIER_ID], FightSetupHooks(FightSetupPlan(setup)));
        const held = loaded.enemies[FIRST].statuses[DURATION_STATUS];
        assert.ok(Number.isInteger(held.duration), 'the duration stays a whole number');
    });
});
