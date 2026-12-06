// A setup gives each enemy its own starting statuses; a setup-wide list from an old save is
// still read and still reaches every enemy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { SettleQueue } from '../src/engine/combat.js';
import { ApplyEnemyStatuses, FightSetupPlan } from '../src/dev/fightSetup.js';

const SEED = 11;
const CLASS_ID = 'reaver';
const ENEMY_ID = 'wanderingSoldier';
const EXPANSION_VERSION = 2;
const STATUS = 'burn';
const STACKS = 2;
const FIRST = 0;
const SECOND = 1;

function soldiers(extra = {})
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
        enemyIds: [ENEMY_ID, ENEMY_ID],
        ...extra,
    });
}

function setupWith(first, second)
{
    return {
        enemies: [
            {
                enemy: ENEMY_ID,
                count: 1,
                statuses: first,
            },
            {
                enemy: ENEMY_ID,
                count: 1,
                statuses: second,
            },
        ],
    };
}

const burn = [{ status: STATUS, stacks: STACKS }];

test('a status on the first enemy only stays on the first enemy', () =>
{
    const combat = soldiers();
    const plan = FightSetupPlan(setupWith(burn, []));
    ApplyEnemyStatuses(combat, plan.enemyStatusRows, SettleQueue);
    assert.equal(combat.enemies[FIRST].statuses[STATUS]?.stacks, STACKS);
    assert.equal(combat.enemies[SECOND].statuses[STATUS], undefined);
});

test('a status on the second enemy only survives', () =>
{
    const combat = soldiers();
    const plan = FightSetupPlan(setupWith([], burn));
    ApplyEnemyStatuses(combat, plan.enemyStatusRows, SettleQueue);
    assert.equal(combat.enemies[FIRST].statuses[STATUS], undefined);
    assert.equal(combat.enemies[SECOND].statuses[STATUS]?.stacks, STACKS);
});

test('an old setup-wide list still reaches every enemy through the fight start', () =>
{
    const plan = FightSetupPlan({
        ...setupWith([], []),
        enemyStatuses: burn,
    });
    const combat = soldiers({ enemyStatuses: plan.enemyStatuses });
    assert.equal(combat.enemies[FIRST].statuses[STATUS]?.stacks, STACKS);
    assert.equal(combat.enemies[SECOND].statuses[STATUS]?.stacks, STACKS);
});
