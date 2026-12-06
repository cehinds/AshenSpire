// A card patched into a fight under the real Core game profile: the profile and the save stay as an
// unpatched fight's, the patched card is what the next play uses, and a save restores.
import test from 'node:test';
import assert from 'node:assert/strict';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createCombat, dispatch } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import { restoreCombatSnapshot, serializeCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { CreatePatcher } from '../src/dev/studioDebugPatch.js';

const { toGame, kinds } = protocol.patch;
const SEED = 311;
const INSTANCE_ID = 'patch-test-card';
const BIG_AMOUNT = 40;
const FIRST = 0;

// A basic attack of the Core profile, found by what it does, so no card id is written here.
const CARD_ID = resolveGameProfile('core').content.cards
    .find((card) => card.effects?.some((effect) => effect.op === 'damage'))?.id;

function coreFight()
{
    const gameProfile = resolveGameProfile('core');
    const registries = bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(contentBundle, gameProfile)),
        gameProfile,
    );
    return createCombat({
        registries,
        rng: createRng(SEED),
        gameProfile,
        combatExpansionVersion: 2,
        reactionRulesVersion: 1,
        enemyIds: ['wanderingSoldier'],
        player: {
            classId: 'reaver',
            hp: 200,
            maxHp: 200,
            mana: 20,
            maxMana: 20,
            stamina: 20,
            maxStamina: 20,
            energyMax: 20,
            drawPerTurn: 1,
            attributes: {},
            relicIds: [],
            deck: [
                {
                    instanceId: INSTANCE_ID,
                    cardId: CARD_ID,
                },
            ],
        },
    });
}

function authored(combat)
{
    return structuredClone(combat.gameProfile.content.cards.find((card) => card.id === CARD_ID));
}

function strongerStrike(combat)
{
    const source = authored(combat);
    source.effects = source.effects.map((effect) => (
        effect.op === 'damage'
            ? {
                ...effect,
                amount: BIG_AMOUNT,
            }
            : effect
    ));
    return source;
}

function patch(combat, record)
{
    CreatePatcher({
        win: { setTimeout: (run) => run() },
        post: () => undefined,
        combat: () => combat,
        screenOf: () => null,
        builders: null,
    }).handlers[toGame.apply]({
        requestId: 1,
        changes: [
            {
                kind: kinds.record,
                record: 'card',
                id: CARD_ID,
                value: record,
            },
        ],
    });
}

function playStrike(combat)
{
    const enemy = combat.enemies[FIRST];
    const before = enemy.hp + enemy.block;
    dispatch(combat, {
        type: 'playCard',
        cardInstanceId: INSTANCE_ID,
        targetId: enemy.id,
    });
    return before - (enemy.hp + enemy.block);
}

test('a patched card leaves the profile and its saved digest as they were', () =>
{
    const plain = coreFight();
    const patched = coreFight();
    patch(patched, strongerStrike(patched));
    const unpatchedSave = JSON.stringify(serializeCombatSnapshot(plain));
    const patchedSave = JSON.stringify(serializeCombatSnapshot(patched));
    assert.equal(patchedSave, unpatchedSave, 'the save is byte-identical to an unpatched fight');
});

test('the save of a patched fight restores', () =>
{
    const patched = coreFight();
    patch(patched, strongerStrike(patched));
    const snapshot = JSON.parse(JSON.stringify(serializeCombatSnapshot(patched)));
    const restored = restoreCombatSnapshot({
        registries: patched.registries,
        rng: createRng(SEED),
        expectedGameProfile: patched.gameProfile,
        snapshot,
    });
    assert.ok(restored);
});

test('the next play of a patched card uses the patched card, across the save of each command', () =>
{
    const plain = coreFight();
    const patched = coreFight();
    patch(patched, strongerStrike(patched));
    const plainDamage = playStrike(plain);
    const patchedDamage = playStrike(patched);
    assert.ok(patchedDamage > plainDamage, 'the patched card hits harder');
    assert.doesNotThrow(
        () => serializeCombatSnapshot(patched),
        'a save after the play still works',
    );
});
