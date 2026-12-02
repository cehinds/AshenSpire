import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
    CombatVisualBindingProblems,
    CombatVisualPlans,
    EventOriginMatches,
} from '../src/model/combatVisualBindings.js';
import { createRegistries } from '../src/model/registries.js';
import { contentBundle } from '../src/content/index.js';
import { resolveGameProfile, applyGameProfileToContent } from '../src/model/gameProfile.js';
import { decorateCombatEffects } from '../src/model/combatEffectEvents.js';

const fixture = JSON.parse(await readFile(
    new URL('./fixtures/combat-visual-bindings.json', import.meta.url),
    'utf8',
));

test('confirmed receipt plans use exact provenance and seat, deduplicating kind/recipient', () =>
{
    const registry = { combatVisualBindings: fixture.bindings };
    assert.deepEqual(CombatVisualPlans(fixture.receipt, registry), [
        { kind: 'starbolt', targetId: 'seat-two' },
    ]);
    assert.deepEqual(CombatVisualPlans({ ...fixture.receipt, amount: 0 }, registry), []);
    assert.deepEqual(CombatVisualPlans({ ...fixture.receipt, triggeredBy: null }, registry), []);
    assert.deepEqual(CombatVisualPlans(fixture.receipt, registry, [
        { kind: 'starbolt', targetId: 'seat-two' },
    ]), [{ kind: 'starbolt', targetId: 'seat-two' }]);
});

test('visual registry is profile-owned and decoration changes no input bytes or RNG', () =>
{
    const active = createRegistries({ ...contentBundle, combatVisualBindings: fixture.bindings });
    const other = createRegistries({ ...contentBundle, combatVisualBindings: [] });
    const receipt = structuredClone(fixture.receipt);
    const before = JSON.stringify(receipt);
    const guarded = {
        ...active,
        rng: { float: () => { throw new Error('visuals used RNG'); } },
    };
    const decorated = decorateCombatEffects([receipt], guarded);
    assert.equal(decorated[0].authoredVisualPlans.length, 1);
    assert.deepEqual(decorateCombatEffects([receipt], other)[0].authoredVisualPlans, []);
    assert.equal(JSON.stringify(receipt), before);
    assert.equal(Object.isFrozen(active.combatVisualBindings), true);
});

test('visual validation refuses unknown kinds, origins, fields and missing receipt recipients', () =>
{
    assert.deepEqual(CombatVisualBindingProblems(fixture.bindings, fixture.bundle), []);
    for (const transform of [
        (row) => { row.visuals[0].kind = 'missing'; },
        (row) => { row.origin.id = 'missing'; },
        (row) => { row.visuals[0].recipient = 'source'; },
        (row) => { row.script = 'unsupported'; },
        (row) => { row.origin.guess = true; },
    ])
    {
        const bindings = structuredClone(fixture.bindings);
        transform(bindings[0]);
        assert.ok(CombatVisualBindingProblems(bindings, fixture.bundle).length);
    }
});

test('exact origins never use tags and relic announcement reads its actual field', () =>
{
    assert.equal(EventOriginMatches({ cardTags: ['fixtureCard'] }, {
        kind: 'card', id: 'fixtureCard',
    }), false);
    assert.equal(EventOriginMatches({ type: 'relicTriggered', relicId: 'fixtureRelic' }, {
        kind: 'relic', id: 'fixtureRelic',
    }), true);
});

test('per-reaction visuals remain distinct after hook reordering and use seat fallback', () =>
{
    const bindings = ['first', 'second'].map((reactionId, index) =>
    {
        return {
            ...fixture.bindings[0],
            id: reactionId,
            reactionId,
            visuals: [{ kind: index ? 'emberbolt' : 'starbolt', recipient: 'target' }],
        };
    });
    const bundle = {
        ...fixture.bundle,
        propertyRules: [{
            tag: 'fixtureProperty',
            triggers: [{ reactionId: 'second' }, { reactionId: 'first' }],
        }],
        tagging: [{ family: 'relic', objectId: 'fixtureRelic', tagId: 'fixtureProperty' }],
    };
    assert.deepEqual(CombatVisualBindingProblems(bindings, bundle), []);
    const event = {
        ...fixture.receipt,
        targetPlayerId: undefined,
        playerId: 'seat-two',
        triggeredBy: { ...fixture.receipt.triggeredBy, reactionId: 'second' },
    };
    const decorated = decorateCombatEffects([event], { combatVisualBindings: bindings });
    assert.deepEqual(decorated[0].authoredVisualPlans, [
        { kind: 'emberbolt', targetId: 'seat-two' },
    ]);
    bindings[0].reactionId = 'missing';
    assert.match(CombatVisualBindingProblems(bindings, bundle).join(' '), /reaction reference/);
});

test('profile projection preserves unscoped visuals and includes only the exact core scope', () =>
{
    const profile = resolveGameProfile();
    const rows = [
        { ...fixture.bindings[0], id: 'unscoped' },
        { ...fixture.bindings[0], id: 'matching', profileCore: profile.author.core },
        { ...fixture.bindings[0], id: 'other', profileCore: 'other.core@1.0.0' },
    ];
    const original = JSON.stringify(rows);
    const projected = applyGameProfileToContent({ ...contentBundle, combatVisualBindings: rows });
    assert.deepEqual(projected.combatVisualBindings.map((row) => row.id), ['unscoped', 'matching']);
    assert.equal(JSON.stringify(rows), original);
    assert.match(CombatVisualBindingProblems([rows[2]], fixture.bundle).join(' '),
        /Unknown profile core reference/);
});
