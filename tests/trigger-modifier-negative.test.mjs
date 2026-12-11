// A modifier trigger amount may go below 0 (a curse relic); Block and damage amounts may not.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const fixture = JSON.parse(readFileSync(
    new URL('./fixtures/trigger-modifier-negative.json', import.meta.url),
    'utf8',
));
const store = new Map();
globalThis.localStorage ??= {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
};
globalThis.location ??= {
    pathname: '/',
    search: '',
    href: 'http://localhost/',
};
await import('../tools/score-studio/studio/cardEdit.js');
const model = await import('../tools/score-studio/studio/workspace/inspector/triggersModel.js');
const edits = await import('../tools/score-studio/studio/workspace/inspector/triggersEdits.js');

function rowCount(record)
{
    return model.TriggerRows(record)[0].effects[0].count;
}

test('a modifier amount reads as signed with a range that allows negatives', () =>
{
    const count = rowCount(structuredClone(fixture.record));
    assert.equal(count.signed, true);
    assert.notEqual(count.rangeKey, 'amount');
});

test('typed modifier amounts survive the clamp, negatives included', () =>
{
    const record = structuredClone(fixture.record);
    const kept = fixture.typedAmounts.map((typed) =>
    {
        const { rangeKey } = rowCount(record);
        edits.SetTriggerCount(record, 0, 0, 'amount', typed, rangeKey);
        return record.triggers[0].do[0].amount;
    });
    assert.deepEqual(kept, fixture.expectedClamped);
});

test('a negative modifier is worded as a loss', () =>
{
    const record = structuredClone(fixture.record);
    edits.SetTriggerCount(record, 0, 0, 'amount', -1, rowCount(record).rangeKey);
    const text = JSON.stringify(model.TriggerRows(record));
    assert.ok(text.includes(fixture.negativeClause));
});

test('a Block amount still stops at 0', () =>
{
    const record = structuredClone(fixture.record);
    record.triggers[0].do[0] = {
        op: 'block',
        target: 'self',
        amount: 2,
    };
    const { rangeKey } = rowCount(record);
    assert.equal(rangeKey, fixture.blockRangeKey);
    edits.SetTriggerCount(record, 0, 0, 'amount', fixture.blockTyped, rangeKey);
    assert.equal(record.triggers[0].do[0].amount, fixture.blockClamped);
});

const features = await import('../tools/score-studio/studio/featureDefaults.js');

test('a held modifier shows no Target and a saved one is dropped on the next edit', () =>
{
    const record = structuredClone(fixture.staleTargetRecord);
    assert.equal(model.TriggerRows(record)[0].effects[0].target, null);
    features.DropIgnoredTargets(record);
    assert.equal(Object.hasOwn(record.triggers[0].do[0], 'target'), false);
});

test('a new modifier effect is written without a target', () =>
{
    const record = structuredClone(fixture.record);
    edits.AddTriggerEffect(record, 0, 'effect:modifier');
    const added = record.triggers[0].do.at(-1);
    assert.equal(added.op, 'modifier');
    assert.equal(Object.hasOwn(added, 'target'), false);
});
