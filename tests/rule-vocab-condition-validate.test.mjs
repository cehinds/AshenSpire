// The validator's checks for compare, tagOn, inZone and macro conditions, with fixture ids.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePredicate } from '../src/model/validate.js';
import { ValidateConditionTree, ValidateVocabulary } from '../src/model/ruleVocabCheck.js';

const KNOWN_TAG = 'fixture.knownTag';
const KNOWN_STATUS = 'fixture.knownStatus';

function check(condition)
{
    const errors = [];
    const warnings = [];
    const vctx = {
        err: (path, message) => errors.push({ path, message }),
        warn: (path, message) => warnings.push({ path, message }),
        nodeIds: new Set([KNOWN_TAG]),
        ids: { statuses: new Set([KNOWN_STATUS]), stances: new Set() },
    };
    validatePredicate(condition, 'rule.if', vctx);
    return { errors, warnings };
}

const compare = (left, operator, right) => ({ p: 'compare', args: [left, operator, right] });
const count = (fields) => ({ f: 'count', zone: 'hand', of: 'owner', ...fields });

test('a well-formed compare over every value source passes', () =>
{
    const sources = [
        count({ tag: KNOWN_TAG, type: 'skill', cost: { op: 'ge', value: 1 } }),
        { f: 'stat', of: 'self', key: 'fixtureAttribute' },
        { f: 'resource', of: 'target', key: 'hp' },
        { f: 'hpPct', of: 'source' },
        { f: 'statusStacks', of: 'self', status: KNOWN_STATUS },
        { f: 'turn' },
        { f: 'eventValue', field: 'amount' },
        7,
    ];
    for (const source of sources)
    {
        assert.deepEqual(check(compare(source, 'ge', 2)), { errors: [], warnings: [] }, JSON.stringify(source));
    }
});

test('compare refuses a wrong shape, operator or value', () =>
{
    assert.equal(check({ p: 'compare', args: [1, 'eq'] }).errors.length, 1);
    assert.match(check(compare(1, 'near', 2)).errors[0].message, /Unknown operator 'near'/);
    assert.match(check(compare('x', 'eq', 2)).errors[0].message, /number or a value source/);
    assert.match(check(compare({ f: 'noSuchSource' }, 'eq', 2)).errors[0].message, /number or a value source/);
    assert.match(check(compare(count({ zone: 'nowhere' }), 'eq', 2)).errors[0].message, /Unknown card zone/);
    assert.match(check(compare(count({ of: 'target' }), 'eq', 2)).errors[0].message, /Unknown entity ref/);
    assert.match(check(compare(count({ tag: 'fixture.no' }), 'eq', 2)).errors[0].message, /Unknown tag/);
    assert.match(check(compare(count({ type: 'nope' }), 'eq', 2)).errors[0].message, /Unknown card type/);
    assert.match(check(compare(count({ cost: { op: 'near', value: 1 } }), 'eq', 2)).errors[0].path, /cost/);
    assert.match(check(compare({ f: 'resource', of: 'self', key: 'xp' }, 'eq', 2)).errors[0].message, /Unknown key/);
    assert.match(
        check(compare({ f: 'statusStacks', of: 'self', status: 'fixture.no' }, 'eq', 2)).errors[0].message,
        /unknown status id/,
    );
    assert.match(check(compare({ f: 'turn', extra: 1 }, 'eq', 2)).errors[0].message, /Unknown field 'extra'/);
});

test('a count over an opponent warns that it can never resolve', () =>
{
    const result = check(compare(count({ of: 'opponent' }), 'ge', 1));
    assert.deepEqual(result.errors, []);
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0].message, /compare over it is false/);
});

test('tagOn and inZone check their refs, and macros must exist', () =>
{
    assert.deepEqual(check({ p: 'tagOn', of: 'source', tag: KNOWN_TAG }).errors, []);
    assert.match(check({ p: 'tagOn', of: 'self', tag: KNOWN_TAG }).errors[0].message, /Unknown entity ref/);
    assert.match(check({ p: 'tagOn', of: 'card', tag: 'fixture.no' }).errors[0].message, /Unknown tag/);
    assert.deepEqual(check({ p: 'inZone', card: 'event', zone: 'discard', of: 'any' }).errors, []);
    assert.match(check({ p: 'inZone', card: 'other', zone: 'hand', of: 'owner' }).errors[0].message, /Unknown card ref/);
    assert.match(check({ p: 'inZone', card: 'self', zone: 'nowhere', of: 'owner' }).errors[0].message, /Unknown card zone/);
    assert.match(check({ p: 'macro', id: 'fixtureNoSuchMacro' }).errors[0].message, /unknown condition macro/);
});

test('the new conditions nest inside all, any and not', () =>
{
    const nested = {
        p: 'all',
        preds: [
            compare(count({}), 'ge', 2),
            { p: 'not', pred: { p: 'tagOn', of: 'card', tag: KNOWN_TAG } },
            { p: 'any', preds: [{ p: 'inZone', card: 'self', zone: 'hand', of: 'owner' }] },
        ],
    };
    assert.deepEqual(check(nested), { errors: [], warnings: [] });
    nested.preds[0] = compare(count({ zone: 'nowhere' }), 'ge', 2);
    assert.equal(check(nested).errors.length, 1);
});

test('a field a condition entry marks required must be given, for every condition', () =>
{
    const missing = (condition) => check(condition).errors.map((error) => error.message).join('|');
    assert.match(missing({ p: 'tagOn', tag: KNOWN_TAG }), /\.of is required by 'tagOn'/);
    assert.match(missing({ p: 'inZone', card: 'self', zone: 'hand' }), /\.of is required by 'inZone'/);
    assert.match(missing({ p: 'inZone', zone: 'hand', of: 'owner' }), /\.card is required by 'inZone'/);
    assert.match(missing({ p: 'compare' }), /\.args is required by 'compare'/);
    assert.match(missing({ p: 'macro' }), /\.id is required by 'macro'/);
    assert.match(missing({ p: 'hasStatus', of: 'self' }), /\.status is required by 'hasStatus'/);
    assert.match(missing({ p: 'random' }), /\.pct is required by 'random'/);
    assert.match(missing({ p: 'not' }), /\.pred is required by 'not'/);
});

test('a value source must be given its required fields', () =>
{
    const missing = (source) => check(compare(source, 'eq', 1)).errors.map((error) => error.message).join('|');
    assert.match(missing({ f: 'count', of: 'owner' }), /\.zone is required by 'count'/);
    assert.match(missing({ f: 'count', zone: 'hand' }), /\.of is required by 'count'/);
    assert.match(missing({ f: 'resource', of: 'self' }), /\.key is required by 'resource'/);
    assert.match(missing({ f: 'eventValue' }), /\.field is required by 'eventValue'/);
});

test('a vocabulary entry cannot require a field it does not accept', () =>
{
    const problems = ValidateVocabulary('conditions', [
        { id: 'fixtureCheck', words: 'w', handler: 'h', fields: ['a'], required: ['a', 'b'] },
    ]);
    assert.match(problems[0], /requires fields it does not accept: b/);
});

test('a macro body missing a required field is named', () =>
{
    const entries = [{ id: 'random', words: 'w', handler: 'h', fields: ['pct'], required: ['pct'] }];
    const problems = ValidateConditionTree({ p: 'random' }, entries, 'macros.fixtureM');
    assert.match(problems[0], /macros\.fixtureM\.pct is required by 'random'/);
});
