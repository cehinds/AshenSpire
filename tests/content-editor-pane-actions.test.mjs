import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ContentPanelShown } from '../tools/score-studio/contentEditor/contentPanelShown.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { DraftedContentApi } from '../tools/score-studio/contentEditor/offlineContentApi.js';

const config = JSON.parse(readFileSync(new URL('../tools/score-studio/contentEditor/contentApi.json', import.meta.url)));
const path = 'games/ashenspire/packs/core/rewards.json';

test('Rules actions follow the visible mounted pane rather than the gallery active class', () =>
{
    const panel = { isConnected: true, classList: { contains: () => false },
        closest: selector => selector.includes('data-customization-view') ? {} : null };
    assert.equal(ContentPanelShown(panel), true);
    panel.closest = () => ({});
    assert.equal(ContentPanelShown(panel), false);
    panel.closest = () => null;
    panel.classList.contains = () => true;
    assert.equal(ContentPanelShown(panel), true);
    panel.isConnected = false;
    assert.equal(ContentPanelShown(panel), false);
});

test('Revert rereads canonical server content, removes an adopted draft and clears dirty state', async () =>
{
    const originalFetch = globalThis.fetch;
    const draftText = '{"combatOfferCount":{"min":4}}';
    const diskText = '{"combatOfferCount":{"min":3}}';
    const drafts = new Map([[path, draftText]]);
    const api = new DraftedContentApi(config, { Has: key => drafts.has(key),
        Read: key => drafts.get(key), Base: () => diskText, Remove: key => drafts.delete(key) });
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ text: diskText }) });
    try
    {
        const store = new ContentStore(api, 2, () => {});
        await store.Load(path);
        store.MarkChanged(path);
        assert.equal(store.Root(path).combatOfferCount.min, 4);
        assert.equal(store.File(path).dirty, true);
        await store.RevertAll();
        assert.equal(store.Root(path).combatOfferCount.min, 3);
        assert.equal(store.File(path).dirty, false);
        assert.equal(drafts.has(path), false);
    }
    finally
    {
        globalThis.fetch = originalFetch;
    }
});

test('a failed canonical reread preserves the workspace draft', async () =>
{
    const originalFetch = globalThis.fetch;
    const drafts = new Map([[path, '{"min":4}']]);
    const api = new DraftedContentApi(config, { Has: key => drafts.has(key),
        Read: key => drafts.get(key), Remove: key => drafts.delete(key) });
    globalThis.fetch = async () => ({ ok: false, json: async () => ({ error: 'unavailable' }) });
    try
    {
        await assert.rejects(api.RevertFile(path), /unavailable/);
        assert.equal(drafts.has(path), true);
    }
    finally
    {
        globalThis.fetch = originalFetch;
    }
});
