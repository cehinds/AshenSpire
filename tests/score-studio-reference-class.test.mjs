import assert from 'node:assert/strict';
import test from 'node:test';
import fixture from './fixtures/score-studio-reference-class.json' with { type: 'json' };
import { MemoryStorage } from './helpers/studioStorage.mjs';

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= fixture.location;
await import('../tools/score-studio/studio/cardEdit.js');
const { UNLOCK_META, studioRegistries } = await import('../tools/score-studio/studio/studioCore.js');
const { RefContextFor, ResetRefContexts } = await import('../tools/score-studio/studio/cardModel.js');


function withNoCompletedRuns(run)
{
    const ledger = Object.values(UNLOCK_META.gameProfileUnlocks)[0];
    const saved = ledger.completedRunIds;
    ledger.completedRunIds = [];
    ResetRefContexts();
    try
    {
        return run();
    }
    finally
    {
        ledger.completedRunIds = saved;
        ResetRefContexts();
    }
}

test(fixture.titles.fallback, () =>
{
    assert.ok(studioRegistries.classes.has(fixture.lockedCardClass));
    const context = withNoCompletedRuns(() => RefContextFor({
        class: fixture.lockedCardClass,
        tags: [],
    }));
    assert.equal(context.cls, fixture.openClass);
});

test(fixture.titles.open, () =>
{
    const context = withNoCompletedRuns(() => RefContextFor({
        class: fixture.openCardClass,
        tags: [],
    }));
    assert.equal(context.cls, fixture.openCardClass);
});
