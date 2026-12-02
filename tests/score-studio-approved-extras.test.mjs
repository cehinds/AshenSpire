// Unit tests for §12 approved extras: project recent/rename/delete/revert/changes and deck import/stats.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ReadTestFixture } from './helpers/test-fixture.mjs';
import { scoring as shippedScoring } from '../src/content/generated/scoring.js';
import {
    DeleteStudioProject,
    ListStudioProjects,
    SaveStudioProject,
} from '../tools/score-studio-projects.mjs';
import { CreateMemoryBackend } from '../tools/score-studio/projects/projectBackends.js';
import {
    BuildProjectRecord,
    DefaultProjectId,
    ProjectStorageNames,
} from '../tools/score-studio/projects/projectFormat.js';
import { ProjectStore } from '../tools/score-studio/projects/projectStore.js';
import { ProjectSession } from '../tools/score-studio/projects/projectSession.js';
import { BuildProjectGameChanges } from '../tools/score-studio/projects/projectChanges.js';
import {
    ComputeDeckStats,
    DeckExportBundle,
    ImportDeckBundle,
} from '../tools/score-studio/deckActions.js';

const fixture = ReadTestFixture('studio-approved-extras.json');

function memoryStorage()
{
    const map = new Map();
    return {
        getItem: (key) => map.get(key) ?? null,
        setItem: (key, value) => map.set(key, String(value)),
        removeItem: (key) => map.delete(key),
    };
}

function makeSession(store, storage, overrides = {})
{
    const reloads = [];
    const toasts = [];
    const notices = [];
    const session = new ProjectSession({
        store,
        storage,
        keys: {
            draft: 'draft',
            workingContext: 'ctx',
            scope: ':test',
        },
        snapshot: () => ({
            savedAt: '2026-12-02T00:00:00.000Z',
            customCards: [],
            customDecks: [],
        }),
        workingContext: () => ({}),
        isStudioDirty: () => false,
        saveGame: async () => ({ result: 'saved' }),
        discardPendingDraft: () =>
        {},
        revision: () => 'rev1',
        emptySnapshot: () => ({
            savedAt: '2026-12-02T00:00:00.000Z',
            customCards: [],
            customDecks: [],
        }),
        currentDecks: () => [],
        decksDifferFromFile: () => false,
        onSaved: () =>
        {},
        draftRestored: () => true,
        handoffApplied: () => false,
        commitFocusedField: () =>
        {},
        isAutosaveOn: () => false,
        confirmSwitch: async () => 'discard',
        toast: (message) => toasts.push(message),
        notify: async (message) => notices.push(message),
        reload: () => reloads.push(true),
        download: () =>
        {},
        now: () => '2026-12-02T12:00:00.000Z',
        ...overrides,
    });
    return {
        session,
        reloads,
        toasts,
        notices,
    };
}

test('ProjectStore renames, removes, and refuses default project rename or delete', async () =>
{
    let clock = 1;
    const store = new ProjectStore({
        backend: CreateMemoryBackend(),
        now: () => `2026-12-02T00:00:0${clock++}.000Z`,
    });
    const first = await store.Create({ name: 'First Work' });
    const second = await store.Create({ name: 'Second Work' });

    const renamed = await store.Rename(first.id, 'Renamed Work');
    assert.equal(renamed.name, 'Renamed Work');
    assert.equal((await store.Read(first.id)).name, 'Renamed Work');

    await assert.rejects(() => store.Rename(DefaultProjectId, 'Nope'));
    await assert.rejects(() => store.Remove(DefaultProjectId));

    await store.Remove(second.id);
    assert.equal(await store.Read(second.id), null);
});

test('DeleteStudioProject removes stored file on disk and refuses default project', () =>
{
    const root = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    try
    {
        const record = BuildProjectRecord({
            id: 'temp-project',
            name: 'Temp Project',
            savedAt: '2026-12-02T10:00:00.000Z',
        });
        SaveStudioProject(root, { project: record });
        assert.equal(ListStudioProjects(root).length, 1);

        const result = DeleteStudioProject(root, 'temp-project');
        assert.equal(result.deleted, true);
        assert.equal(ListStudioProjects(root).length, 0);

        assert.throws(() => DeleteStudioProject(root, DefaultProjectId));
        assert.throws(() => DeleteStudioProject(root, 'temp-project'));
    }
    finally
    {
        rmSync(root, {
            recursive: true,
            force: true,
        });
    }
});

test('ProjectSession lists recent by savedAt, renames, reverts, and deletes active project', async () =>
{
    const baseBackend = CreateMemoryBackend();
    const backend = {
        ...baseBackend,
        kind: 'browser',
    };
    let step = 1;
    const store = new ProjectStore({
        backend,
        now: () => `2026-12-02T00:00:0${step++}.000Z`,
    });
    const older = await store.Create({
        name: 'Older',
        snapshot: {
            scoring: shippedScoring,
            customCards: [],
        },
    });
    const newer = await store.Create({
        name: 'Newer',
        snapshot: {
            scoring: shippedScoring,
            customCards: [{ id: 'test.saved' }],
        },
    });
    const activeKey = `${ProjectStorageNames.activeIdName}:test`;
    const storage = memoryStorage();
    storage.setItem(activeKey, newer.id);

    const { session, reloads } = makeSession(store, storage);
    await session.Init();
    assert.equal(session.Id, newer.id);

    const recent = await session.RecentProjects();
    assert.equal(recent[0].id, newer.id);
    assert.equal(recent[1].id, older.id);

    assert.equal(await session.RenameProject('Newest'), true);
    assert.equal(session.Name, 'Newest');

    assert.equal(await session.RevertProject(), true);
    assert.equal(reloads.length, 1);
    assert.ok(storage.getItem('draft').includes('test.saved'));

    assert.equal(await session.DeleteProject(), true);
    assert.equal(reloads.length, 2);
    assert.equal(await store.Read(newer.id), null);
    assert.equal(storage.getItem(activeKey), DefaultProjectId);
});

test('BuildProjectGameChanges reports card, deck, scoring, and Game rules diffs', () =>
{
    const baseCards = new Map(fixture.cards.map((card) => [card.id, card]));
    const editedCard = {
        ...fixture.cards[0],
        cost: 3,
    };
    const result = BuildProjectGameChanges({
        cards: [
            editedCard,
            fixture.cards[1],
            fixture.bundledCard,
        ],
        gameCardOf: (id) => baseCards.get(id) ?? null,
        removedCardIds: ['test.betaCard'],
        customDecks: [fixture.deck],
        shippedDecks: fixture.shippedDecks,
        scoring: { costs: { sp: { weight: -6 } } },
        repoScoring: { costs: { sp: { weight: -5 } } },
        gameContent: { 'content/source/balanceRarities.json': '{"rarities":[]}' },
        gameContentBases: { 'content/source/balanceRarities.json': '{"rarities":[1]}' },
    });
    assert.equal(result.files.length, 4);
    assert.ok(result.files[0].rows.some((row) => row.field === 'cost'));
    assert.ok(result.files[0].rows.some((row) => row.after === '(added)'));
    assert.ok(result.files[0].rows.some((row) => row.after === '(removed)'));
    assert.equal(result.files[1].rows.length, 2);
    assert.equal(result.files[2].rows.length, 1);
    assert.equal(result.files[3].path, 'content/source/balanceRarities.json');
});

test('ImportDeckBundle imports exported bundles, standalone decks, and bundled cards', () =>
{
    const state = {
        cards: [...fixture.cards],
        customDecks: [fixture.deck],
    };
    const bundle = DeckExportBundle(
        {
            cards: [
                ...fixture.cards,
                fixture.bundledCard,
            ],
            customDecks: [
                {
                    ...fixture.deck,
                    cardIds: [
                        ...fixture.deck.cardIds,
                        fixture.bundledCard.id,
                    ],
                },
            ],
        },
        {
            ...fixture.deck,
            cardIds: [
                ...fixture.deck.cardIds,
                fixture.bundledCard.id,
            ],
        },
    );
    const imported = ImportDeckBundle(state, JSON.stringify(bundle));
    assert.notEqual(imported.deck.id, fixture.deck.id);
    assert.equal(imported.customDecks.length, 2);
    assert.deepEqual(
        imported.importedCards.map((card) => card.id),
        [fixture.bundledCard.id],
    );

    const standalone = ImportDeckBundle(state, {
        name: 'Plain Deck',
        cardIds: ['test.alphaCard'],
    });
    assert.equal(standalone.deck.name, 'Plain Deck');
    assert.equal(standalone.importedCards.length, 0);

    assert.throws(() => ImportDeckBundle(state, '{not valid json'));
    assert.throws(() => ImportDeckBundle(state, '{}'));
});

test('ComputeDeckStats counts copies, unique cards, avg CP, cost curve, types, and rarities', () =>
{
    const state = {
        cards: [...fixture.cards],
        customDecks: [fixture.deck],
    };
    const stats = ComputeDeckStats(state, fixture.deck);
    assert.equal(stats.totalCards, 3);
    assert.equal(stats.uniqueCards, 2);
    assert.equal(stats.averageCp, 14);
    assert.equal(stats.costCurve[1], 2);
    assert.equal(stats.costCurve[2], 1);
    assert.deepEqual(stats.byType, {
        attack: 2,
        skill: 1,
    });
    assert.deepEqual(stats.byRarity, {
        common: 2,
        rare: 1,
    });
});
