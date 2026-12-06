// A save the server calls stale rereads the file and merges the user's change, so the next
// save goes through instead of failing until a reload.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MergeMappings } from '../tools/score-studio/studio/workspace/debug/labels/labelParentsMerge.js';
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
        AdoptMapping: (mapping) =>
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
