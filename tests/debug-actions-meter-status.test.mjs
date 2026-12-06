// Remove status and its revert read a status through the engine's accessor, so a meter status
// (Bleed, Frost, Insanity), which keeps its count in the meter, comes back as it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../src/engine/debugActions.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { dispatch } from '../src/engine/combat.js';
import { RevertOf } from '../src/engine/debugActions.js';
import { getStacks, SetStatusTotal } from '../src/engine/statuses.js';

const SEED = 11;
const CLASS_ID = 'reaver';
const ENEMY_ID = 'wanderingSoldier';
const EXPANSION_VERSION = 2;
const FIRST = 0;
const STATUS = 'bleed';
const HELD = 2;
const TYPE = registry.intentType;

function seededFight()
{
    const registries = createRegistries(contentBundle);
    const run = createRunState({
        registries,
        classId: CLASS_ID,
        seed: SEED,
        combatExpansionVersion: EXPANSION_VERSION,
    });
    return createRunCombat({
        registries,
        run,
        rng: createRng(SEED),
        enemyIds: [ENEMY_ID],
    });
}

test('reverting Remove status puts a meter status back at its count', () =>
{
    const combat = seededFight();
    const enemy = combat.enemies[FIRST];
    const act = (action, args) => dispatch(combat, {
        type: TYPE,
        action,
        args,
    });
    act('addStatus', {
        targetId: enemy.id,
        status: STATUS,
        stacks: HELD,
    });
    assert.equal(getStacks(enemy, STATUS), HELD);
    const removal = {
        targetId: enemy.id,
        status: STATUS,
    };
    const back = RevertOf(combat, {
        type: TYPE,
        action: 'removeStatus',
        args: removal,
    });
    act('removeStatus', removal);
    assert.equal(getStacks(enemy, STATUS), 0);
    dispatch(combat, back);
    assert.equal(getStacks(enemy, STATUS), HELD);
});

const RESIST_STATUS = 'bleedResist';

test('reverting a removal does not run the resistance on the restored total', () =>
{
    const combat = seededFight();
    const enemy = combat.enemies[FIRST];
    SetStatusTotal(combat, enemy, STATUS, HELD);
    SetStatusTotal(combat, enemy, RESIST_STATUS, HELD);
    const removal = {
        targetId: enemy.id,
        status: STATUS,
    };
    const back = RevertOf(combat, {
        type: TYPE,
        action: 'removeStatus',
        args: removal,
    });
    dispatch(combat, {
        type: TYPE,
        action: 'removeStatus',
        args: removal,
    });
    assert.equal(getStacks(enemy, STATUS), 0);
    dispatch(combat, back);
    assert.equal(getStacks(enemy, STATUS), HELD, 'the total is set, not applied through Clotted');
});

const DURATION_STATUS = 'frostExposed';
const REMAINING_TURNS = 1;

test('reverting a removal puts a duration status back with the turns it had left', () =>
{
    const combat = seededFight();
    const enemy = combat.enemies[FIRST];
    SetStatusTotal(combat, enemy, DURATION_STATUS, HELD);
    enemy.statuses[DURATION_STATUS].duration = REMAINING_TURNS;
    const removal = {
        targetId: enemy.id,
        status: DURATION_STATUS,
    };
    const back = RevertOf(combat, {
        type: TYPE,
        action: 'removeStatus',
        args: removal,
    });
    dispatch(combat, {
        type: TYPE,
        action: 'removeStatus',
        args: removal,
    });
    assert.equal(getStacks(enemy, DURATION_STATUS), 0);
    dispatch(combat, back);
    assert.equal(getStacks(enemy, DURATION_STATUS), HELD);
    assert.equal(enemy.statuses[DURATION_STATUS].duration, REMAINING_TURNS);
});

const POOL_STATUS = 'ward';
const POOL_STACKS = 2;
const POOL_POINTS = 7;
const FIX_CORE_PROFILE = { formatVersion: 1, modules: { effects: { fixCoreVersion: 1 } } };

function fixCoreFight()
{
    const registries = createRegistries(contentBundle);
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
    });
}

test('reverting a removed pool status puts its pool points back too', () =>
{
    const combat = fixCoreFight();
    const enemy = combat.enemies[FIRST];
    SetStatusTotal(combat, enemy, POOL_STATUS, POOL_STACKS);
    enemy.wardHp = POOL_POINTS;
    const removal = {
        targetId: enemy.id,
        status: POOL_STATUS,
    };
    const back = RevertOf(combat, {
        type: TYPE,
        action: 'removeStatus',
        args: removal,
    });
    dispatch(combat, {
        type: TYPE,
        action: 'removeStatus',
        args: removal,
    });
    assert.equal(getStacks(enemy, POOL_STATUS), 0);
    assert.equal(enemy.wardHp, undefined, 'the pool went with the status');
    dispatch(combat, back);
    assert.equal(getStacks(enemy, POOL_STATUS), POOL_STACKS);
    assert.equal(enemy.wardHp, POOL_POINTS);
});
