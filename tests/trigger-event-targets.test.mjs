// The Target picker of a trigger effect offers the attacker on the events whose payload names one.
import test from 'node:test';
import assert from 'node:assert/strict';
import './studioBrowserShim.mjs';
import '../tools/score-studio/studio/cardEdit.js';
import * as view from '../tools/score-studio/studio/workspace/inspector/effectsViewModel.js';
import fixture from './fixtures/trigger-event-targets.json' with { type: 'json' };

const valuesOf = (choices) => choices.map((choice) => choice.value);

test(fixture.titles.offered, () =>
{
    const choices = view.TriggerTargetChoices(fixture.withAttacker);
    const attacker = choices.find((choice) => choice.value === fixture.target);
    assert.equal(attacker?.label, fixture.label);
});

test(fixture.titles.others, () =>
{
    const choices = view.TriggerTargetChoices(fixture.withoutAttacker);
    assert.equal(valuesOf(choices).includes(fixture.target), false);
    assert.deepEqual(valuesOf(choices), valuesOf(view.TargetChoices()));
});
