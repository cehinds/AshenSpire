// The engine's handler tables line up with the shipped vocabularies, and the engine reads them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ConditionHandlers } from '../src/engine/conditionHandlers.js';
import { evalPredicate } from '../src/engine/triggers.js';
import { ValueHandlers } from '../src/model/formulaHandlers.js';
import { evaluate, FORMULA_OPS } from '../src/model/formulas.js';
import { OPCODE_HANDLERS, RUN_OPCODE_HANDLERS } from '../src/engine/actions.js';
import {
    AssertVocabHandlers,
    VALUE_SCOPES,
    VOCAB_KINDS,
    VocabEntries,
    VocabScoped,
} from '../src/model/ruleVocab.js';

const CONDITION_HANDLERS = ConditionHandlers();
const FIXTURE_CTX = { player: { id: 'fixturePlayer', hp: 10, maxHp: 10, block: 0 } };
const FIXTURE_PCTX = { owner: FIXTURE_CTX.player };

test('every shipped condition names a handler the engine holds', () =>
{
    assert.doesNotThrow(() => AssertVocabHandlers(VOCAB_KINDS.conditions, CONDITION_HANDLERS));
});

test('every condition handler is named by a vocabulary entry', () =>
{
    const named = new Set(VocabEntries(VOCAB_KINDS.conditions).map((entry) => entry.handler));
    assert.deepEqual(Object.keys(CONDITION_HANDLERS).filter((id) => !named.has(id)), []);
});

test('a vocabulary entry with an unknown handler id fails the load check', () =>
{
    const vocab = { conditions: [{ id: 'fixtureMade', words: 'a made-up thing', handler: 'noSuchHandler' }] };
    assert.throws(
        () => AssertVocabHandlers(VOCAB_KINDS.conditions, CONDITION_HANDLERS, vocab),
        /fixtureMade -> noSuchHandler/,
    );
});

test('the engine answers a condition through its vocabulary handler', () =>
{
    const belowHalf = { p: 'hpBelowPct', of: 'owner', pct: 50 };
    assert.equal(evalPredicate(FIXTURE_CTX, belowHalf, FIXTURE_PCTX), false);
    FIXTURE_CTX.player.hp = 4;
    assert.equal(evalPredicate(FIXTURE_CTX, belowHalf, FIXTURE_PCTX), true);
    assert.equal(evalPredicate(FIXTURE_CTX, { p: 'not', pred: belowHalf }, FIXTURE_PCTX), false);
});

test('a condition the vocabulary does not name is refused', () =>
{
    assert.throws(() => evalPredicate(FIXTURE_CTX, { p: 'fixtureMadeUp' }, FIXTURE_PCTX), /Unknown predicate/);
});

test('every shipped action names a handler the engine holds, or is resolved before dispatch', () =>
{
    const table = { ...OPCODE_HANDLERS, ...RUN_OPCODE_HANDLERS };
    assert.doesNotThrow(() => AssertVocabHandlers(VOCAB_KINDS.actions, table));
    const bare = VocabEntries(VOCAB_KINDS.actions).filter((entry) => entry.handler === undefined);
    assert.ok(bare.length > 0);
    assert.ok(bare.every((entry) => entry.flags?.preDispatch === true), 'a handlerless action must say why');
});

test('every action handler is named by a vocabulary entry', () =>
{
    const named = new Set(VocabEntries(VOCAB_KINDS.actions).map((entry) => entry.handler));
    const table = { ...OPCODE_HANDLERS, ...RUN_OPCODE_HANDLERS };
    assert.deepEqual(Object.keys(table).filter((id) => !named.has(id)), []);
});

test('an action entry naming a missing handler fails the load check', () =>
{
    const vocab = { actions: [{ id: 'fixtureOp', words: 'do a fixture thing', handler: 'noSuchOp' }] };
    assert.throws(
        () => AssertVocabHandlers(VOCAB_KINDS.actions, OPCODE_HANDLERS, vocab),
        /fixtureOp -> noSuchOp/,
    );
});

test('every shipped value names a handler and every value handler is named', () =>
{
    const table = ValueHandlers();
    assert.doesNotThrow(() => AssertVocabHandlers(VOCAB_KINDS.values, table, VocabScoped(VOCAB_KINDS.values, VALUE_SCOPES.formula)));
    const named = new Set(VocabEntries(VOCAB_KINDS.values, VocabScoped(VOCAB_KINDS.values, VALUE_SCOPES.formula)).map((entry) => entry.handler));
    assert.deepEqual(Object.keys(table).filter((id) => !named.has(id)), []);
    assert.deepEqual(
        [...FORMULA_OPS],
        VocabEntries(VOCAB_KINDS.values, VocabScoped(VOCAB_KINDS.values, VALUE_SCOPES.formula)).map((entry) => entry.id),
    );
});

test('a value entry naming a missing handler fails the load check', () =>
{
    const vocab = { values: [{ id: 'fixtureCount', words: 'a fixture count', handler: 'noSuchValue' }] };
    assert.throws(
        () => AssertVocabHandlers(VOCAB_KINDS.values, ValueHandlers(), vocab),
        /fixtureCount -> noSuchValue/,
    );
});

test('the evaluator reads a value through its vocabulary handler', () =>
{
    const entities = { self: { hp: 4, maxHp: 10, block: 3 } };
    const formula = { f: 'add', args: [{ f: 'missingHp', of: 'self' }, { f: 'blockOf', of: 'self' }] };
    assert.equal(evaluate(formula, { entities }), 9);
    assert.throws(() => evaluate({ f: 'fixtureMadeUp' }, { entities }), /Unknown formula op/);
});
