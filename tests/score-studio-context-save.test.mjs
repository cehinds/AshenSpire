import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { InitStudioSaveUi } from '../tools/score-studio/studioSaveUi.js';
import { ClearStudioSaveFiles, StudioSaveResult } from '../tools/score-studio/studioSave.js';
import { CreatePackCardBaseline } from '../tools/score-studio/packCardChanges.js';
import { StudioPackCardsPath, StudioSaveDir } from '../tools/score-studio/studioSaveFiles.js';
import { ReadStudioSave, SaveStudioSave } from '../tools/score-studio-save.mjs';

const fixture = JSON.parse(readFileSync(new URL(
    './fixtures/score-studio-context-save.json', import.meta.url,
), 'utf8'));

async function setup(local = true)
{
    ClearStudioSaveFiles();
    const root = mkdtempSync(join(tmpdir(), 'studio-context-save-'));
    const path = join(root, StudioPackCardsPath);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(fixture.cards, null, 2) + '\n');
    const state = {
        cards: structuredClone(fixture.cards),
        selectedCardId: fixture.cards[0].id,
        artLayers: { layers: [] },
        itemArtLayers: { layers: [] },
        customDecks: [{ id: 'draft-only-deck' }],
    };
    const baseline = CreatePackCardBaseline(id => fixture.cards.find(card => card.id === id));
    const changes = () => baseline.changes(state.cards, () => true);
    let onPost;
    const requests = [];
    const downloads = [];
    const ui = InitStudioSaveUi({
        state,
        packCardChanges: changes,
        packRemovedIds: () => [fixture.removedOther],
        snapshotPackCards: () => baseline.snapshot(state.cards, () => true, [fixture.removedOther]),
        markPackCardsSaved: snapshot => baseline.markSaved(snapshot),
        isLocalServer: local,
        isTextEntry: () => false,
        clone: structuredClone,
        writeDraftNow() {},
        refreshDirtyStatus() {},
        toast() {},
        download: (name, value) => downloads.push(value),
        fetchJson: async (url, init) =>
        {
            if (init?.method === 'POST')
            {
                const body = JSON.parse(init.body);
                requests.push(body);
                onPost?.(body);
                const result = SaveStudioSave(root, body, { runBuildStep() {} });
                return { status: 200, json: { ok: true, ...result } };
            }
            return { status: 200, json: { ok: true, ...ReadStudioSave(root) } };
        },
    });
    globalThis.document = { activeElement: null };
    await ui.loadSavedFiles();
    state.cards.forEach((card, index) => { card.name = fixture.editedNames[index]; });
    return { root, path, state, baseline, changes, requests, downloads, ui,
        beforePost: callback => { onPost = callback; } };
}

test('context Save merges one card, leaves another dirty and writes no workspace exports', async () =>
{
    const context = await setup();
    const workspace = JSON.stringify(context.state.customDecks);
    const outcome = await context.ui.saveCurrentCard();
    assert.equal(outcome.result, StudioSaveResult.Saved);
    assert.deepEqual(Object.keys(context.requests[0].files), ['cards']);
    assert.deepEqual(context.requests[0].files.cards.removedCardIds, []);
    const saved = JSON.parse(readFileSync(context.path, 'utf8'));
    assert.equal(saved[0].name, fixture.editedNames[0]);
    assert.deepEqual(saved[1], fixture.cards[1]);
    assert.deepEqual(context.changes().map(card => card.id), [fixture.cards[1].id]);
    assert.equal(JSON.stringify(context.state.customDecks), workspace);
    assert.equal(existsSync(join(context.root, StudioSaveDir)), false);
    assert.equal(context.ui.hasChangedFiles(), true);
});

test('new custom card saves independently and a removed selection never submits deletion', async () =>
{
    const context = await setup();
    context.state.cards.push(structuredClone(fixture.newCard));
    context.state.selectedCardId = fixture.newCard.id;
    assert.equal((await context.ui.saveCurrentCard()).result, StudioSaveResult.Saved);
    const saved = JSON.parse(readFileSync(context.path, 'utf8'));
    assert.deepEqual(saved.find(card => card.id === fixture.newCard.id), fixture.newCard);
    assert.deepEqual(context.changes().map(card => card.id), fixture.cards.map(card => card.id));
    context.state.selectedCardId = fixture.removedOther;
    await context.ui.saveCurrentCard();
    assert.equal(context.requests.length, 1);
});

test('online contextual export contains one card and leaves drafts unsaved', async () =>
{
    const context = await setup(false);
    assert.equal((await context.ui.saveCurrentCard()).result, StudioSaveResult.Downloaded);
    assert.deepEqual(Object.keys(context.downloads[0].files), ['cards']);
    assert.equal(context.downloads[0].files.cards.cards.length, 1);
    assert.equal(context.requests.length, 0);
    assert.equal(context.changes().length, 2);
});


test('edits made while a contextual Save is in flight stay dirty', async () =>
{
    const context = await setup();
    context.beforePost(() => { context.state.cards[0].name = 'Later unsaved edit'; });
    await context.ui.saveCurrentCard();
    const saved = JSON.parse(readFileSync(context.path, 'utf8'));
    assert.equal(saved[0].name, fixture.editedNames[0]);
    assert.equal(context.changes().length, 2);
    assert.equal(context.state.cards[0].name, 'Later unsaved edit');
});
