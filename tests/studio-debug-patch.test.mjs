// Live edits in the game: one patch message swaps a card definition or sets a fighter's value.
// With nothing edited, a seeded fight is byte-identical whether or not the patcher is installed.
import test from 'node:test';
import assert from 'node:assert/strict';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { dispatch } from '../src/engine/combat.js';
import { serializeCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { CreatePatcher } from '../src/dev/studioDebugPatch.js';

const { toGame, toStudio, kinds } = protocol.patch;
const SEED = 11;
const CLASS_ID = 'reaver';
const ENEMY_ID = 'wanderingSoldier';
const EXPANSION_VERSION = 2;
const FIRST = 0;
const EXTRA_DAMAGE = 5;
const NEW_HP = 3;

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

function attackInHand(combat)
{
    return combat.piles.hand.find((card) =>
        combat.registries.cards
            .get(card.cardId).effects?.some((effect) => effect.op === 'damage')
    );
}

function playOn(combat, card)
{
    const enemy = combat.enemies[FIRST];
    const before = enemy.hp + enemy.block;
    dispatch(combat, {
        type: 'playCard',
        cardInstanceId: card.instanceId,
        targetId: enemy.id,
    });
    return before - (enemy.hp + enemy.block);
}

// The builder a game gives the bridge: the registries as if these cards were authored so.
function builders()
{
    return {
        buildCards: (cards) =>
        {
            const replaced = new Map(cards.map((card) => [card.id, card]));
            return createRegistries({
                ...contentBundle,
                cards: contentBundle.cards.map((card) => replaced.get(card.id) ?? card),
            });
        },
    };
}

function installPatcher(combat)
{
    const posted = [];
    const patcher = CreatePatcher({
        win: { setTimeout: (run) => run() },
        post: (kind, payload) => posted.push([kind, payload]),
        combat: () => combat,
        screenOf: () => null,
        builders: builders(),
    });
    return {
        posted,
        apply: (changes) => patcher.handlers[toGame.apply]({
            requestId: 'r1',
            changes,
        }),
    };
}

function withMoreDamage(definition)
{
    const source = contentBundle.cards.find((card) => card.id === definition.id);
    return {
        ...source,
        effects: source.effects.map((effect) => (
            effect.op === 'damage'
                ? {
                    ...effect,
                    amount: effect.amount + EXTRA_DAMAGE,
                }
                : effect
        )),
    };
}

test('a patched card deals its new damage the next time it is played', () =>
{
    const plain = seededFight();
    const plainDamage = playOn(plain, attackInHand(plain));
    const edited = seededFight();
    const card = attackInHand(edited);
    const patch = installPatcher(edited);
    patch.apply([
        {
            kind: kinds.record,
            record: 'card',
            id: card.cardId,
            value: withMoreDamage(edited.registries.cards.get(card.cardId)),
        },
    ]);
    assert.equal(patch.posted[FIRST][FIRST], toStudio.result);
    assert.deepEqual(patch.posted[FIRST][1].failed, []);
    assert.ok(playOn(edited, card) > plainDamage, 'the edited card hits harder');
});

test('a patch with the card as authored changes nothing in a seeded fight', () =>
{
    const run = (patched) =>
    {
        const combat = seededFight();
        const card = attackInHand(combat);
        if (patched)
        {
            const source = contentBundle.cards.find((entry) => entry.id === card.cardId);
            installPatcher(combat).apply([
                {
                    kind: kinds.record,
                    record: 'card',
                    id: card.cardId,
                    value: source,
                },
            ]);
        }
        playOn(combat, card);
        dispatch(combat, { type: 'endTurn' });
        return JSON.stringify({
            log: combat.eventLog,
            snapshot: serializeCombatSnapshot(combat),
        });
    };
    assert.equal(run(true), run(false));
});

function liveChange(combat, path, value)
{
    const patch = installPatcher(combat);
    patch.apply([
        {
            kind: kinds.live,
            path,
            value,
        },
    ]);
    return patch.posted[FIRST][1];
}

test('a live HP change goes through the engine loss and heal', () =>
{
    const combat = seededFight();
    const enemy = combat.enemies[FIRST];
    const full = enemy.maxHp;
    assert.equal(liveChange(combat, `${enemy.id}.hp`, NEW_HP).applied, 1);
    assert.equal(enemy.hp, NEW_HP);
    assert.ok(combat.eventLog.some((event) => event.type === 'hpLost'), 'the loss is an event');
    assert.equal(liveChange(combat, `${enemy.id}.hp`, full).applied, 1);
    assert.equal(enemy.hp, full);
});

test('a live value is clamped to its cap and never goes below zero', () =>
{
    const combat = seededFight();
    const enemy = combat.enemies[FIRST];
    liveChange(combat, `${enemy.id}.hp`, enemy.maxHp + 500);
    assert.equal(enemy.hp, enemy.maxHp);
    liveChange(combat, `${combat.player.id}.stamina`, combat.player.maxStamina + 500);
    assert.equal(combat.player.stamina, combat.player.maxStamina);
    liveChange(combat, `${combat.player.id}.mana`, -5);
    assert.equal(combat.player.mana, 0);
    liveChange(combat, `${enemy.id}.block`, -9);
    assert.equal(enemy.block, 0);
    liveChange(combat, `${enemy.id}.block`, 7);
    assert.equal(enemy.block, 7);
});

test('a live value that is not a finite integer is refused and changes nothing', () =>
{
    const combat = seededFight();
    const enemy = combat.enemies[FIRST];
    const before = enemy.hp;
    [1.5, '4', null, NaN, Infinity, { x: 1 }, [3]].forEach((value) =>
    {
        const result = liveChange(combat, `${enemy.id}.hp`, value);
        assert.equal(result.applied, 0);
        assert.equal(result.failed[FIRST].reason, protocol.patch.reasons.notInteger);
    });
    assert.equal(enemy.hp, before);
});

test('setting HP to zero is refused with a reason so no enemy is left alive at 0', () =>
{
    const combat = seededFight();
    const enemy = combat.enemies[FIRST];
    const before = enemy.hp;
    const result = liveChange(combat, `${enemy.id}.hp`, 0);
    assert.equal(result.failed[FIRST].reason, protocol.patch.reasons.zeroHp);
    assert.equal(enemy.hp, before);
    assert.equal(enemy.alive, true);
    assert.equal(
        liveChange(combat, `${enemy.id}.hp`, -3).failed[FIRST].reason,
        protocol.patch.reasons.zeroHp,
    );
});

test('an unknown fighter, an unknown field and a fallen fighter are reported', () =>
{
    const combat = seededFight();
    const enemy = combat.enemies[FIRST];
    assert.equal(
        liveChange(combat, 'nobody.hp', NEW_HP).failed[FIRST].reason,
        protocol.patch.reasons.unknownFighter,
    );
    assert.equal(
        liveChange(combat, `${enemy.id}.name`, NEW_HP).failed[FIRST].reason,
        protocol.patch.reasons.unknownField,
    );
    enemy.alive = false;
    assert.equal(
        liveChange(combat, `${enemy.id}.hp`, NEW_HP).failed[FIRST].reason,
        protocol.patch.reasons.fighterDown,
    );
});

test('installing the patcher without a patch leaves a seeded fight byte-identical', () =>
{
    const outcome = (installed) =>
    {
        const combat = seededFight();
        if (installed)
        {
            installPatcher(combat);
        }
        playOn(combat, attackInHand(combat));
        dispatch(combat, { type: 'endTurn' });
        return JSON.stringify(serializeCombatSnapshot(combat));
    };
    assert.equal(outcome(true), outcome(false));
});
