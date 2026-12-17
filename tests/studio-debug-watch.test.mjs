import test from 'node:test';
import assert from 'node:assert/strict';
import { WatchSnapshot } from '../src/dev/studioDebugWatch.js';
import { SafeData } from '../src/dev/studioDebugSafe.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { dispatch } from '../src/engine/combat.js';
import { applyStatus } from '../src/engine/statuses.js';

const SEED = 11;
const CLASS_ID = 'reaver';
const ENEMY_ID = 'wanderingSoldier';
const EXPANSION_VERSION = 2;
const FIRST = 0;
const FRESH_BLOCK = 0;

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

test('a snapshot has both sides, the turn and the four piles', () =>
{
    const combat = seededFight();
    const snapshot = WatchSnapshot(combat);
    assert.equal(snapshot.turn, combat.turn);
    assert.equal(snapshot.sides[FIRST].role, 'player');
    assert.equal(snapshot.sides[FIRST].hp, combat.player.hp);
    assert.equal(snapshot.sides[FIRST].block, FRESH_BLOCK);
    assert.equal(snapshot.sides[FIRST + 1].role, 'enemy');
    assert.equal(snapshot.sides[FIRST + 1].id, combat.enemies[FIRST].id);
    assert.deepEqual(Object.keys(snapshot.piles), ['draw', 'hand', 'discard', 'exhaust']);
    assert.equal(snapshot.piles.hand.length, combat.piles.hand.length);
});

test('statuses are stack counts and an enemy carries its intent', () =>
{
    const snapshot = WatchSnapshot(seededFight());
    const enemy = snapshot.sides[FIRST + 1];
    assert.ok(enemy.intent.kind);
    Object.values(snapshot.sides[FIRST].statuses).forEach((stacks) =>
    {
        assert.equal(typeof stacks, 'number');
    });
});

test('a snapshot is plain data that follows the fight', () =>
{
    const combat = seededFight();
    const before = WatchSnapshot(combat);
    const card = combat.piles.hand[FIRST];
    dispatch(combat, {
        type: 'playCard',
        cardInstanceId: card.instanceId,
        targetId: combat.enemies[FIRST].id,
    });
    const after = WatchSnapshot(combat);
    assert.deepEqual(JSON.parse(JSON.stringify(after)), after);
    assert.notDeepEqual(after.piles, before.piles);
});

test('reading a snapshot changes nothing in the fight', () =>
{
    const combat = seededFight();
    const first = JSON.stringify(combat.player);
    WatchSnapshot(combat);
    assert.equal(JSON.stringify(combat.player), first);
});

test("the snapshot carries each pile's full size beside its card list", () =>
{
    const size = 50;
    const combat = seededFight();
    combat.piles.draw = Array.from({ length: size }, (unused, index) => (
        {
            cardId: `test-card-${index}`,
            instanceId: `test-${index}`,
        }
    ));
    const snapshot = WatchSnapshot(combat);
    assert.equal(snapshot.pileCounts.draw, size);
    assert.equal(SafeData(snapshot).piles.draw.length < size, true, 'the posted list is cut');
});

const METER_STATUS = 'bleed';
const METER_TOTAL = 3;

test('a build-up status shows its total in the Watch snapshot', () =>
{
    const combat = seededFight();
    const enemy = combat.enemies[FIRST];
    applyStatus(combat, enemy, METER_STATUS, METER_TOTAL);
    const shown = WatchSnapshot(combat).sides[FIRST + 1].statuses[METER_STATUS];
    assert.equal(shown, METER_TOTAL);
});
