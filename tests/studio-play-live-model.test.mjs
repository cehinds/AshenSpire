// The live edit model: changed paths, the timing of each, and what the bar counts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ChangedPaths,
    ChangeTiming,
    CountChanges,
    InUndoOrder,
    MarkedFields,
    TimingOf,
    WorstTiming,
} from '../tools/score-studio/studio/playDebug/liveEditModel.js';

const BEFORE = {
    id: 'test-card',
    staminaCost: 1,
    effects: [
        {
            op: 'damage',
            amount: 6,
        },
    ],
    _edited: false,
};

test('changed paths name the deepest value that differs and skip bookkeeping keys', () =>
{
    const after = structuredClone(BEFORE);
    after.effects[0].amount = 9;
    after._edited = true;
    assert.deepEqual(ChangedPaths(BEFORE, after), ['effects.0.amount']);
    assert.deepEqual(ChangedPaths(BEFORE, structuredClone(BEFORE)), []);
});

test('an added or removed list item is a changed path', () =>
{
    const after = structuredClone(BEFORE);
    after.effects.push({ op: 'block' });
    assert.deepEqual(ChangedPaths(BEFORE, after), ['effects.1']);
});

test('timing comes from the first matching rule and an unknown field is restart', () =>
{
    assert.equal(TimingOf('card', 'effects.0.amount'), 'nextUse');
    assert.equal(TimingOf('card', 'triggers'), 'nextUse');
    assert.equal(TimingOf('card', 'triggers.0.limitPerCombat'), 'nextUse');
    assert.equal(TimingOf('card', 'staminaCost'), 'nextUse');
    assert.equal(TimingOf('card', 'someNewField'), 'restart');
    assert.equal(TimingOf('card', 'class'), 'restart');
    assert.equal(TimingOf('live', 'e1.hp'), 'now');
    assert.equal(TimingOf('rules', 'games/ashenspire/content/x.json'), 'restart');
});

test('a kind the game cannot patch yet is restart whatever its rule says', () =>
{
    assert.equal(TimingOf('deck', 'cards.0'), 'restart');
});

test('a change is as hard as its hardest path, and the bar counts what needs a restart', () =>
{
    assert.equal(WorstTiming(['now', 'nextUse']), 'nextUse');
    assert.equal(ChangeTiming('card', ['effects.0.amount', 'class']), 'restart');
    assert.deepEqual(
        CountChanges([
            { timing: 'nextUse' },
            { timing: 'restart' },
            { timing: 'now' },
        ]),
        {
            total: 3,
            applied: 2,
            restart: 1,
        },
    );
});

test('changed paths light the Inspector fields that show them', () =>
{
    assert.deepEqual(MarkedFields('card', ['staminaCost', 'effects.0.amount']), ['spCost']);
    assert.deepEqual(MarkedFields('card', ['rarity']), ['rarity']);
    assert.deepEqual(MarkedFields('card', ['effects.0.amount']), []);
});

test('the undo log is in command order, then apply sequence, for edits and actions alike', () =>
{
    const earlier = {
        at: 0,
        sequence: 1,
    };
    const action = {
        at: 1,
        sequence: 2,
        revert: {},
    };
    const edit = {
        at: 1,
        sequence: 3,
    };
    const later = {
        at: 2,
        sequence: 4,
    };
    assert.deepEqual(InUndoOrder([later, edit, action, earlier]), [earlier, action, edit, later]);
});
