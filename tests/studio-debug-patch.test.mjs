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
import { CreatePatcher, ReplaceProfileRecord } from '../src/dev/studioDebugPatch.js';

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
    return combat.piles.hand.find((card) => combat.registries.cards
        .get(card.cardId).effects?.some((effect) => effect.op === 'damage'));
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

test('a live change sets a fighter value, and an unknown fighter or field is reported', () =>
{
    const combat = seededFight();
    const patch = installPatcher(combat);
    const enemy = combat.enemies[FIRST];
    patch.apply([
        {
            kind: kinds.live,
            path: `${enemy.id}.hp`,
            value: NEW_HP,
        },
        {
            kind: kinds.live,
            path: 'nobody.hp',
            value: NEW_HP,
        },
        {
            kind: kinds.live,
            path: `${enemy.id}.name`,
            value: 'x',
        },
    ]);
    assert.equal(enemy.hp, NEW_HP);
    const [, result] = patch.posted[FIRST];
    assert.equal(result.applied, 1);
    assert.deepEqual(
        result.failed.map((failure) => failure.reason),
        [protocol.patch.reasons.unknownFighter, protocol.patch.reasons.unknownField],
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

test('a fight under a game profile gets the authored record in its profile content', () =>
{
    const original = Object.freeze({
        id: 'test-card',
        effects: [],
    });
    const profile = Object.freeze({
        id: 'test-profile',
        content: Object.freeze({ cards: Object.freeze([original]) }),
    });
    const combat = { gameProfile: profile };
    const edited = {
        id: 'test-card',
        effects: [{ op: 'block' }],
    };
    assert.equal(ReplaceProfileRecord(combat, 'cards', edited), true);
    assert.deepEqual(combat.gameProfile.content.cards[FIRST], edited);
    assert.equal(profile.content.cards[FIRST], original, 'the frozen profile is not touched');
    assert.equal(ReplaceProfileRecord(combat, 'cards', {
        id: 'another',
        effects: [],
    }), true);
    assert.equal(combat.gameProfile.content.cards.length, 2);
    assert.equal(ReplaceProfileRecord({}, 'cards', edited), false, 'no profile, nothing to do');
});
