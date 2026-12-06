// A save the server calls stale rereads the file and merges the user's change, so the next
// save goes through instead of failing until a reload.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MergeMappings } from '../tools/score-studio/studio/workspace/debug/labels/labelParentsMerge.js';
import { CreateLabelState } from '../tools/score-studio/studio/workspace/debug/labels/labelState.js';
import { CreateParentsSync } from '../tools/score-studio/studio/workspace/debug/labels/labelParentsSync.js';

const FILE = 'labelParents.json';
const INDENT = 2;
const STALE_MESSAGE = 'changed on disk';

function fileOf(parents, groups = [])
{
    return `${JSON.stringify({
        $note: 'note',
        parents,
        groups,
    }, null, INDENT)}\n`;
}

function setup(initial)
{
    const disk = { text: fileOf(initial) };
    const toasts = [];
    const state = { mapping: null };
    const api = {
        ReadFile: async () => disk.text,
        SaveFile: async (path, text, base) =>
        {
            if (base !== disk.text)
            {
                const error = new Error(STALE_MESSAGE);
                error.stale = true;
                throw error;
            }
            disk.text = text;
        },
    };
    const store = {
        Mapping: () => state.mapping,
        HasKeptMapping: () => false,
        KeptBase: () => null,
        MappingRevision: () => 0,
        AdoptMapping: (mapping) =>
        {
            state.mapping = {
                parents: { ...mapping.parents },
                groups: [...mapping.groups],
            };
        },
        MergeMapping: (mapping) =>
        {
            state.mapping = {
                parents: { ...mapping.parents },
                groups: [...mapping.groups],
            };
        },
        ClearStoredMapping: () => {},
    };
    const sync = CreateParentsSync({
        api,
        store,
        settings: {
            file: FILE,
            indent: INDENT,
        },
        tell: (key) => toasts.push(key),
    });
    return {
        disk,
        toasts,
        state,
        sync,
    };
}

test('merge: this side keeps what it changed, the file keeps the rest', () =>
{
    const base = {
        parents: { a: 'x', b: 'y' },
        groups: [],
    };
    const ours = {
        parents: { a: 'mine', b: 'y' },
        groups: [{ key: 'group:1', name: 'Mine' }],
    };
    const theirs = {
        parents: { a: 'x', b: 'theirs', c: 'new' },
        groups: [{ key: 'group:2', name: 'Theirs' }],
    };
    const merged = MergeMappings(base, ours, theirs);
    assert.deepEqual(merged.parents, { a: 'mine', b: 'theirs', c: 'new' });
    assert.deepEqual(merged.groups.map((group) => group.key).sort(), ['group:1', 'group:2']);
});

test('merge: a parent this side removed stays removed', () =>
{
    const base = {
        parents: { a: 'x' },
        groups: [],
    };
    const merged = MergeMappings(
        base,
        {
            parents: {},
            groups: [],
        },
        base,
    );
    assert.deepEqual(merged.parents, {});
});

test('after a stale error the file is reloaded and the next save succeeds', async () =>
{
    const { disk, toasts, state, sync } = setup({ a: 'x' });
    await sync.Load();
    state.mapping.parents.b = 'mine';
    disk.text = fileOf({
        a: 'x',
        c: 'theirs',
    });
    assert.equal(await sync.Save(), false);
    assert.deepEqual(toasts, ['reloaded']);
    assert.deepEqual(state.mapping.parents, {
        a: 'x',
        b: 'mine',
        c: 'theirs',
    });
    assert.equal(await sync.Save(), true);
    assert.deepEqual(JSON.parse(disk.text).parents, state.mapping.parents);
    assert.deepEqual(toasts, ['reloaded', 'saved']);
});

function memoryStorage()
{
    const box = { value: null };
    return {
        read: () => box.value,
        write: (data) =>
        {
            box.value = JSON.parse(JSON.stringify(data));
        },
    };
}

test('two tabs making a group at once never share a key, and a merge keeps both', () =>
{
    const empty = {
        parents: {},
        groups: [],
    };
    const tabA = CreateLabelState({ fileMapping: empty, storage: memoryStorage() });
    const tabB = CreateLabelState({ fileMapping: empty, storage: memoryStorage() });
    const keyA = tabA.AddGroup('Mine');
    const keyB = tabB.AddGroup('Theirs');
    assert.notEqual(keyA, keyB);
    tabB.SetParent('id/one', keyB);
    const merged = MergeMappings(empty, tabA.Mapping(), tabB.Mapping());
    assert.deepEqual(merged.groups.map((group) => group.name).sort(), ['Mine', 'Theirs']);
    assert.equal(merged.parents['id/one'], keyB);
});

test('older group:N keys stay valid and new keys never repeat them', () =>
{
    const state = CreateLabelState({
        fileMapping: {
            parents: {},
            groups: [{ key: 'group:1', name: 'Old' }],
        },
        storage: memoryStorage(),
    });
    const key = state.AddGroup('New');
    assert.notEqual(key, 'group:1');
    assert.equal(state.Mapping().groups.length, 2);
});

test('a merge followed by a failed save and a reload keeps the change', () =>
{
    const storage = memoryStorage();
    const file = {
        parents: { a: 'x' },
        groups: [],
    };
    const state = CreateLabelState({ fileMapping: file, storage });
    state.SetParent('b', 'mine');
    const now = {
        parents: { a: 'x', c: 'theirs' },
        groups: [],
    };
    state.MergeMapping(MergeMappings(file, state.Mapping(), now), now);
    const reloaded = CreateLabelState({ fileMapping: file, storage });
    assert.deepEqual(reloaded.Mapping().parents, {
        a: 'x',
        b: 'mine',
        c: 'theirs',
    });
});

test('undo after a merge cannot drop the other tab change', () =>
{
    const file = {
        parents: {},
        groups: [],
    };
    const state = CreateLabelState({ fileMapping: file, storage: memoryStorage() });
    state.SetParent('x', 'mine');
    const now = {
        parents: { y: 'theirs' },
        groups: [],
    };
    state.MergeMapping(MergeMappings(file, state.Mapping(), now), now);
    assert.equal(state.CanUndo(), false);
    assert.equal(state.CanRedo(), false);
    state.Undo();
    assert.deepEqual(state.Mapping().parents, {
        x: 'mine',
        y: 'theirs',
    });
});

test('a failed save, then a reload with the server back, keeps the change and saves it', async () =>
{
    const storage = memoryStorage();
    const disk = { text: fileOf({ a: 'x' }) };
    let serverUp = false;
    const api = {
        ReadFile: async () => disk.text,
        SaveFile: async (path, text) =>
        {
            if (!serverUp)
            {
                throw new Error('no server');
            }
            disk.text = text;
        },
    };
    const make = () =>
    {
        const store = CreateLabelState({
            fileMapping: JSON.parse(disk.text),
            storage,
        });
        const sync = CreateParentsSync({
            api,
            store,
            settings: {
                file: FILE,
                indent: INDENT,
            },
            tell: () => {},
        });
        return {
            store,
            sync,
        };
    };
    const first = make();
    await first.sync.Load();
    first.store.SetParent('b', 'mine');
    assert.equal(await first.sync.Save(), false);
    serverUp = true;
    const second = make();
    assert.equal(await second.sync.Load(), true);
    assert.equal(second.store.Mapping().parents.b, 'mine');
    assert.equal(await second.sync.Save(), true);
    assert.deepEqual(JSON.parse(disk.text).parents, {
        a: 'x',
        b: 'mine',
    });
    assert.equal(second.store.HasKeptMapping(), false);
});

function syncFor(api, store)
{
    return CreateParentsSync({
        api,
        store,
        settings: {
            file: FILE,
            indent: INDENT,
        },
        tell: () => {},
    });
}

function serverOf(disk, state)
{
    return {
        ReadFile: async () => disk.text,
        SaveFile: async (path, text) =>
        {
            if (!state.up)
            {
                throw new Error('no server');
            }
            disk.text = text;
        },
    };
}

test('a key added to the file meanwhile survives a reload that merges a kept copy', async () =>
{
    const storage = memoryStorage();
    const disk = { text: fileOf({}) };
    const server = { up: false };
    const api = serverOf(disk, server);
    const first = CreateLabelState({ fileMapping: JSON.parse(disk.text), storage });
    const firstSync = syncFor(api, first);
    await firstSync.Load();
    first.SetParent('X', 'G1');
    assert.equal(await firstSync.Save(), false);
    disk.text = fileOf({ Y: 'G2' });
    server.up = true;
    const second = CreateLabelState({ fileMapping: JSON.parse(disk.text), storage });
    const secondSync = syncFor(api, second);
    assert.equal(await secondSync.Load(), true);
    assert.equal(await secondSync.Save(), true);
    assert.deepEqual(JSON.parse(disk.text).parents, {
        X: 'G1',
        Y: 'G2',
    });
});

test('with no stored base the file-only key is kept and the copy wins where both set it', async () =>
{
    const storage = memoryStorage();
    storage.write({
        mapping: {
            parents: { X: 'mine', Z: 'mine' },
            groups: [],
        },
    });
    const disk = { text: fileOf({ Y: 'G2', Z: 'theirs' }) };
    const api = serverOf(disk, { up: true });
    const store = CreateLabelState({ fileMapping: JSON.parse(disk.text), storage });
    const sync = syncFor(api, store);
    assert.equal(await sync.Load(), true);
    assert.deepEqual(store.Mapping().parents, {
        X: 'mine',
        Y: 'G2',
        Z: 'mine',
    });
});

test('a stale merge records the new file as the base, so a later reload keeps its keys', async () =>
{
    const storage = memoryStorage();
    const disk = { text: fileOf({ a: 'x' }) };
    const server = { up: true };
    const base = serverOf(disk, server);
    const api = {
        ReadFile: base.ReadFile,
        SaveFile: async (path, text, baseText) =>
        {
            if (baseText !== disk.text)
            {
                const error = new Error(STALE_MESSAGE);
                error.stale = true;
                throw error;
            }
            return base.SaveFile(path, text);
        },
    };
    const store = CreateLabelState({ fileMapping: JSON.parse(disk.text), storage });
    const sync = syncFor(api, store);
    await sync.Load();
    store.SetParent('X', 'G1');
    disk.text = fileOf({ a: 'x', Y: 'G2' });
    server.up = false;
    await sync.Save();
    assert.deepEqual(store.KeptBase().parents, { a: 'x', Y: 'G2' });
    assert.equal(store.Mapping().parents.Y, 'G2');
});

test('a key changed only in the file keeps the file value when a kept copy is merged', async () =>
{
    const storage = memoryStorage();
    storage.write({
        mapping: {
            parents: { a: 'old', X: 'mine' },
            groups: [],
        },
        base: {
            parents: { a: 'old' },
            groups: [],
        },
    });
    const disk = { text: fileOf({ a: 'remote' }) };
    const store = CreateLabelState({ fileMapping: JSON.parse(disk.text), storage });
    const sync = syncFor(serverOf(disk, { up: true }), store);
    await sync.Load();
    assert.deepEqual(store.Mapping().parents, {
        a: 'remote',
        X: 'mine',
    });
});

test('an edit made while a save is pending keeps the copy and is saved next', async () =>
{
    const storage = memoryStorage();
    const disk = { text: fileOf({}) };
    const gates = [];
    const api = {
        ReadFile: async () => disk.text,
        SaveFile: (path, text) => new Promise((resolve) =>
        {
            gates.push(() =>
            {
                disk.text = text;
                resolve();
            });
        }),
    };
    const store = CreateLabelState({ fileMapping: JSON.parse(disk.text), storage });
    const sync = syncFor(api, store);
    await sync.Load();
    store.SetParent('a', 'one');
    const first = sync.Save();
    store.SetParent('b', 'two');
    sync.Save();
    gates.shift()();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(store.HasKeptMapping(), true);
    assert.deepEqual(JSON.parse(disk.text).parents, { a: 'one' });
    gates.shift()();
    await first;
    assert.deepEqual(JSON.parse(disk.text).parents, {
        a: 'one',
        b: 'two',
    });
    assert.equal(store.HasKeptMapping(), false);
});
