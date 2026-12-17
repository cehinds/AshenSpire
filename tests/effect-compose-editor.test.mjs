// The Studio Triggers editor nests effects: the model reads every nested list, and each edit
// (move, copy, remove, add, set a condition or a count) works on an effect by its path.
import test from 'node:test';
import assert from 'node:assert/strict';
import './studioBrowserShim.mjs';
import '../tools/score-studio/studio/cardEdit.js';
import * as model from '../tools/score-studio/studio/workspace/inspector/triggersModel.js';
import * as edits from '../tools/score-studio/studio/workspace/inspector/triggersEdits.js';
import source from './fixtures/effect-compose-editor.json' with { type: 'json' };


const { trigger: TRIGGER, paths, fields } = source;
const FIRST = 0;

function freshCard()
{
    return structuredClone(source.card);
}

function amountsOf(list)
{
    return list.map(effect => effect.amount);
}

test(source.titles.model, () =>
{
    const [row] = model.TriggerRows(freshCard());
    const [ifElse, repeat] = row.effects;
    assert.equal(ifElse.children.length, source.childLabelsOf.ifElse);
    assert.equal(repeat.children.length, source.childLabelsOf.repeat);
    const [thenList] = ifElse.children;
    assert.equal(thenList.listPath, paths.then);
    assert.equal(thenList.parts[1].doIndex, paths.thenSecond);
    assert.equal(thenList.parts[1].position, 1);
    assert.equal(thenList.parts[1].siblings, thenList.parts.length);
    assert.equal(ifElse.conditions[FIRST].field, fields.condition);
});

test(source.titles.move, () =>
{
    const card = freshCard();
    edits.MoveTriggerEffect(card, TRIGGER, paths.thenFirst, 1);
    assert.deepEqual(amountsOf(card.triggers[TRIGGER].do[FIRST].then), source.amounts.reordered);
});

test(source.titles.copyRemove, () =>
{
    const card = freshCard();
    edits.DuplicateTriggerEffect(card, TRIGGER, paths.thenFirst);
    assert.deepEqual(amountsOf(card.triggers[TRIGGER].do[FIRST].then), source.amounts.duplicated);
    const other = freshCard();
    edits.RemoveTriggerEffect(other, TRIGGER, paths.thenFirst);
    assert.deepEqual(amountsOf(other.triggers[TRIGGER].do[FIRST].then), source.amounts.afterRemove);
});

test(source.titles.add, () =>
{
    const card = freshCard();
    edits.AddTriggerEffect(card, TRIGGER, source.addFeature, paths.repeatList);
    assert.equal(card.triggers[TRIGGER].do[1].do.length, 1);
    edits.AddTriggerEffect(card, TRIGGER, source.addFeature, paths.elseList);
    assert.equal(card.triggers[TRIGGER].do[FIRST].else.length, source.amounts.elseLength);
});

test(source.titles.set, () =>
{
    const card = freshCard();
    edits.SetEffectCondition(card, TRIGGER, paths.ifElse, fields.condition, source.newCondition);
    assert.deepEqual(card.triggers[TRIGGER].do[FIRST].when, source.newCondition);
    edits.SetTriggerCount(card, TRIGGER, paths.repeat, fields.count, source.newTimes, fields.count);
    assert.equal(card.triggers[TRIGGER].do[1].times, source.newTimes);
    assert.equal(model.TriggerRows(card)[0].effects[1].count.value, source.newTimes);
});
