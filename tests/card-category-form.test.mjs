// A card category hides the card form fields its flags and hide list name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ApplyCardTypesDraft } from '../tools/score-studio/studio/liveCardTypes.js';
import {
    HiddenFormFieldIds,
    ShownFormFieldIds,
} from '../tools/score-studio/studio/cardCategoryForm.js';
import fixture from './fixtures/card-category-flags.json' with { type: 'json' };

const { registry, costlessCard, plainCard } = fixture;

test.beforeEach(() => ApplyCardTypesDraft(JSON.stringify(registry)));
test.after(() => ApplyCardTypesDraft(undefined));

test(fixture.titles.form, () =>
{
    assert.deepEqual(HiddenFormFieldIds(costlessCard), fixture.expectedHidden);
    assert.deepEqual(HiddenFormFieldIds(plainCard), []);
});

test(fixture.titles.shown, () =>
{
    const { all, shown } = fixture.shownCase;
    assert.deepEqual(ShownFormFieldIds(costlessCard, all), shown);
});
