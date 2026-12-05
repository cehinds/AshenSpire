// The live label registry: change events, deterministic codes, the parent mapping, its
// persistence and undo, and the layer filter. Pure modules only; the browser parts are proved
// in the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
} from 'node:path';
import labelSeed from '../tools/score-studio/studio/workspace/config/labels.json' with { type: 'json' };
import { SaveLabelParents } from '../tools/label-parents-save.mjs';
import rules from '../tools/score-studio/studio/workspace/config/labelRules.json' with { type: 'json' };
import { AliasList } from '../tools/score-studio/studio/workspace/debug/labels/labelAliases.js';
import { AssignCodes } from '../tools/score-studio/studio/workspace/debug/labels/labelCodes.js';
import {
    CreateRegistry,
    RunNow,
} from '../tools/score-studio/studio/workspace/debug/labels/labelRegistry.js';
import { CreateLabelState } from '../tools/score-studio/studio/workspace/debug/labels/labelState.js';
import {
    AncestorNames,
    ChainOf,
    EveryChoice,
    OnlyChoice,
    PathOf,
    ResolveLabels,
    VisibleKeys,
    WouldLoop,
} from '../tools/score-studio/studio/workspace/debug/labels/labelTree.js';

const TOP = null;
const NO_MAPPING = {
    parents: {},
    groups: [],
};

function spec(key, parentKey = TOP, extra = {})
{
    return {
        key,
        name: key.toUpperCase(),
        parentKey,
        ...extra,
    };
}

function memoryStorage(initial = null)
{
    const box = { value: initial };
    return {
        box,
        read: () => box.value,
        write: (data) =>
        {
            box.value = JSON.parse(JSON.stringify(data));
        },
    };
}

function codesOf(nodes)
{
    return Object.fromEntries(AssignCodes(nodes));
}

function manyNodes(count)
{
    return Array.from({ length: count }, (unused, index) => ({
        key: `control/${index}`,
        parentKey: index === 0
            ? TOP
            : 'control/0',
    }));
}

test('registry tells its listeners once per real change', () =>
{
    const registry = CreateRegistry(RunNow);
    const seen = [];
    const stop = registry.OnChange((version) => seen.push(version));
    registry.Register(spec('pane/a'));
    registry.Register(spec('pane/a'));
    registry.Register(spec('pane/a', TOP, { name: 'Renamed' }));
    assert.equal(seen.length, 2);
    assert.equal(registry.Get('pane/a').name, 'Renamed');
    assert.equal(registry.Unregister('pane/a'), true);
    assert.equal(registry.Unregister('pane/a'), false);
    assert.equal(seen.length, 3);
    stop();
    registry.Register(spec('pane/b'));
    assert.equal(seen.length, 3);
});

test('registry sync adds, updates and removes only its own source', () =>
{
    const registry = CreateRegistry(RunNow);
    registry.Register(spec('own/x', TOP, { source: 'manual' }));
    registry.Sync('scan', [spec('a'), spec('b')]);
    registry.Sync('scan', [spec('b'), spec('c')]);
    assert.deepEqual(registry.Records().map((record) => record.key), ['b', 'c', 'own/x']);
});

test('a burst of registry changes is one event after the debounce', async () =>
{
    const registry = CreateRegistry();
    let events = 0;
    registry.OnChange(() =>
    {
        events += 1;
    });
    ['a', 'b', 'c', 'd'].forEach((key) => registry.Register(spec(key)));
    assert.equal(events, 0);
    await new Promise((resolve) => setTimeout(resolve, rules.registry.changeDebounceMs * 3));
    assert.equal(events, 1);
    assert.equal(registry.Records().length, 4);
});

test('the same keys give the same codes whatever order they arrive in', () =>
{
    const nodes = manyNodes(40);
    const shuffled = [...nodes].reverse();
    assert.deepEqual(codesOf(nodes), codesOf(shuffled));
    const codes = Object.values(codesOf(nodes));
    assert.equal(new Set(codes).size, codes.length);
});

test('a child code starts with its parent code', () =>
{
    const codes = codesOf([
        {
            key: 'top',
            parentKey: TOP,
        },
        {
            key: 'top/child',
            parentKey: 'top',
        },
    ]);
    assert.ok(codes['top/child'].startsWith(`${codes.top}${rules.codes.childSeparator}`));
});

test('adding an object does not renumber unrelated ones', () =>
{
    const nodes = manyNodes(60);
    const before = codesOf(nodes);
    const taken = new Set(Object.values(before));
    for (let index = 0; index < 20; index += 1)
    {
        const added = {
            key: `control/added-${index}`,
            parentKey: 'control/0',
        };
        const after = codesOf([...nodes, added]);
        assert.ok(!taken.has(after[added.key]));
        const moved = nodes.filter((node) => after[node.key] !== before[node.key]);
        assert.ok(moved.length <= 1, `added ${added.key} moved ${moved.length}`);
    }
});

test('a mockup alias keeps its code and its children build on it', () =>
{
    const codes = codesOf([
        {
            key: 'region/topbar',
            parentKey: TOP,
            alias: 'A',
        },
        {
            key: 'id/btn-run',
            parentKey: 'region/topbar',
        },
    ]);
    assert.equal(codes['region/topbar'], 'A');
    assert.ok(codes['id/btn-run'].startsWith('A.'));
});

function registered(specs)
{
    const registry = CreateRegistry(RunNow);
    specs.forEach((one) => registry.Register(one));
    return registry.Records();
}

function records()
{
    return registered([
        spec('region/a', TOP, { alias: 'A' }),
        spec('region/b', TOP, { alias: 'B' }),
        spec('id/one', 'region/a'),
        spec('id/two', 'region/a', {
            aliasParent: 'B',
            alias: 'B6',
        }),
    ]);
}

test('the default parent is the registered one, or the alias parent for an alias', () =>
{
    const tree = ResolveLabels(records(), NO_MAPPING);
    assert.equal(tree.byKey.get('id/one').parentKey, 'region/a');
    assert.equal(tree.byKey.get('id/two').parentKey, 'region/b');
    assert.equal(tree.byCode.get('B6').key, 'id/two');
});

test('the mapping overrides the default parent and the code and path follow', () =>
{
    const base = ResolveLabels(records(), NO_MAPPING);
    const moved = ResolveLabels(records(), {
        parents: { 'id/one': 'region/b' },
        groups: [],
    });
    assert.notEqual(base.byKey.get('id/one').code, moved.byKey.get('id/one').code);
    assert.ok(moved.byKey.get('id/one').code.startsWith('B.'));
    assert.equal(moved.byKey.get('id/one').isMoved, true);
    assert.equal(AncestorNames(moved, 'id/one'), 'REGION/B');
    assert.equal(PathOf(moved, 'id/one').startsWith('B REGION/B › B.'), true);
    assert.equal(base.byKey.get('id/two').code, moved.byKey.get('id/two').code);
});

test('an empty mapping value means the top level; an unknown parent is ignored', () =>
{
    const tree = ResolveLabels(records(), {
        parents: {
            'id/one': '',
            'id/two': 'gone',
        },
        groups: [],
    });
    assert.equal(tree.byKey.get('id/one').parentKey, TOP);
    assert.equal(tree.byKey.get('id/two').parentKey, TOP);
});

test('a mapping that would loop is dropped for the labels in the loop', () =>
{
    const tree = ResolveLabels(records(), {
        parents: {
            'region/a': 'id/one',
        },
        groups: [],
    });
    assert.equal(ChainOf(tree, 'id/one').length >= 1, true);
    assert.equal(WouldLoop(tree, 'region/a', 'id/one'), true);
    assert.equal(tree.byKey.get('region/a').parentKey, TOP);
    assert.equal(WouldLoop(tree, 'region/b', 'id/two'), true);
    assert.equal(WouldLoop(tree, 'region/b', 'region/b'), true);
});

test('groups are labels of their own and can hold labels', () =>
{
    const tree = ResolveLabels(records(), {
        parents: { 'id/one': 'group:1' },
        groups: [
            {
                key: 'group:1',
                name: 'Mine',
            },
        ],
    });
    assert.equal(tree.byKey.get('group:1').isGroup, true);
    assert.ok(tree.byKey.get('group:1').code.startsWith(rules.codes.groupPrefix));
    assert.equal(tree.byKey.get('id/one').parentKey, 'group:1');
});

test('the parent mapping and layer choice persist and come back', () =>
{
    const storage = memoryStorage();
    const state = CreateLabelState({
        fileMapping: NO_MAPPING,
        storage,
    });
    const groupKey = state.AddGroup('Review');
    state.SetParent('id/one', groupKey);
    state.SetOne('region/a', false);
    const again = CreateLabelState({
        fileMapping: NO_MAPPING,
        storage,
    });
    assert.deepEqual(again.Mapping(), state.Mapping());
    assert.equal(again.Mapping().parents['id/one'], groupKey);
    assert.equal(again.Choice()['region/a'], false);
});

test('this browser starts from the saved file when it has made no choice', () =>
{
    const state = CreateLabelState({
        fileMapping: {
            parents: { 'id/one': 'region/b' },
            groups: [],
        },
        storage: memoryStorage(),
    });
    assert.equal(state.Mapping().parents['id/one'], 'region/b');
});

test('undo and redo walk the mapping back and forward', () =>
{
    const state = CreateLabelState({
        fileMapping: NO_MAPPING,
        storage: memoryStorage(),
    });
    state.SetParent('id/one', 'region/b');
    state.SetParent('id/one', 'region/a');
    state.Undo();
    assert.equal(state.Mapping().parents['id/one'], 'region/b');
    state.Undo();
    assert.equal(state.CanUndo(), false);
    assert.equal(Object.hasOwn(state.Mapping().parents, 'id/one'), false);
    state.Redo();
    state.Redo();
    assert.equal(state.Mapping().parents['id/one'], 'region/a');
    assert.equal(state.CanRedo(), false);
    state.SetParent('id/one', null);
    assert.equal(Object.hasOwn(state.Mapping().parents, 'id/one'), false);
});

test('removing a group frees what it held', () =>
{
    const state = CreateLabelState({
        fileMapping: NO_MAPPING,
        storage: memoryStorage(),
    });
    const groupKey = state.AddGroup('Temp');
    state.SetParent('id/one', groupKey);
    state.RemoveGroup(groupKey);
    assert.deepEqual(state.Mapping(), NO_MAPPING);
});

test('the layer filter draws only checked layers, and only when everything above is on', () =>
{
    const tree = ResolveLabels(registered([
        ...records(),
        spec('id/hidden', 'region/a', { defaultVisible: false }),
    ]), NO_MAPPING);
    const defaults = VisibleKeys(tree, {});
    assert.equal(defaults.has('id/one'), true);
    assert.equal(defaults.has('id/hidden'), false);
    const offA = VisibleKeys(tree, { 'region/a': false });
    assert.equal(offA.has('id/one'), false);
    assert.equal(offA.has('region/b'), true);
    const hiddenOn = VisibleKeys(tree, {
        'region/a': false,
        'id/hidden': true,
    });
    assert.equal(hiddenOn.has('id/hidden'), false);
    assert.equal(VisibleKeys(tree, EveryChoice(tree, false)).size, 0);
    assert.equal(VisibleKeys(tree, EveryChoice(tree, true)).size, tree.entries.length);
});

test('only this keeps one layer, its parents and its children on', () =>
{
    const tree = ResolveLabels(records(), NO_MAPPING);
    const only = VisibleKeys(tree, OnlyChoice(tree, 'id/one'));
    assert.deepEqual([...only].sort(), ['id/one', 'region/a']);
    const onlyRegion = VisibleKeys(tree, OnlyChoice(tree, 'region/a'));
    assert.deepEqual([...onlyRegion].sort(), ['id/one', 'region/a']);
});

test('every mockup code with a selector is an alias, so old references still resolve', () =>
{
    const seeded = labelSeed.regions
        .flatMap((region) => [region, ...region.parts])
        .filter((entry) => entry.selector)
        .map((entry) => entry.code);
    const aliases = AliasList().map((alias) => alias.code);
    assert.deepEqual(aliases.sort(), seeded.sort());
    assert.equal(new Set(aliases).size, aliases.length);
});

test('an alias keeps its code and sits where the mockup put it', () =>
{
    const tree = ResolveLabels(registered([
        spec('region/properties', TOP, { alias: 'D' }),
        spec('id/card-name', 'region/elsewhere', {
            alias: 'D5',
            aliasParent: 'D',
        }),
        spec('region/elsewhere', TOP),
    ]), NO_MAPPING);
    assert.equal(tree.byCode.get('D5').parentKey, 'region/properties');
    assert.equal(PathOf(tree, 'id/card-name'), 'D REGION/PROPERTIES › D5 ID/CARD-NAME');
});

function saveRoot()
{
    const root = mkdtempSync(join(tmpdir(), 'label-parents-'));
    const file = join(root, rules.storage.parentsFile);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '{"$note":"kept","parents":{},"groups":[]}');
    return {
        root,
        file,
    };
}

test('the server saves the parent mapping into its config file and keeps the note', () =>
{
    const { root, file } = saveRoot();
    try
    {
        const kept = SaveLabelParents(root, {
            parents: {
                'id/b': 'group:1',
                'id/a': '',
            },
            groups: [{
                key: 'group:1',
                name: 'Mine',
            }],
        });
        assert.deepEqual(kept, {
            parents: 2,
            groups: 1,
        });
        const saved = JSON.parse(readFileSync(file, 'utf8'));
        assert.equal(saved.$note, 'kept');
        assert.deepEqual(Object.keys(saved.parents), ['id/a', 'id/b']);
        assert.equal(saved.groups[0].name, 'Mine');
    }
    finally
    {
        rmSync(root, { recursive: true });
    }
});

test('the server refuses a mapping that is not keys and short text', () =>
{
    const { root } = saveRoot();
    try
    {
        assert.throws(() => SaveLabelParents(root, {
            parents: { a: 1 },
            groups: [],
        }));
        assert.throws(() => SaveLabelParents(root, {
            parents: {},
            groups: [{ key: 'g' }],
        }));
        assert.throws(() => SaveLabelParents(root, { groups: [] }));
    }
    finally
    {
        rmSync(root, { recursive: true });
    }
});
