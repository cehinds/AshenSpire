// The card Type picker reads the card categories of the open Game rules draft.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ApplyCardTypesDraft,
    CardTypeRows,
} from '../tools/score-studio/studio/liveCardTypes.js';
import fixture from './fixtures/studio-live-card-types.json' with { type: 'json' };

const draftIds = fixture.draft.types.map((row) => row.id);

function listedIds()
{
    return CardTypeRows().map((row) => row.id);
}

test(fixture.titles.shipped, () =>
{
    ApplyCardTypesDraft(undefined);
    assert.ok(listedIds().length > draftIds.length);
    assert.ok(draftIds.every((id) => !listedIds().includes(id)));
});

test(fixture.titles.draft, () =>
{
    ApplyCardTypesDraft(JSON.stringify(fixture.draft));
    assert.deepEqual(listedIds(), draftIds);
});

test(fixture.titles.cleared, () =>
{
    ApplyCardTypesDraft(undefined);
    assert.ok(listedIds().length > draftIds.length);
});
