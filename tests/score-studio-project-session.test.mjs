// The project session with fake page parts: unsaved checks, the switch handoff and Save.
import quietSave from './fixtures/score-studio-quiet-save.json' with { type: 'json' };
import startOptionStubs from './fixtures/score-studio-start-option-stubs.json' with { type: 'json' };
import { scoring as shippedScoring } from '../src/content/generated/scoring.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    CreateMemoryBackend,
} from '../tools/score-studio/projects/projectBackends.js';
import { ProjectStore } from '../tools/score-studio/projects/projectStore.js';
import {
    ProjectSession,
    SwitchChoice,
} from '../tools/score-studio/projects/projectSession.js';
import {
    HandoffMarkerKey,
    ClearDraftAsClean,
    ClearHandoffMarker,
    LoadHandoffDraft,
} from '../tools/score-studio/projects/projectHandoff.js';
import { DefaultProjectId } from '../tools/score-studio/projects/projectFormat.js';

const fixture = JSON.parse(
    readFileSync(new URL('./fixtures/score-studio-projects.json', import.meta.url), 'utf8'),
);
fixture.snapshot.scoring = structuredClone(shippedScoring);
const filesKind = 'files';
const draftKey = 'draft';
const contextKey = 'context';

const startOptions = startOptionStubs.options;

function fakeStorage()
{
    const map = new Map();
    return {
        getItem: (key) => map.get(key) ?? null,
        setItem: (key, value) => map.set(key, String(value)),
        removeItem: (key) => map.delete(key),
        has: (key) => map.has(key),
    };
}

function makeSession(overrides = {})
{
    const calls = {
        reloads: 0,
        toasts: [],
        savedGame: 0,
        saveOptions: [],
        frozen: 0,
        events: [],
    };
    const page = {
        snapshot: fixture.snapshot,
        decks: fixture.snapshot.customDecks,
    };
    const storage = fakeStorage();
    const deps = {
        store: new ProjectStore({
            backend: {
                ...CreateMemoryBackend(),
                kind: 'browser',
            },
        }),
        storage,
        keys: {
            draft: draftKey,
            workingContext: contextKey,
            scope: '',
        },
        snapshot: () =>
        {
            calls.events.push('snapshot');
            return page.snapshot;
        },
        workingContext: () => null,
        isStudioDirty: () => false,
        isAutosaveOn: () => true,
        currentDecks: () => page.decks,
        decksDifferFromFile: () => false,
        captureReview: () => JSON.stringify(page.snapshot),
        onSaved: checkpoint =>
        {
            calls.review = checkpoint;
            calls.events.push('saved');
        },
        draftRestored: () => true,
        handoffApplied: () => false,
        commitFocusedField: () => calls.events.push('commit'),
        saveGame: async (options) =>
        {
            calls.savedGame += 1;
            calls.saveOptions.push(options);
            return { result: 'saved' };
        },
        revision: () => 'rev',
        startOptions: () => startOptions,
        startSnapshot: () => ({
            ...fixture.snapshot,
            customCards: [],
        }),
        confirmSwitch: async () => SwitchChoice.Cancel,
        toast: (text) => calls.toasts.push(text),
        notify: async (text) => calls.toasts.push(text),
        reload: () => { calls.reloads += 1; },
        discardPendingDraft: () => { calls.frozen += 1; },
        download: () => {},
        now: () => '2026-11-30T12:00:00.000Z',
        ...overrides,
    };
    return {
        session: new ProjectSession(deps),
        calls,
        page,
        storage,
    };
}

test('the default project is the game: clean until the studio is dirty', async () =>
{
    let dirty = false;
    const { session } = makeSession({ isStudioDirty: () => dirty });
    await session.Init();
    assert.equal(session.Id, DefaultProjectId);
    assert.equal(session.HasUnsaved(), false);
    dirty = true;
    assert.equal(session.HasUnsaved(), true);
});

test('a switch with nothing unsaved writes the draft and reloads; New stores the project', async () =>
{
    const { session, calls, storage } = makeSession();
    await session.Init();
    const switched = await session.CreateProject({
        name: 'Beta',
        template: 'empty',
    });
    assert.equal(switched, true);
    assert.equal(calls.reloads, 1);
    assert.equal(JSON.parse(storage.getItem(draftKey)).studioSaveRevision, 'rev');
    assert.equal(storage.getItem('ashenspire:scoreStudioProject:v1'), 'beta');
});

test('unsaved changes ask first: Cancel stays, Discard switches, Save stores then switches', async () =>
{
    const answers = [
        SwitchChoice.Cancel,
        SwitchChoice.Discard,
        SwitchChoice.Save,
    ];
    const { session, calls, page } = makeSession({
        isStudioDirty: () => true,
        confirmSwitch: async () => answers.shift(),
    });
    await session.Init();
    assert.equal(await session.CreateProject({ name: 'One' }), false);
    assert.equal(calls.reloads, 0);
    assert.equal(await session.CreateProject({ name: 'Two' }), true);
    assert.equal(calls.savedGame, 0);
    page.snapshot = fixture.snapshot;
    assert.equal(await session.CreateProject({ name: 'Three' }), true);
    assert.equal(calls.savedGame, 1);
    const stored = await session.List();
    const names = stored.map((summary) => summary.name);
    assert.ok(names.includes('Two') && names.includes('Three'));
    assert.equal(names.includes('One'), false);
});

test('Save in a project other than the default never writes the game files', async () =>
{
    const first = makeSession();
    await first.session.Init();
    await first.session.CreateProject({ name: 'Gamma' });
    const reopened = makeSession({
        store: first.session.store,
        storage: first.storage,
    });
    await reopened.session.Init();
    assert.equal(reopened.session.Id, 'gamma');
    const outcome = await reopened.session.Save();
    assert.equal(outcome.result, 'saved');
    assert.equal(reopened.calls.savedGame, 0);
    await reopened.session.ExportToGame();
    assert.deepEqual(reopened.calls.saveOptions.at(-1), { explicit: true });
    assert.equal(reopened.calls.savedGame, 1);
});

test('an active project that cannot be read is recovered, never replaced by the default', async () =>
{
    const { session, storage, calls } = makeSession({
        store: new ProjectStore({ backend: CreateMemoryBackend() }),
    });
    storage.setItem('ashenspire:scoreStudioProject:v1', 'gone-project');
    const result = await session.Init();
    assert.equal(result.recoveredFrom, 'gone-project');
    assert.equal(session.IsDefault(), false);
    assert.equal(session.Name, 'Recovered project');
    assert.equal(storage.getItem('ashenspire:scoreStudioProject:v1'), 'gone-project');
    await session.Save();
    assert.equal(calls.savedGame, 0);
});

test('a failed switch write restores the keys, keeps autosave and tells the owner', async () =>
{
    const { session, storage, calls } = makeSession();
    await session.Init();
    storage.setItem(draftKey, 'old draft');
    const realSet = storage.setItem;
    storage.setItem = (key, value) =>
    {
        if (key === 'ashenspire:scoreStudioProject:v1')
        {
            throw new Error('quota');
        }
        realSet(key, value);
    };
    const switched = await session.CreateProject({
        name: 'Big',
        template: 'empty',
    });
    assert.equal(switched, false);
    assert.equal(calls.frozen, 0);
    assert.equal(calls.reloads, 0);
    assert.equal(storage.getItem(draftKey), 'old draft');
    assert.ok(calls.toasts.some((text) => text.includes('quota')));
});

test('a project past the size cap is refused before anything is written', async () =>
{
    const { session, storage, calls } = makeSession({
        startSnapshot: () => ({
            ...fixture.snapshot,
            padding: 'x'.repeat(fixture.oversizeBytes),
        }),
    });
    await session.Init();
    storage.setItem(draftKey, 'old draft');
    assert.equal(await session.CreateProject({
        name: 'Huge',
        template: 'empty',
    }), false);
    assert.equal(storage.getItem(draftKey), 'old draft');
    assert.equal(calls.frozen, 0);
});

test('Save and switch from the default project keeps its whole workspace', async () =>
{
    const backend = {
        ...CreateMemoryBackend(),
        kind: filesKind,
    };
    const { session, storage } = makeSession({
        store: new ProjectStore({ backend }),
        isStudioDirty: () => true,
        confirmSwitch: async () => SwitchChoice.Save,
    });
    await session.Init();
    await session.CreateProject({ name: 'Other' });
    const stored = await session.store.Read(DefaultProjectId);
    assert.deepEqual(stored.snapshot.scoring, fixture.snapshot.scoring);
    await session.OpenProject(DefaultProjectId);
    const draft = JSON.parse(storage.getItem(draftKey));
    assert.deepEqual(draft.scoring, fixture.snapshot.scoring);
});

test('with autosave off an explicit Save still writes the draft a reload restores', async () =>
{
    const first = makeSession();
    await first.session.Init();
    await first.session.CreateProject({ name: 'Delta' });
    const { storage } = first;
    const { session } = makeSession({
        store: first.session.store,
        storage,
        isAutosaveOn: () => false,
    });
    await session.Init();
    storage.removeItem(draftKey);
    await session.Save();
    assert.deepEqual(JSON.parse(storage.getItem(draftKey)).scoring, fixture.snapshot.scoring);
});

test('default, then a new empty project, then back to default keeps the game content', async () =>
{
    const backend = {
        ...CreateMemoryBackend(),
        kind: filesKind,
    };
    const store = new ProjectStore({ backend });
    const first = makeSession({ store });
    await first.session.Init();
    await first.session.CreateProject({
        name: 'QA Fresh',
        template: 'empty',
    });
    const emptyDraft = storageOf(first);
    assert.ok(JSON.parse(emptyDraft).removedCardIds.length > 0);
    const reopened = makeSession({
        store,
        storage: first.storage,
        snapshot: () => JSON.parse(emptyDraft),
    });
    await reopened.session.Init();
    assert.equal(reopened.session.Name, 'QA Fresh');
    await reopened.session.OpenProject(DefaultProjectId);
    assert.equal(first.storage.has(draftKey), false);
    const stored = await store.Read(DefaultProjectId);
    assert.equal(stored.snapshot, null);
});

function storageOf(made)
{
    return made.storage.getItem(draftKey);
}

test('a focused field is committed before Save, Export and the unsaved check take a snapshot', async () =>
{
    const { session, calls } = makeSession({
        isStudioDirty: () => true,
        confirmSwitch: async () => SwitchChoice.Cancel,
    });
    await session.Init();
    await session.CreateProject({ name: 'Focus' });
    assert.equal(calls.events.indexOf('commit') >= 0, true);
    calls.events.length = 0;
    await session.Save();
    assert.equal(calls.events[0], 'commit');
    calls.events.length = 0;
    session.Export();
    assert.equal(calls.events[0], 'commit');
    assert.ok(calls.events.includes('snapshot'));
});

test('a project whose restore failed is never rebaselined over; it opens as recovered', async () =>
{
    const first = makeSession();
    await first.session.Init();
    await first.session.CreateProject({
        name: 'Fragile',
        template: 'empty',
    });
    const before = JSON.stringify(await first.session.store.Read('fragile'));
    const reopened = makeSession({
        store: first.session.store,
        storage: first.storage,
        draftRestored: () => false,
        snapshot: () => ({ scoring: shippedScoring }),
    });
    const result = await reopened.session.Init();
    assert.equal(result.recoveredFrom, 'fragile');
    assert.equal(JSON.stringify(await first.session.store.Read('fragile')), before);
});

test('memory-only storage refuses every switch and keeps the workspace', async () =>
{
    const { session, calls, storage } = makeSession({
        store: new ProjectStore({ backend: CreateMemoryBackend() }),
    });
    await session.Init();
    storage.setItem(draftKey, 'kept draft');
    assert.equal(await session.CreateProject({ name: 'Lost' }), false);
    assert.equal(await session.OpenProject(DefaultProjectId), false);
    assert.equal(calls.reloads, 0);
    assert.equal(storage.getItem(draftKey), 'kept draft');
    assert.ok(calls.toasts.some((text) => text.includes('Export your project')));
    session.Export();
    assert.ok(calls.toasts.some((text) => text.startsWith('Exported')));
});

test('Save as stores the workspace as a new project, switches to it and leaves the original', async () =>
{
    const first = makeSession();
    await first.session.Init();
    await first.session.CreateProject({ name: 'Origin' });
    const reopened = makeSession({
        store: first.session.store,
        storage: first.storage,
    });
    await reopened.session.Init();
    const originalBefore = JSON.stringify(await reopened.session.store.Read('origin'));
    reopened.page.snapshot = {
        ...fixture.snapshot,
        removedCardIds: ['core.changed'],
    };
    assert.equal(await reopened.session.SaveAs('Origin'), true);
    assert.equal(reopened.calls.reloads, 1);
    assert.equal(first.storage.getItem('ashenspire:scoreStudioProject:v1'), 'origin-2');
    const copy = await reopened.session.store.Read('origin-2');
    assert.deepEqual(copy.snapshot.removedCardIds, ['core.changed']);
    assert.equal(JSON.stringify(await reopened.session.store.Read('origin')), originalBefore);
    assert.equal(reopened.calls.savedGame, 0);
});

test('Save as from the default project makes a normal project and never writes the game', async () =>
{
    const { session, calls } = makeSession();
    await session.Init();
    assert.equal(session.IsDefault(), true);
    assert.equal(await session.SaveAs('Copy of the game'), true);
    assert.equal(calls.savedGame, 0);
    const copy = await session.store.Read('copy-of-the-game');
    assert.equal(copy.id === DefaultProjectId, false);
    assert.ok(copy.snapshot);
});

async function openedProject(overrides = {})
{
    const first = makeSession();
    await first.session.Init();
    await first.session.CreateProject({
        name: 'Decky',
        template: 'empty',
    });
    const reopened = makeSession({
        store: first.session.store,
        storage: first.storage,
        ...overrides,
    });
    await reopened.session.Init();
    return {
        ...reopened,
        storage: first.storage,
    };
}

test('Save deck reads the open project saved decks, and a project save clears it', async () =>
{
    const { session, page, calls } = await openedProject();
    assert.equal(session.IsDefault(), false);
    page.snapshot = {
        ...fixture.snapshot,
        customDecks: [],
    };
    page.decks = [];
    assert.equal(session.HasUnsavedDecks(), true);
    calls.events.length = 0;
    const beforeRename = calls.review;
    assert.equal(await session.RenameProject(fixture.idCases[0].name), true);
    assert.equal(calls.review, beforeRename);
    assert.equal(session.HasUnsavedDecks(), true);
    await session.Save();
    assert.equal(calls.review, JSON.stringify(page.snapshot));
    assert.equal(session.HasUnsavedDecks(), false);
    assert.ok(calls.events.includes('saved'), 'the page repaints after a project save');
});

test('Save deck sees a deck pushed in place into the saved decks array', async () =>
{
    const { session, page } = await openedProject();
    const decks = [];
    page.snapshot = {
        ...fixture.snapshot,
        customDecks: decks,
    };
    page.decks = decks;
    await session.Save();
    assert.equal(session.HasUnsavedDecks(), false);
    decks.push({
        id: 'pushed',
        cardIds: [],
    });
    assert.equal(session.HasUnsavedDecks(), true, 'an in-place push is an unsaved change');
});

test('the default project compares decks with the game file, not a project snapshot', async () =>
{
    let differs = false;
    const { session } = makeSession({ decksDifferFromFile: () => differs });
    await session.Init();
    assert.equal(session.HasUnsavedDecks(), false);
    differs = true;
    assert.equal(session.HasUnsavedDecks(), true);
});

function failingStorage(storage)
{
    const failing = {
        getItem: (key) => storage.getItem(key),
        setItem: (key, value) =>
        {
            const blocked = key === draftKey || failing.blockAll;
            if (blocked && failing.full)
            {
                throw new Error('quota');
            }
            storage.setItem(key, value);
        },
        removeItem: (key) => storage.removeItem(key),
        full: false,
        blockAll: false,
    };
    return failing;
}

test('a Save that cannot write the reload draft marks the handoff, and boot restores the project', async () =>
{
    const first = makeSession();
    await first.session.Init();
    await first.session.CreateProject({ name: 'Marked' });
    const storage = failingStorage(first.storage);
    const { session, page } = makeSession({
        store: first.session.store,
        storage,
    });
    await session.Init();
    storage.setItem(draftKey, 'stale draft');
    storage.full = true;
    page.snapshot = {
        ...fixture.snapshot,
        removedCardIds: ['core.saved'],
    };
    await session.Save();
    assert.equal(first.storage.getItem(draftKey), null, 'the stale draft is dropped');
    assert.equal(first.storage.getItem(markerKeyOf('')), 'marked');
    const draft = await LoadHandoffDraft({
        storage,
        keys: { scope: '' },
        activeId: 'marked',
        readRecord: (id) => session.store.Read(id),
        revision: () => 'rev',
    });
    assert.deepEqual(draft.removedCardIds, ['core.saved']);
    assert.equal(first.storage.getItem(draftKey), null, 'storage is not written: it may be full');
    assert.equal(first.storage.getItem(markerKeyOf('')), 'marked', 'the marker stays until a draft write succeeds');
});

test('when neither the draft nor the marker can be written, boot still restores the project', async () =>
{
    const first = makeSession();
    await first.session.Init();
    await first.session.CreateProject({ name: 'Unmarked' });
    const storage = failingStorage(first.storage);
    const { session, page } = makeSession({
        store: first.session.store,
        storage,
    });
    await session.Init();
    storage.setItem(draftKey, 'stale draft');
    storage.full = true;
    storage.blockAll = true;
    page.snapshot = {
        ...fixture.snapshot,
        removedCardIds: ['core.saved'],
    };
    await session.Save();
    assert.equal(first.storage.getItem(draftKey), null, 'the stale draft is dropped');
    assert.equal(first.storage.getItem(markerKeyOf('')), null, 'no marker could be written');
    const draft = await LoadHandoffDraft({
        storage,
        keys: {
            scope: '',
            draft: draftKey,
        },
        activeId: 'unmarked',
        defaultId: 'default',
        readRecord: (id) => session.store.Read(id),
        revision: () => 'rev',
    });
    assert.deepEqual(draft.removedCardIds, ['core.saved'], 'the saved project is restored');
});

test('the game project with no draft restores nothing from a project record', async () =>
{
    const storage = fakeStorage();
    const draft = await LoadHandoffDraft({
        storage,
        keys: {
            scope: '',
            draft: draftKey,
        },
        activeId: 'default',
        defaultId: 'default',
        readRecord: async () => ({ snapshot: { cards: [] } }),
        revision: () => null,
    });
    assert.equal(draft, null);
});

test('a draft cleared on purpose is not mistaken for a failed handoff', async () =>
{
    const storage = fakeStorage();
    const keys = {
        scope: '',
        draft: draftKey,
    };
    storage.setItem(draftKey, 'old draft');
    ClearDraftAsClean(storage, keys);
    const load = () => LoadHandoffDraft({
        storage,
        keys,
        activeId: 'marked',
        defaultId: 'default',
        readRecord: async () => ({ snapshot: { removedCardIds: ['core.saved'] } }),
        revision: () => null,
    });
    assert.equal(await load(), null, 'a reset to the game stays reset');
    storage.setItem(draftKey, 'newer draft');
    ClearHandoffMarker(storage, '');
    storage.removeItem(draftKey);
    assert.ok(await load(), 'a later lost draft restores the project again');
});

test('a draft write that succeeds after the marker clears it, so a newer draft wins', async () =>
{
    const storage = fakeStorage();
    storage.setItem(markerKeyOf(''), 'marked');
    ClearHandoffMarker(storage, '');
    assert.equal(storage.getItem(markerKeyOf('')), null);
    const draftSource = readFileSync(
        new URL('../tools/score-studio/studio/draft.js', import.meta.url),
        'utf8',
    );
    const clears = draftSource.split('ClearHandoffMarker(localStorage, draftScope)').length - 1;
    assert.equal(clears, 2, 'the draft writer and StoreDraft each clear it');
    assert.match(draftSource, /ClearDraftAsClean\(localStorage/, 'the clean branch marks the clear');
});

test('a marker for another project or no snapshot applies nothing', async () =>
{
    const storage = fakeStorage();
    storage.setItem(markerKeyOf(''), 'marked');
    const load = (activeId, record) => LoadHandoffDraft({
        storage,
        keys: { scope: '' },
        activeId,
        readRecord: async () => record,
        revision: () => null,
    });
    assert.equal(await load('other', { snapshot: {} }), null);
    assert.equal(await load('marked', null), null);
    assert.equal(await load('marked', { snapshot: null }), null);
});

test('a Save that writes the reload draft with autosave on leaves no marker', async () =>
{
    const { session, page, storage } = await openedProject();
    page.snapshot = {
        ...fixture.snapshot,
        removedCardIds: ['core.fresh'],
    };
    await session.Save();
    assert.deepEqual(JSON.parse(storage.getItem(draftKey)).removedCardIds, ['core.fresh']);
    assert.equal(storage.getItem(markerKeyOf('')), null);
});

test('an autosave made while a slow project Save runs stays the draft', async () =>
{
    const { session, page, storage } = await openedProject();
    const realSave = session.store.Save.bind(session.store);
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    session.store.Save = async (record) =>
    {
        await gate;
        return realSave(record);
    };
    page.snapshot = {
        ...fixture.snapshot,
        removedCardIds: ['core.saved'],
    };
    const saving = session.Save();
    await Promise.resolve();
    storage.setItem(draftKey, JSON.stringify({ removedCardIds: ['core.newer'] }));
    release();
    await saving;
    assert.deepEqual(JSON.parse(storage.getItem(draftKey)).removedCardIds, ['core.newer']);
});

test('a Save whose draft and store both fail keeps the older draft and sets no marker', async () =>
{
    const { session, page, storage } = await openedProject();
    storage.setItem(draftKey, JSON.stringify({ removedCardIds: ['core.autosaved'] }));
    const realSetItem = storage.setItem.bind(storage);
    storage.setItem = (key, value) =>
    {
        if (key === draftKey)
        {
            throw new Error('quota');
        }
        realSetItem(key, value);
    };
    session.store.Save = async () =>
    {
        throw new Error('offline');
    };
    page.snapshot = {
        ...fixture.snapshot,
        removedCardIds: ['core.saved'],
    };
    await session.Save().catch(() => null);
    assert.deepEqual(JSON.parse(storage.getItem(draftKey)).removedCardIds, ['core.autosaved']);
    assert.equal(storage.getItem(markerKeyOf('')), null);
});

test('a deck added while a slow Save runs still counts as unsaved', async () =>
{
    const { session, page } = await openedProject();
    const realSave = session.store.Save.bind(session.store);
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    session.store.Save = async (record) =>
    {
        const stored = await realSave(record);
        await gate;
        return stored;
    };
    const decks = [];
    page.decks = decks;
    page.snapshot = {
        ...fixture.snapshot,
        customDecks: decks,
    };
    const saving = session.Save();
    await new Promise((resolve) => setTimeout(resolve, 0));
    decks.push({
        id: 'deck.new',
        cards: [],
    });
    release();
    await saving;
    assert.equal(session.HasUnsavedDecks(), true);
});

function markerKeyOf(scope)
{
    return HandoffMarkerKey(scope);
}

test('a project restored from the handoff that fails to apply opens as recovered', async () =>
{
    const first = makeSession();
    await first.session.Init();
    await first.session.CreateProject({
        name: 'Handed',
        template: 'empty',
    });
    const before = JSON.stringify(await first.session.store.Read('handed'));
    first.storage.removeItem('ashenspire:scoreStudioProjectSwitched:v1');
    const reopened = makeSession({
        store: first.session.store,
        storage: first.storage,
        handoffApplied: () => true,
        draftRestored: () => false,
    });
    const result = await reopened.session.Init();
    assert.equal(result.recoveredFrom, 'handed');
    assert.equal(JSON.stringify(await first.session.store.Read('handed')), before);
});

test(quietSave.forwardTitle, async () =>
{
    const received = [];
    const { session } = makeSession({
        saveGame: async (options) =>
        {
            received.push(options);
            return quietSave.unchangedOutcome;
        },
    });
    await session.Init();
    const quiet = quietSave.quietOptions;
    await session.Save(quiet);
    await session.Save();
    assert.deepEqual(received, [
        quiet,
        {},
    ]);
});
