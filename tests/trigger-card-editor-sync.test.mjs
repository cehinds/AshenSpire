import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { TriggerCardBridge } from '../tools/score-studio/triggerCardBridge.js';
import { CreatePackCardBaseline } from '../tools/score-studio/packCardChanges.js';
import { CardReactionOwners } from '../tools/score-studio/studio/triggerCardOwners.js';
import { SaveTriggerReaction } from '../tools/trigger-builder-store.mjs';
import { TextHash } from '../tools/content-editor-hash.mjs';
import { InitStudioSaveUi } from '../tools/score-studio/studioSaveUi.js';
import { ClearStudioSaveFiles } from '../tools/score-studio/studioSave.js';
import { ReadStudioSave, SaveStudioSave } from '../tools/score-studio-save.mjs';

const CARD_PATH = 'games/ashenspire/packs/core/cards.json';
const VISUAL_PATH = 'content/source/combatVisualBindings.json';
const fixture = JSON.parse(readFileSync(new URL('./fixtures/score-studio-context-save.json',
    import.meta.url), 'utf8'));

async function setup()
{
    const root = mkdtempSync(join(tmpdir(), 'trigger-card-sync-'));
    const originals = fixture.cards.map((card) => ({
        ...card, effects: [{ op: 'block', target: 'self', amount: 1 }],
    }));
    const state = { cards: structuredClone(originals), selectedCardId: originals[0].id };
    const baseline = CreatePackCardBaseline((id) => originals.find((card) => card.id === id));
    for (const [path, text] of [[CARD_PATH, JSON.stringify(originals)], [VISUAL_PATH, '[]\n']])
    {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), text);
    }
    const readCatalog = async () =>
    {
        const sources = {
            [CARD_PATH]: readFileSync(join(root, CARD_PATH), 'utf8'),
            [VISUAL_PATH]: readFileSync(join(root, VISUAL_PATH), 'utf8'),
        };
        const cards = JSON.parse(sources[CARD_PATH]);
        return { owners: CardReactionOwners(cards), sources, bundle: { cards },
            visuals: JSON.parse(sources[VISUAL_PATH]), references: {} };
    };
    const bridge = new TriggerCardBridge({
        cards: () => state.cards,
        baselineOf: (id) => baseline.baselineOf(id),
        markSaved: (snapshot) => baseline.markSaved(snapshot),
        normalize: (card) => card,
        installRuntime() {}, cardOverride() {}, changed() {},
    });
    return { root, state, baseline, readCatalog, bridge };
}

test('canonical reaction save reconciles Properties and the next real contextual card Save', async () =>
{
    const { root, state, baseline, readCatalog, bridge } = await setup();
    const before = await readCatalog();
    const owner = before.owners[0];
    state.cards[1].name = 'Unrelated draft';
    const token = bridge.BeforeSave(owner);
    const effects = [{ op: 'block', target: 'self', amount: 3 }];
    await SaveTriggerReaction(root, {
        ownerKey: owner.key, index: 0, source: 'any',
        trigger: { on: 'cardPlayed', do: effects }, visuals: [], visualEvent: 'blockGained',
        baseHashes: {
            [CARD_PATH]: TextHash(before.sources[CARD_PATH]),
            [VISUAL_PATH]: TextHash(before.sources[VISUAL_PATH]),
        },
    }, { readCatalog, rebuild: async () => [] });
    bridge.AfterSave(owner, await readCatalog(), token);
    assert.deepEqual(state.cards[0].effects, effects);
    assert.equal(state.cards[1].name, 'Unrelated draft');
    const changes = () => baseline.changes(state.cards, () => true);
    assert.deepEqual(changes().map((card) => card.id), [state.cards[1].id]);
    ClearStudioSaveFiles();
    const ui = InitStudioSaveUi({
        state, packCardChanges: changes, packRemovedIds: () => [],
        snapshotPackCards: () => baseline.snapshot(state.cards, () => true, []),
        markPackCardsSaved: (snapshot) => baseline.markSaved(snapshot),
        isLocalServer: true, isTextEntry: () => false, clone: structuredClone,
        writeDraftNow() {}, refreshDirtyStatus() {}, toast() {}, download() {},
        fetchJson: async (url, options) =>
        {
            const result = options?.method === 'POST'
                ? SaveStudioSave(root, JSON.parse(options.body), { runBuildStep() {} })
                : ReadStudioSave(root);
            return { status: 200, json: { ok: true, ...result } };
        },
    });
    globalThis.document = { activeElement: null };
    await ui.loadSavedFiles();
    state.cards[0].name = 'Later Properties edit';
    await ui.saveCurrentCard();
    const saved = JSON.parse(readFileSync(join(root, CARD_PATH), 'utf8'));
    assert.deepEqual(saved[0].effects, effects);
    assert.ok(saved[0].reactionIds.played);
    assert.equal(saved[0].name, 'Later Properties edit');
    assert.equal(saved[1].name, fixture.cards[1].name);
    assert.deepEqual(changes().map((card) => card.id), [state.cards[1].id]);
});

test('dirty owner refuses before writing; edits made during a save remain explicit drafts', async () =>
{
    const { state, baseline, readCatalog, bridge } = await setup();
    const catalog = await readCatalog();
    const owner = catalog.owners[0];
    state.cards[0].name = 'Unsaved name';
    assert.throws(() => bridge.BeforeSave(owner), /unsaved edits/);
    state.cards[0].name = fixture.cards[0].name;
    const token = bridge.BeforeSave(owner);
    state.cards[0].name = 'Typed while saving';
    catalog.bundle.cards[0].effects[0].amount = 4;
    catalog.bundle.cards[0].reactionIds = { played: 'saved-reaction' };
    assert.equal(bridge.AfterSave(owner, catalog, token), true);
    assert.equal(state.cards[0].name, 'Typed while saving');
    assert.equal(state.cards[0].effects[0].amount, 4);
    const change = baseline.changes(state.cards, () => true)[0];
    assert.deepEqual(Object.keys(change.set), ['name']);
});
