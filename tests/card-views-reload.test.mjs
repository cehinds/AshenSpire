// After a Studio reload the card views follow the project's saved draft of the section.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import './helpers/studioStorageGlobal.mjs';
import './helpers/locationGlobal.mjs';
import FIXTURE from './fixtures/card-views-reload.json' with { type: 'json' };

const { balance } = await import('../src/content/balance.js');
const { CardViewsStyleText } = await import('../src/ui/components/cardViews.js');
const { state } = await import('../tools/score-studio/studio/studioState.js');
const { SyncCardViewsFromDraft } = await import(
    '../tools/score-studio/studio/cardViewsSync.js'
);

test(FIXTURE.title, () =>
{
    const shipped = structuredClone(balance.cardViews);
    const drafted = structuredClone(shipped);
    drafted.views.find((view) => view.id === FIXTURE.viewId).parts[FIXTURE.partId] = FIXTURE.state;
    state.gameContent = { [FIXTURE.file]: JSON.stringify(drafted) };
    try
    {
        SyncCardViewsFromDraft();
        const view = balance.cardViews.views.find((row) => row.id === FIXTURE.viewId);
        assert.equal(view.parts[FIXTURE.partId], FIXTURE.state);
        assert.ok(CardViewsStyleText().includes(FIXTURE.expectedSelector));
    }
    finally
    {
        state.gameContent = {};
        Object.assign(balance.cardViews, shipped);
    }
});
