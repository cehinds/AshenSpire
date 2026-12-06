// Condition macros: named condition trees that expand at load and refuse cycles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ExpandConditionMacros, ExpandMacroReferences } from '../src/model/ruleMacros.js';
import { ValidateMacros } from '../src/model/ruleVocabCheck.js';
import { ExpandedVocabMacros, conditionMacroTrees } from '../src/model/ruleVocab.js';
import { ReadVocabularies } from '../tools/rule-vocab.mjs';

const LOW_HEALTH = { p: 'hpBelowPct', of: 'self', pct: 30 };
const MACROS = [
    { id: 'fixtureLow', words: 'health is low', body: LOW_HEALTH },
    {
        id: 'fixtureLowAndArmed',
        words: 'low and armed',
        body: { p: 'all', preds: [{ p: 'macro', id: 'fixtureLow' }, { p: 'hasBlock', of: 'self' }] },
    },
    { id: 'fixtureNotLow', words: 'health is not low', body: { p: 'not', pred: { p: 'macro', id: 'fixtureLow' } } },
];

test('macros expand into plain trees, nested inside all, any and not', () =>
{
    const trees = ExpandConditionMacros(MACROS);
    assert.deepEqual(trees.fixtureLow, LOW_HEALTH);
    assert.deepEqual(trees.fixtureLowAndArmed.preds[0], LOW_HEALTH);
    assert.deepEqual(trees.fixtureNotLow, { p: 'not', pred: LOW_HEALTH });
    assert.ok(!JSON.stringify(trees).includes('"macro"'));
});

test('a rule condition that names macros expands the same way', () =>
{
    const rule = { p: 'any', preds: [{ p: 'macro', id: 'fixtureLow' }, { p: 'random', pct: 5 }] };
    assert.deepEqual(
        ExpandMacroReferences(rule, MACROS),
        { p: 'any', preds: [LOW_HEALTH, { p: 'random', pct: 5 }] },
    );
});

test('a macro cycle is refused, direct or through another macro', () =>
{
    const direct = [{ id: 'fixtureLoop', words: 'loops', body: { p: 'macro', id: 'fixtureLoop' } }];
    assert.throws(() => ExpandConditionMacros(direct), /cycle: fixtureLoop -> fixtureLoop/);
    const indirect = [
        { id: 'fixtureA', words: 'a', body: { p: 'not', pred: { p: 'macro', id: 'fixtureB' } } },
        { id: 'fixtureB', words: 'b', body: { p: 'all', preds: [{ p: 'macro', id: 'fixtureA' }] } },
    ];
    assert.throws(() => ExpandConditionMacros(indirect), /cycle: fixtureA -> fixtureB -> fixtureA/);
    assert.throws(() => ExpandedVocabMacros('conditions', { macros: { conditions: indirect } }), /cycle/);
});

test('a macro naming a missing macro is refused', () =>
{
    const missing = [{ id: 'fixtureM', words: 'm', body: { p: 'macro', id: 'fixtureGone' } }];
    assert.throws(() => ExpandConditionMacros(missing), /'fixtureGone' does not exist/);
});

test('macro entries need an id, words and a condition body', () =>
{
    const problems = ValidateMacros([{ id: 'fixtureBare' }, { words: 'no id' }, ...MACROS.slice(0, 1)]);
    assert.match(problems.join('|'), /fixtureBare\) has no words/);
    assert.match(problems.join('|'), /fixtureBare\) body is not a condition/);
    assert.match(problems.join('|'), /has no id/);
    assert.deepEqual(ValidateMacros(MACROS), []);
});

test('the generator reads the macros section and refuses a cycle', () =>
{
    const root = mkdtempSync(join(tmpdir(), 'rule-macros-'));
    mkdirSync(join(root, 'game'), { recursive: true });
    const config = {
        gameDirectory: 'game',
        vocabularies: { conditions: 'conditions.json' },
        macroSections: { conditions: 'macros' },
    };
    const write = (macros) => writeFileSync(
        join(root, 'game', 'conditions.json'),
        JSON.stringify({ entries: [{ id: 'macro', words: 'a named condition', handler: 'macro' }], macros }),
    );
    write(MACROS);
    assert.equal(ReadVocabularies(config, root).macros.conditions.length, 3);
    write([{ id: 'fixtureLoop', words: 'loops', body: { p: 'macro', id: 'fixtureLoop' } }]);
    assert.throws(() => ReadVocabularies(config, root), /cycle/);
});

test('the shipped macros expand at load', () =>
{
    assert.equal(typeof conditionMacroTrees, 'object');
});
