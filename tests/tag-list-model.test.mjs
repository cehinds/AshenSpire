// The Card Tag list: tags only, once each, with a count.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/tag-list-model.json' with { type: 'json' };
import { TagCounts } from '../tools/score-studio/studio/tagListModel.js';

const counts = TagCounts(fixture.cards, fixture.customTags);

test([fixture.titles.counts, fixture.titles.custom].join(fixture.titles.join), () =>
{
    assert.deepEqual(counts, fixture.expected);
});

test(fixture.titles.noCards, () =>
{
    const shown = counts.map(entry => entry.id);
    fixture.forbidden.forEach(text => assert.equal(shown.includes(text), false));
});
