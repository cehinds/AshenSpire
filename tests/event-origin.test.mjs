import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evalPredicate } from '../src/engine/triggers.js';
import { validatePredicate, validateTriggers } from '../src/model/validate/effectGrammar.js';

test('exact origin predicate reads actual provenance and fails closed when missing', () =>
{
    const predicate = { p: 'eventOriginIs', kind: 'card', id: 'fixtureCard' };
    const event = { cardId: 'fixtureCard', sourceId: 'player', sourcePlayerId: 'seat-two' };
    assert.equal(evalPredicate({}, predicate, { event }), true);
    assert.equal(evalPredicate({}, predicate, { event: { cardTags: ['fixtureCard'] } }), false);
    assert.equal(evalPredicate({}, predicate, {}), false);
    assert.equal(evalPredicate({}, {
        p: 'all',
        preds: [predicate, { p: 'eventSourceIsOwner' }],
    }, { event, owner: { id: 'player' } }), true);
    assert.equal(evalPredicate({ playerIdForEntity: () => 'seat-one' }, {
        p: 'all',
        preds: [predicate, { p: 'eventSourceIsOwner' }],
    }, { event, owner: { id: 'player' } }), false);
});

test('reaction identity cannot collide inside one hook list', () =>
{
    const errors = [];
    const hook = { reactionId: 'duplicate', on: 'combatStart', do: [] };
    validateTriggers([hook, hook], 'hooks', {
        err: (path, text) => errors.push({ path, text }),
        ids: {},
    });
    assert.ok(errors.some((error) => error.text.includes('duplicate reaction ID')));
});

test('exact origin validation checks ID and closed discriminator', () =>
{
    const problems = [];
    const context = {
        bundle: { cards: [{ id: 'fixtureCard' }], enemyMoves: [{ id: 'fixtureMove' }] },
        ids: {},
        err: (path, message) => problems.push({ path, message }),
    };
    validatePredicate({ p: 'eventOriginIs', kind: 'card', id: 'fixtureCard' }, 'if', context);
    validatePredicate({ p: 'eventOriginIs', kind: 'move', id: 'fixtureMove' }, 'if', context);
    assert.deepEqual(problems, []);
    validatePredicate({ p: 'eventOriginIs', kind: 'enemy', id: 'fixtureMove' }, 'if', context);
    validatePredicate({ p: 'eventOriginIs', kind: 'card', id: 'missing' }, 'if', context);
    assert.equal(problems.length, 2);
});
