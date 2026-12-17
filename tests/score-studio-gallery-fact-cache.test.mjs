// The cache behind the box and list facts (galleryFacts.js): a fact is worked out once per record,
// and a changed record or a new history revision brings the new value back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CachedFact } from '../tools/score-studio/studio/workspace/gallery/galleryFactCache.js';

function countedFact()
{
    const state = {
        revision: 0,
        calls: 0,
    };
    const fact = CachedFact(
        def =>
        {
            state.calls += 1;
            return `${def.name}:${state.calls}`;
        },
        () => state.revision,
    );
    return {
        state,
        fact,
    };
}

test('the same record and revision is worked out once', () =>
{
    const { state, fact } = countedFact();
    const def = { name: 'Bolt' };
    assert.equal(fact(def), 'Bolt:1');
    assert.equal(fact(def), 'Bolt:1');
    assert.equal(state.calls, 1);
});

test('a changed record gives its new value', () =>
{
    const { fact } = countedFact();
    const def = { name: 'Bolt' };
    assert.equal(fact(def), 'Bolt:1');
    def.name = 'Spark';
    assert.equal(fact(def), 'Spark:2');
});

test('a new history revision gives a new value for the same record', () =>
{
    const { state, fact } = countedFact();
    const def = { name: 'Bolt' };
    assert.equal(fact(def), 'Bolt:1');
    state.revision += 1;
    assert.equal(fact(def), 'Bolt:2');
    assert.equal(fact(def), 'Bolt:2');
});

test('each record keeps its own value', () =>
{
    const { state, fact } = countedFact();
    const first = { name: 'A' };
    const second = { name: 'B' };
    assert.equal(fact(first), 'A:1');
    assert.equal(fact(second), 'B:2');
    assert.equal(fact(first), 'A:1');
    assert.equal(state.calls, 2);
});
