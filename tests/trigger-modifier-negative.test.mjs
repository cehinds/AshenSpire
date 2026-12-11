// A modifier trigger amount may go below 0 (a curse relic); Block and damage amounts may not.
import test from 'node:test';
import assert from 'node:assert/strict';
import './studioBrowserShim.mjs';
import '../tools/score-studio/studio/cardEdit.js';
import * as features from '../tools/score-studio/studio/featureDefaults.js';
import * as model from '../tools/score-studio/studio/workspace/inspector/triggersModel.js';
import * as edits from '../tools/score-studio/studio/workspace/inspector/triggersEdits.js';
import fixture from './fixtures/trigger-modifier-negative.json' with { type: 'json' };

const { titles, names } = fixture;
const FIRST = names.triggerIndex;

function rowCount(record)
{
    return model.TriggerRows(record)[FIRST].effects[FIRST].count;
}

function setAmount(record, typed)
{
    edits.SetTriggerCount(record, FIRST, FIRST, names.amount, typed, rowCount(record).rangeKey);
    return record.triggers[FIRST].do[FIRST].amount;
}

test(titles.signed, () =>
{
    const count = rowCount(structuredClone(fixture.record));
    assert.equal(count.signed, true);
    assert.notEqual(count.rangeKey, names.amount);
});

test(titles.clamp, () =>
{
    const record = structuredClone(fixture.record);
    const kept = fixture.typedAmounts.map((typed) => setAmount(record, typed));
    assert.deepEqual(kept, fixture.expectedClamped);
});

test(titles.worded, () =>
{
    const record = structuredClone(fixture.record);
    setAmount(record, names.negativeAmount);
    const text = JSON.stringify(model.TriggerRows(record));
    assert.ok(text.includes(fixture.negativeClause));
});

test(titles.block, () =>
{
    const record = structuredClone(fixture.record);
    record.triggers[FIRST].do[FIRST] = {
        op: names.blockOp,
        target: names.blockTarget,
        amount: names.blockAmount,
    };
    assert.equal(rowCount(record).rangeKey, fixture.blockRangeKey);
    assert.equal(setAmount(record, fixture.blockTyped), fixture.blockClamped);
});

test(titles.stale, () =>
{
    const record = structuredClone(fixture.staleTargetRecord);
    assert.equal(model.TriggerRows(record)[FIRST].effects[FIRST].target, null);
    features.DropIgnoredTargets(record);
    assert.equal(Object.hasOwn(record.triggers[FIRST].do[FIRST], names.target), false);
});

test(titles.fresh, () =>
{
    const record = structuredClone(fixture.record);
    edits.AddTriggerEffect(record, FIRST, names.addModifier);
    const added = record.triggers[FIRST].do.at(-1);
    assert.equal(added.op, names.modifierOp);
    assert.equal(Object.hasOwn(added, names.target), false);
});
