import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { cardNeedsEnemyTarget, friendlyTargetPlan } from '../src/model/friendlyTargets.js';
import { cardTargetPlan, immediateCardEffects } from '../src/model/cardTargets.js';
import { resolveCombatCard } from '../src/engine/combatExpansion.js';

// These checks read the authored card numbers, so every card keeps its authored cost and numbers: it opts out of the
// cost formula (costRule 'fixed', SPEC §4.3a), which tests/action-costs-*.test.mjs cover.
const authoredCosts = (bundle) => ({
    ...bundle,
    cards: bundle.cards.map((card) => ({ ...card, costRule: 'fixed' })),
});

const registries = createRegistries(authoredCosts(contentBundle));
const players = [
    { id: 'a', alive: true, connected: true },
    { id: 'b', alive: true, connected: true },
];
const enemies = [{ id: 'e1', alive: true }];
const counter = {
    tags: ['camp:physical', 'maneuver:counter', 'counter:melee'],
    effects: [
        { op: 'damage', target: 'enemy', amount: 4 },
        { op: 'poiseDamage', target: 'enemy', amount: 2 },
        { op: 'block', target: 'self', amount: 4 },
    ],
};

test('Counter client and engine plans agree on immediate self support', () =>
{
    assert.equal(cardNeedsEnemyTarget(counter), false);
    assert.deepEqual(immediateCardEffects(counter).map(effect => effect.op), ['block']);
    assert.deepEqual(friendlyTargetPlan(counter, 'a', players).legalIds, ['a']);
    assert.deepEqual(cardTargetPlan(counter, 'a', enemies, players), {
        mode: 'friendly',
        legalIds: ['a'],
    });
});

test('expanded Shield Bash targets its defender, not the deferred reply enemy', () =>
{
    const def = resolveCombatCard(
        { registries, combatExpansionVersion: 2 },
        { cardId: 'shieldBash' },
    );
    // The Counter returns the Poise its deferred reply prints; the amount itself is Score Studio's.
    const reply = def.effects.find(effect => effect.op === 'poiseDamage');
    assert.ok(def.counterPayload.poise > 0, 'the Counter carries a Poise payload');
    assert.equal(def.counterPayload.poise, reply.amount, 'the payload is the reply it prints');
    assert.deepEqual(immediateCardEffects(def).map(effect => effect.op), ['block']);
    assert.deepEqual(cardTargetPlan(def, 'a', enemies, players), {
        mode: 'friendly',
        legalIds: ['a'],
    });
});

test('Counter immediate hostile support and preview charges retain enemy aiming', () =>
{
    for (
        const def of [
            {
                ...counter,
                effects: [...counter.effects, {
                    op: 'applyStatus',
                    target: 'enemy',
                    status: 'weak',
                    stacks: 1,
                }],
            },
            { ...counter, combatPreview: { needsTarget: true } },
        ]
    )
    {
        assert.equal(cardNeedsEnemyTarget(def), true);
        assert.equal(friendlyTargetPlan(def, 'a', players).active, false);
        assert.deepEqual(cardTargetPlan(def, 'a', enemies, players), {
            mode: 'enemy',
            legalIds: ['e1'],
        });
    }
    const ally = {
        ...counter,
        effects: [counter.effects[0], { op: 'block', target: 'ally', amount: 4 }],
    };
    assert.equal(cardNeedsEnemyTarget(ally), false);
    assert.deepEqual(friendlyTargetPlan(ally, 'a', players).legalIds, ['b']);
});
