// Boss tools in the game: phases in the watch snapshot, live changes to a phase's threshold and
// unlocked moves, and the description of the fight a Fight setup is saved from.
import test from 'node:test';
import assert from 'node:assert/strict';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { dispatch } from '../src/engine/combat.js';
import { getStacks } from '../src/engine/statuses.js';
import { WatchSnapshot } from '../src/dev/studioDebugWatch.js';
import { CreatePatcher } from '../src/dev/studioDebugPatch.js';
import { DescribeFight } from '../src/dev/studioDebugDescribe.js';

const { toGame, kinds, reasons } = protocol.patch;
const SEED = 11;
const FIRST = 0;
const registries = createRegistries(contentBundle);
const BOSS_ID = registries.enemies.all().find((enemy) => enemy.phases?.length > FIRST)?.id;

function bossFight()
{
    const run = createRunState({
        registries,
        classId: 'reaver',
        seed: SEED,
        combatExpansionVersion: 2,
    });
    return createRunCombat({
        registries,
        run,
        rng: createRng(SEED),
        enemyIds: [BOSS_ID],
    });
}

function applyPatch(combat, changes)
{
    const posted = [];
    CreatePatcher({
        win: { setTimeout: (run) => run() },
        post: (kind, payload) => posted.push(payload),
        combat: () => combat,
        screenOf: () => null,
        builders: null,
    }).handlers[toGame.apply]({
        requestId: 1,
        changes,
    });
    return posted[FIRST];
}

function change(combat, path, value)
{
    return {
        kind: kinds.def,
        registry: 'enemies',
        id: combat.enemies[FIRST].enemyId,
        path,
        value,
    };
}

test('the snapshot lists a boss phase with its threshold, its cards and whether it fired', () =>
{
    const combat = bossFight();
    const [boss] = WatchSnapshot(combat).sides.filter((side) => side.role === 'enemy');
    assert.ok(boss.phases.length > FIRST);
    assert.equal(typeof boss.phases[FIRST].pct, 'number');
    assert.equal(boss.phases[FIRST].fired, false);
});

test('a phase fires when the boss drops below its threshold, and the snapshot says so', () =>
{
    const combat = bossFight();
    const boss = combat.enemies[FIRST];
    dispatch(combat, {
        type: 'debugAction',
        action: 'setHp',
        args: {
            targetId: boss.id,
            value: 1,
        },
    });
    const side = WatchSnapshot(combat).sides.find((own) => own.id === boss.id);
    assert.ok(side.phases.some((phase) => phase.fired), 'a phase has fired');
});

test('a changed threshold is read by the engine at once', () =>
{
    const combat = bossFight();
    const result = applyPatch(combat, [change(combat, 'phases.0.pct', 99)]);
    assert.deepEqual(result.failed, []);
    const side = WatchSnapshot(combat).sides.find((own) => own.role === 'enemy');
    assert.equal(side.phases[FIRST].pct, 99);
    dispatch(combat, {
        type: 'debugAction',
        action: 'setHp',
        args: {
            targetId: combat.enemies[FIRST].id,
            value: combat.enemies[FIRST].maxHp - 2,
        },
    });
    assert.ok(
        WatchSnapshot(combat).sides.find((own) => own.role === 'enemy').phases[FIRST].fired,
        'the phase now fires just under 99 percent',
    );
});

test(
    'a phase edit refuses a threshold out of range, an unknown move and a path outside the '
        + 'list',
    () =>
    {
        const combat = bossFight();
        const moveIds = Object.keys(registries.enemies.get(BOSS_ID).moves);
        assert.equal(
            applyPatch(combat, [change(combat, 'phases.0.pct', 0)]).failed[FIRST].reason,
            reasons.badValue,
        );
        assert.equal(
            applyPatch(combat, [change(combat, 'phases.0.pct', 1.5)]).failed[FIRST].reason,
            reasons.badValue,
        );
        assert.equal(
            applyPatch(combat, [change(combat, 'phases.0.unlockMoves', ['not-a-move'])])
                .failed[FIRST]
                .reason,
            reasons.badValue,
        );
        assert.equal(
            applyPatch(combat, [change(combat, 'phases.0.unlockMoves', ['constructor'])])
                .failed[FIRST]
                .reason,
            reasons.badValue,
            'an inherited name is not a move',
        );
        assert.equal(
            applyPatch(combat, [change(combat, 'hp', 5)]).failed[FIRST].reason,
            reasons.unknownField,
        );
        assert.equal(
            applyPatch(combat, [change(combat, 'phases.9.pct', 5)]).failed[FIRST].reason,
            reasons.unknownField,
        );
        const moves = registries.enemies.get(BOSS_ID).moves;
        const locked = moveIds.filter((id) => moves[id].locked === true);
        const open = moveIds.find((id) => moves[id].locked !== true);
        assert.deepEqual(
            applyPatch(combat, [change(combat, 'phases.0.unlockMoves', locked)]).failed,
            [],
        );
        assert.equal(
            applyPatch(combat, [change(combat, 'phases.0.unlockMoves', [])]).failed[FIRST].reason,
            reasons.reserveRule,
            'a reserve card left locked forever is refused up front',
        );
        assert.equal(
            applyPatch(combat, [change(combat, 'phases.0.unlockMoves', [...locked, open])])
                .failed[FIRST].reason,
            reasons.reserveRule,
            'a phase may unlock only reserve cards',
        );
    },
);

test('describing the fight gives the class, deck lines, hand, enemies and what they hold', () =>
{
    const combat = bossFight();
    const description = DescribeFight(combat);
    assert.equal(description.classId, combat.player.classId);
    assert.equal(
        description.deck.reduce((sum, line) => sum + line.count, FIRST),
        Object.values(combat.piles).flat().length,
    );
    assert.deepEqual(description.hand, combat.piles.hand.map((card) => card.cardId));
    assert.equal(description.enemies[FIRST].enemy, BOSS_ID);
    assert.equal(description.enemies[FIRST].hp, combat.enemies[FIRST].hp);
    assert.equal(
        description.enemies[FIRST].row,
        combat.enemies[FIRST].row ?? null,
        'the description names the row',
    );
    assert.equal(description.rules.combatVersion, 2);
});

test('a live HP edit that crosses a phase threshold applies every phase effect at once', () =>
{
    const combat = bossFight();
    const boss = combat.enemies[FIRST];
    const effects = registries.enemies.get(BOSS_ID).phases[FIRST].do
        .filter((effect) => effect.op === 'applyStatus');
    assert.ok(effects.length > FIRST, 'the phase applies statuses');
    const result = applyPatch(combat, [
        {
            kind: kinds.live,
            path: `${boss.id}.hp`,
            value: 1,
        },
    ]);
    assert.deepEqual(result.failed, []);
    effects.forEach((effect) =>
    {
        const holder = effect.target === 'self'
            ? boss
            : combat.player;
        assert.ok(
            getStacks(holder, effect.status) >= effect.stacks,
            `${effect.status} landed on ${effect.target} before the next command`,
        );
    });
});
