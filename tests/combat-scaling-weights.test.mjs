// combatScaling weights in the rules file reach a real fight: Might to Strike damage, Agility to
// Defend Block. The numbers are in tests/fixtures/combat-scaling-weights.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import spec from './fixtures/combat-scaling-weights.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { applyGameProfileToContent, bindGameProfileRegistries } from '../src/model/gameProfile.js';
import { dispatch } from '../src/engine/combat.js';
import { fight, play, profile } from './elementFixture.mjs';

function registriesWith(scaling)
{
    const table = structuredClone(contentBundle.derivedStatRules);
    for (const [channel, weights] of Object.entries(scaling))
    {
        table.combatScaling[channel] = {
            ...spec.unweighted[channel],
            ...weights,
        };
    }
    const content = {
        ...contentBundle,
        derivedStatRules: table,
    };
    return bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(content, profile)),
        profile,
    );
}

function strikeHit(scaling)
{
    const { combat, enemy } = fight({
        registries: registriesWith(scaling),
        classId: spec.classId,
        seed: spec.seed,
        attributes: spec.attributes,
    });
    return play(combat, spec.damageCard, enemy.id).lost[enemy.id];
}

function defendBlock(scaling)
{
    const { combat, player } = fight({
        registries: registriesWith(scaling),
        classId: spec.classId,
        seed: spec.seed,
        attributes: spec.attributes,
    });
    const hand = combat.piles.hand[0];
    hand.cardId = spec.blockCard;
    player.block = 0;
    dispatch(combat, {
        type: 'playCard',
        cardInstanceId: hand.instanceId,
        targetId: player.id,
    });
    return player.block;
}

test(spec.names.damage, () =>
{
    const plain = strikeHit(spec.unweighted);
    assert.equal(strikeHit({ damage: spec.weights.damage }), plain + spec.extraDamage);
});

test(spec.names.block, () =>
{
    const plain = defendBlock(spec.unweighted);
    assert.equal(defendBlock({ block: spec.weights.block }), plain + spec.extraBlock);
});

test(spec.names.off, () =>
{
    assert.ok(strikeHit({}) > 0);
    assert.ok(defendBlock({}) > 0);
});
