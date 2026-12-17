// The layout manager's model: names, overwrite, rename, copy, delete, reorder, the default
// choice, and the export and import of layout files. Pure; no page.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    BuiltInLayouts,
    DefaultPanels,
    DefaultLayoutOf,
    DeleteSavedLayout,
    LayoutKey,
    PresetLetters,
    PresetPanels,
    ResolveWindowLayout,
    SavedLayoutEntry,
    UpsertSavedLayout,
} from '../tools/score-studio/studio/workspace/panels/panelsLayoutsModel.js';
import {
    AddImportedLayouts,
    CopiedLayoutEntry,
    HasSavedLayout,
    IsDefaultLayout,
    LayoutBundleJson,
    LayoutFileJson,
    IsLayoutSmallEnough,
    LayoutBytes,
    LayoutNameProblem,
    MaxLayoutBytes,
    ExportableLayouts,
    MoveSavedLayout,
    ReadLayoutImport,
    RenameSavedLayout,
    RoomForLayouts,
    UniqueLayoutName,
} from '../tools/score-studio/studio/workspace/panels/panelsLayoutLibrary.js';
import { ConfigureKit } from '../tools/score-studio/studio/workspace/kit/kitHost.js';
import { readFileSync } from 'node:fs';
import { Detach } from '../tools/score-studio/studio/workspace/panels/panelsModel.js';
import {
    HidePane,
    ShowPane,
} from '../tools/score-studio/studio/workspace/panels/panelsModelDocks.js';
import {
    DockBack,
    HomeTarget,
    MoveTo,
} from '../tools/score-studio/studio/workspace/panels/panelsModelMove.js';
import {
    DockPaneCount,
    EdgeTabGroups,
    LeavesOf,
    MembersOf,
    PlacedPanel,
    ZoneEntryTabs,
} from '../tools/score-studio/studio/workspace/panels/panelsQueries.js';
import { ConformPanels } from '../tools/score-studio/studio/workspace/panels/panelsLayoutShape.js';
import { LayoutSurvivesTrial } from '../tools/score-studio/studio/workspace/panels/panelsLayoutTrial.js';
import { IsSafePanels } from '../tools/score-studio/studio/workspace/panels/panelsLayoutCheck.js';
import * as store from '../tools/score-studio/studio/workspace/panels/panelsStore.js';
import {
    AddLayoutsFromFile,
    LibraryHasRoom,
    PanelsReloadSafely,
} from '../tools/score-studio/studio/workspace/menus/layoutLibraryActions.js';
import { NormalizeLayout } from '../tools/score-studio/studio/workspace/panels/panelsNormalize.js';
import { LayoutConfig } from '../tools/score-studio/studio/workspace/panels/panelsShared.js';

const FIRST = 'My edit';
const SECOND = 'Other edit';
const THIRD = 'Third edit';
const ZONE_FIT = { snapPx: 9 };
const NODE_FOLD = 'node:F';
const SECTION_FOLD = 'section:x';
const FILE_INDENT = 2;
const CODING_ID = 'coding';
const FIRST_COPY = `${FIRST} 2`;
const PRESET_LETTER = 'b';

function entry(name, letter = PRESET_LETTER)
{
    return SavedLayoutEntry(
        name,
        NormalizeLayout(PresetPanels(letter)),
        [NODE_FOLD, SECTION_FOLD],
    );
}

function names(layouts)
{
    return layouts.map((layout) => layout.name);
}

function threeLayouts()
{
    return [entry(FIRST), entry(SECOND), entry(THIRD)];
}

function throughFile(json)
{
    return JSON.stringify(json, null, FILE_INDENT);
}

test('saving under an existing name replaces it and keeps its place', () =>
{
    const layouts = threeLayouts();
    assert.equal(HasSavedLayout(layouts, SECOND), true);
    const changed = { ...entry(SECOND, 'c'), folded: [] };
    const result = UpsertSavedLayout(layouts, changed);
    assert.deepEqual(names(result), [FIRST, SECOND, THIRD]);
    assert.deepEqual(result[1].folded, []);
    const added = UpsertSavedLayout(layouts, entry('New'));
    assert.deepEqual(names(added), [FIRST, SECOND, THIRD, 'New']);
});

test('a name must be filled, short enough and free of every layout name', () =>
{
    const layouts = threeLayouts();
    const builtIn = BuiltInLayouts()[1];
    assert.ok(LayoutNameProblem('  ', layouts));
    assert.ok(LayoutNameProblem('x'.repeat(LayoutConfig.library.maxNameLength + 1), layouts));
    assert.ok(LayoutNameProblem(FIRST, layouts));
    assert.ok(LayoutNameProblem(FIRST.toUpperCase(), layouts));
    assert.ok(LayoutNameProblem(builtIn.name, layouts));
    assert.ok(LayoutNameProblem(builtIn.id, layouts));
    assert.equal(LayoutNameProblem('Brand new', layouts), null);
    assert.equal(LayoutNameProblem(FIRST, layouts, FIRST), null);
});

test('a taken name gets the first free copy number', () =>
{
    const layouts = [entry(FIRST), entry(FIRST_COPY)];
    assert.equal(UniqueLayoutName('Free', layouts), 'Free');
    assert.equal(UniqueLayoutName(FIRST, layouts), `${FIRST} 3`);
    const builtInName = BuiltInLayouts()[0].name;
    assert.equal(UniqueLayoutName(builtInName, layouts), `${builtInName} 2`);
});

test('rename changes the name only, keeping the panels and the place in the list', () =>
{
    const layouts = threeLayouts();
    const result = RenameSavedLayout(layouts, SECOND, 'Renamed');
    assert.deepEqual(names(result), [FIRST, 'Renamed', THIRD]);
    assert.deepEqual(result[1].panels, layouts[1].panels);
    assert.deepEqual(names(layouts), [FIRST, SECOND, THIRD]);
});

test('a saved layout copies with its panels and folds', () =>
{
    const source = entry(FIRST);
    const copy = CopiedLayoutEntry(source, FIRST_COPY);
    assert.equal(copy.name, FIRST_COPY);
    assert.deepEqual(copy.panels, source.panels);
    assert.deepEqual(copy.folded, [NODE_FOLD]);
    copy.panels.zones.left.push('Z');
    assert.equal(source.panels.zones.left.includes('Z'), false);
});

test('a built-in layout copies as the panels it makes', () =>
{
    const coding = BuiltInLayouts().find((layout) => layout.id === CODING_ID);
    const copy = CopiedLayoutEntry(coding, 'Coding copy');
    assert.deepEqual(copy.panels, ResolveWindowLayout(coding, []).panels);
    assert.deepEqual(copy.folded, []);
    assert.notDeepEqual(copy.panels, DefaultPanels());
});

test('delete removes one saved layout', () =>
{
    assert.deepEqual(names(DeleteSavedLayout(threeLayouts(), SECOND)), [FIRST, THIRD]);
});

test('move up and down swap places and stop at the ends', () =>
{
    const layouts = threeLayouts();
    assert.deepEqual(names(MoveSavedLayout(layouts, SECOND, -1)), [SECOND, FIRST, THIRD]);
    assert.deepEqual(names(MoveSavedLayout(layouts, SECOND, 1)), [FIRST, THIRD, SECOND]);
    assert.deepEqual(names(MoveSavedLayout(layouts, FIRST, -1)), [FIRST, SECOND, THIRD]);
    assert.deepEqual(names(MoveSavedLayout(layouts, THIRD, 1)), [FIRST, SECOND, THIRD]);
    assert.deepEqual(names(MoveSavedLayout(layouts, 'Missing', 1)), [FIRST, SECOND, THIRD]);
});

test('the default is the chosen layout, else the built-in default', () =>
{
    const layouts = threeLayouts();
    const builtIn = DefaultLayoutOf(layouts, null);
    assert.equal(builtIn.id, LayoutConfig.defaultLayoutId);
    assert.equal(DefaultLayoutOf(layouts, SECOND).name, SECOND);
    assert.equal(DefaultLayoutOf(layouts, CODING_ID).id, CODING_ID);
    assert.equal(IsDefaultLayout(layouts, SECOND, layouts[1]), true);
    assert.equal(IsDefaultLayout(layouts, SECOND, layouts[0]), false);
    assert.equal(IsDefaultLayout(layouts, null, builtIn), true);
    assert.equal(LayoutKey(builtIn), LayoutConfig.defaultLayoutId);
});

test('a deleted default falls back to the built-in default', () =>
{
    const layouts = DeleteSavedLayout(threeLayouts(), SECOND);
    const fallback = DefaultLayoutOf(layouts, SECOND);
    assert.equal(fallback.id, LayoutConfig.defaultLayoutId);
});

test('one layout exports and imports back unchanged, with its name', () =>
{
    const original = entry(FIRST);
    const file = LayoutFileJson(original, ZONE_FIT);
    assert.equal(file.$schema, LayoutConfig.schema);
    assert.equal(file.name, FIRST);
    const result = ReadLayoutImport(throughFile(file));
    assert.equal(result.problem, null);
    assert.deepEqual(result.entries, [original]);
});

test('every saved layout exports to one file and imports back in order', () =>
{
    const layouts = threeLayouts();
    const bundle = LayoutBundleJson(layouts, ZONE_FIT);
    assert.equal(bundle.$schema, LayoutConfig.library.bundleSchema);
    const result = ReadLayoutImport(throughFile(bundle));
    assert.equal(result.problem, null);
    assert.deepEqual(result.entries, layouts);
});

test('an import is added last and renamed when its name is taken', () =>
{
    const layouts = [entry(FIRST)];
    const result = AddImportedLayouts(layouts, [entry(FIRST), entry(FIRST)]);
    assert.deepEqual(names(result), [FIRST, FIRST_COPY, `${FIRST} 3`]);
    assert.deepEqual(names(layouts), [FIRST]);
});

test('a layout file with no name imports under the imported name', () =>
{
    const file = LayoutFileJson(entry(FIRST), ZONE_FIT);
    delete file.name;
    const result = ReadLayoutImport(throughFile(file));
    assert.equal(result.problem, null);
    assert.ok(result.entries[0].name);
});

test('a bad file is rejected with a message and adds nothing', () =>
{
    const good = LayoutFileJson(entry(FIRST), ZONE_FIT);
    const badFiles = [
        '{not json',
        throughFile({ ...good, $schema: 'something.else' }),
        throughFile({ $schema: LayoutConfig.schema, name: FIRST }),
        throughFile({ $schema: LayoutConfig.schema, name: FIRST, panels: 'abc' }),
        throughFile({ $schema: LayoutConfig.library.bundleSchema, layouts: [] }),
        throughFile({ $schema: LayoutConfig.library.bundleSchema, layouts: [good, {}] }),
        throughFile(null),
    ];
    badFiles.forEach((text) =>
    {
        const result = ReadLayoutImport(text);
        assert.deepEqual(result.entries, []);
        assert.ok(result.problem, text);
    });
});

const EMPTY_PANELS = { tree: {}, zones: {} };
const ONE_LAYOUT_NAME = 'n';
const OVER_LIMIT = 2;
const ONE_LAYOUT = 1;
const NOT_A_ZONE_MAP = 5;

ConfigureKit({ toastsEnabled: false });

function fileWith(changes)
{
    return throughFile({
        $schema: LayoutConfig.schema,
        name: ONE_LAYOUT_NAME,
        panels: EMPTY_PANELS,
        ...changes,
    });
}

test('a file with the wrong shape inside is refused with a message, never a throw', () =>
{
    const protoTree = '{"$schema":"' + LayoutConfig.schema
        + '","panels":{"tree":{"__proto__":{"x":1}},"zones":{}}}';
    const badFiles = [
        fileWith({ foldedSections: [1] }),
        fileWith({ panels: { tree: 'abc', zones: {} } }),
        fileWith({ panels: { tree: {}, zones: { center: 'abc' } } }),
        fileWith({ panels: { tree: { a: null }, zones: {} } }),
        fileWith({ panels: { tree: { a: [1] }, zones: {} } }),
        fileWith({ name: {} }),
        fileWith({ name: '   ' }),
        fileWith({ name: 'x'.repeat(LayoutConfig.library.maxNameLength + 1) }),
        protoTree,
    ];
    badFiles.forEach((text) =>
    {
        const result = ReadLayoutImport(text);
        assert.deepEqual(result.entries, [], text);
        assert.ok(result.problem, text);
    });
});

const LOOPING_TREES = {
    selfCycle: { P: ['P'] },
    indirectCycle: { A: ['B'], B: ['A'] },
    longCycle: { A: ['B'], B: ['C'], C: ['A'] },
    sharedChild: { A: ['X'], B: ['X'] },
};

test('a tree with a cycle or a shared child is refused on import', () =>
{
    Object.entries(LOOPING_TREES).forEach(([label, tree]) =>
    {
        const result = ReadLayoutImport(fileWith({
            panels: { tree, zones: { right: Object.keys(tree) } },
        }));
        assert.deepEqual(result.entries, [], label);
        assert.ok(result.problem, label);
    });
});

function straightTree(length)
{
    return Object.fromEntries(
        Array.from({ length }, (_, index) => [`N${index}`, [`N${index + 1}`]]),
    );
}

function deepWell(depth)
{
    let node = { type: 'group', id: 'g1', tabs: ['gallery'], active: 'gallery' };
    for (let level = 0; level < depth; level += 1)
    {
        node = { type: 'split', dir: 'row', sizes: [1], children: [node] };
    }
    return { root: node };
}

// Built as text, since JSON.stringify itself overflows on a well this deep.
function deepWellFileText(depth)
{
    const open = '{"type":"split","dir":"row","sizes":[1],"children":[';
    const leaf = '{"type":"group","id":"g1","tabs":["gallery"],"active":"gallery"}';
    const well = open.repeat(depth) + leaf + ']}'.repeat(depth);
    const rest = JSON.stringify({ ...DefaultPanels(), well: undefined });
    const panels = rest.slice(0, -1) + ',"well":{"root":' + well + '}}';
    return '{"$schema":"' + LayoutConfig.schema + '","name":"n","panels":' + panels + '}';
}

const MAX_DEPTH = LayoutConfig.library.panelsShape.maxDepth;

test('a straight tree is accepted to the depth limit and refused beyond it, without a throw', () =>
{
    const within = { ...DefaultPanels(), tree: straightTree(MAX_DEPTH.tree - 1) };
    assert.equal(IsSafePanels(within), true);
    const beyond = { ...DefaultPanels(), tree: straightTree(MAX_DEPTH.tree + 1) };
    assert.equal(IsSafePanels(beyond), false);
    assert.equal(IsSafePanels({ ...DefaultPanels(), tree: straightTree(5000) }), false);
});

test('a well nested past the depth limit is refused, even 3000 deep, on import', () =>
{
    assert.equal(IsSafePanels({ ...DefaultPanels(), well: deepWell(MAX_DEPTH.well - 2) }), true);
    [MAX_DEPTH.well + 1, 3000].forEach((depth) =>
    {
        const panels = { ...DefaultPanels(), well: deepWell(depth) };
        assert.doesNotThrow(() => IsSafePanels(panels));
        assert.equal(IsSafePanels(panels), false);
        const text = deepWellFileText(depth);
        assert.doesNotThrow(() => ReadLayoutImport(text));
        assert.equal(ReadLayoutImport(text).entries.length, 0);
    });
});

test('a well split needs at least one child and one size per child', () =>
{
    const group = { type: 'group', id: 'g1', tabs: ['gallery'], active: 'gallery' };
    const bad = [
        { type: 'split', dir: 'row', sizes: [], children: [] },
        { type: 'split', dir: 'row', sizes: [1, 1], children: [group] },
        { type: 'split', dir: 'row', sizes: [], children: [group] },
    ];
    bad.forEach((root) =>
    {
        assert.equal(IsSafePanels({ ...DefaultPanels(), well: { root } }), false);
    });
    const good = { type: 'split', dir: 'row', sizes: [1], children: [group] };
    assert.equal(IsSafePanels({ ...DefaultPanels(), well: { root: good } }), true);
});

test('the trial run passes every real layout and refuses panels that throw in the dock', () =>
{
    const real = [
        DefaultPanels(),
        ...PresetLetters().map((letter) => PresetPanels(letter)),
        ...BuiltInLayouts().map((layout) => ResolveWindowLayout(layout, []).panels),
    ];
    real.forEach((panels) => assert.equal(LayoutSurvivesTrial(panels), true));
    assert.equal(LayoutSurvivesTrial({ ...DefaultPanels(), zones: 5 }), false);
    assert.equal(LayoutSurvivesTrial({ ...DefaultPanels(), paneHidden: { right: 7 } }), false);
});

const MISSING_CONTAINERS = {
    split: { tree: {}, zones: { right: ['SPLIT1'] } },
    dockStack: { tree: {}, zones: { right: ['DOCK1'] } },
    splitUnderParent: { tree: { P: ['SPLIT9'] }, zones: { right: ['P'] } },
};

test('a split or dock stack with no tree entry is refused on import', () =>
{
    Object.entries(MISSING_CONTAINERS).forEach(([label, panels]) =>
    {
        const result = ReadLayoutImport(fileWith({ panels }));
        assert.deepEqual(result.entries, [], label);
        assert.ok(result.problem, label);
        assert.equal(IsSafePanels(panels), false, label);
    });
});

test('a tab group with no tree entry is refused or repaired away, never drawn', () =>
{
    const panels = { tree: {}, zones: { right: ['T1'] }, tabs: { T1: 'E2' } };
    if (IsSafePanels(panels))
    {
        const normalised = NormalizeLayout(structuredClone(panels));
        assert.equal(JSON.stringify(normalised.zones).includes('T1'), false);
    }
    const asTree = { tree: { T1: ['E2'] }, zones: { right: ['T1'] }, tabs: { T1: 'E2' } };
    assert.equal(IsSafePanels(asTree), true);
});

function paddedEntry(name, size)
{
    const panels = NormalizeLayout(PresetPanels(PRESET_LETTER));
    panels.dockTitles = { left: '' };
    const bare = SavedLayoutEntry(name, NormalizeLayout(structuredClone(panels)), []);
    panels.dockTitles.left = 'y'.repeat(Math.max(0, size - LayoutBytes(bare)));
    return SavedLayoutEntry(name, NormalizeLayout(panels), []);
}

test('a layout over the per-layout size is refused on import and dropped from storage', () =>
{
    const big = paddedEntry('Big', MaxLayoutBytes() + OVER_LIMIT);
    assert.equal(IsLayoutSmallEnough(big), false);
    const result = ReadLayoutImport(throughFile(LayoutFileJson(big, ZONE_FIT)));
    assert.deepEqual(result.entries, []);
    assert.ok(result.problem.includes(String(MaxLayoutBytes())));
    assert.equal(IsLayoutSmallEnough(paddedEntry('Fits', MaxLayoutBytes())), true);
});

test('a full library of layouts at the largest size exports as one file that imports back', () =>
{
    const cap = LayoutConfig.library.maxSavedLayouts;
    const full = Array.from({ length: cap }, (_, index) => (
        paddedEntry(`Layout ${index}`, MaxLayoutBytes())
    ));
    const text = throughFile(LayoutBundleJson(ExportableLayouts(full), ZONE_FIT));
    assert.ok(text.length <= LayoutConfig.library.maxImportBytes);
    const result = ReadLayoutImport(text);
    assert.equal(result.problem, null);
    assert.equal(result.entries.length, cap);
});

const WRONG_KINDS = [7, 'abc', [1], null, true, { a: 1 }];

function kindOf(value)
{
    if (Array.isArray(value))
    {
        return 'array';
    }
    return value === null
        ? 'null'
        : typeof value;
}

test('every top-level panels field must be the default kind, and a missing one is filled', () =>
{
    const defaults = DefaultPanels();
    Object.entries(defaults).forEach(([name, template]) =>
    {
        const wrong = WRONG_KINDS.filter((candidate) => kindOf(candidate) !== kindOf(template));
        wrong.forEach((candidate) =>
        {
            const panels = { ...defaults, [name]: candidate };
            assert.equal(ConformPanels(panels), null, name + JSON.stringify(candidate));
        });
        const missing = { ...defaults };
        delete missing[name];
        assert.deepEqual(ConformPanels(missing)[name], template, name);
    });
});

test('values inside a field must match the default value kind too', () =>
{
    const defaults = DefaultPanels();
    const inner = [
        { ...defaults, zones: { ...defaults.zones, right: 7 } },
        { ...defaults, paneHidden: { ...defaults.paneHidden, right: 7 } },
        { ...defaults, autoHide: { ...defaults.autoHide, left: 'yes' } },
        { ...defaults, sizes: { ...defaults.sizes, left: 'wide' } },
        { ...defaults, floats: { F: { x: 1 } } },
        { ...defaults, flex: { P: 'big' } },
        { ...defaults, splitDir: { SPLIT1: 3 } },
        { ...defaults, paneHome: { F: { key: 'P' } } },
        { ...defaults, sectionPanes: { S: { host: 'C', name: 4, view: {} } } },
        { ...defaults, well: { root: { type: 'group', id: 'g1', tabs: 'gallery', active: 'a' } } },
        { ...defaults, well: { root: { type: 'split', dir: 'row', children: [1], sizes: [] } } },
    ];
    inner.forEach((panels) =>
    {
        assert.equal(ConformPanels(panels), null, JSON.stringify(panels).slice(0, 120));
        assert.equal(IsSafePanels(panels), false);
    });
});

const BAD_HOMES = [
    { key: 'P', index: 0, partner: null, kind: 'zone', axis: 'row' },
    { key: 'P', index: 0, partner: null, kind: 'zone', axis: null },
    { key: 'P', index: 0, partner: null, kind: 'nowhere', axis: 'y' },
    { key: 'P', index: 0, partner: null, kind: 'zone', axis: 'y', zone: 'middle' },
    { key: 'P', index: 'first', partner: null, kind: 'zone', axis: 'y' },
];

test('a paneHome record with an axis, kind or zone the model never writes is refused', () =>
{
    const good = { key: 'P', index: 0, partner: null, kind: 'zone', axis: 'y', zone: 'right' };
    const base = DefaultPanels();
    assert.notEqual(ConformPanels({ ...base, paneHome: { F: good } }), null);
    BAD_HOMES.forEach((home) =>
    {
        assert.equal(ConformPanels({ ...base, paneHome: { F: home } }), null, JSON.stringify(home));
    });
});

test('a tree with no stack D still docks a pane home without a crash', () =>
{
    const panels = ConformPanels({ ...DefaultPanels(), tree: {} });
    assert.notEqual(panels, null);
    assert.doesNotThrow(() => MoveTo(panels, 'E3', HomeTarget(panels, 'E3')));
    assert.ok(PlacedPanel(panels, 'E3'));
    const again = ConformPanels({ ...DefaultPanels(), tree: {} });
    assert.doesNotThrow(() => MoveTo(again, 'E3', { type: 'stack', stack: 'D', slot: 0 }));
    assert.ok(PlacedPanel(again, 'E3'));
});

const HIDDEN_SPLIT = { ...DefaultPanels(), paneHidden: { left: [], right: ['SPLIT9'], bottom: [] } };
const FLOATING_SPLIT = { ...DefaultPanels(), floats: { SPLIT9: { x: 1, y: 2, w: 3, h: 4 } } };

test('a hidden or floating split with no tree entry is refused on import', () =>
{
    [HIDDEN_SPLIT, FLOATING_SPLIT].forEach((panels) =>
    {
        assert.equal(IsSafePanels(panels), false);
        const result = ReadLayoutImport(fileWith({ panels }));
        assert.deepEqual(result.entries, []);
        assert.ok(result.problem);
    });
});

test('the read paths treat a missing tree entry as empty and do not throw', () =>
{
    const panels = structuredClone(HIDDEN_SPLIT);
    panels.floats.SPLIT9 = { x: 1, y: 2, w: 3, h: 4 };
    assert.doesNotThrow(() =>
    {
        ZoneEntryTabs(panels, 'SPLIT9');
        EdgeTabGroups(panels, 'right');
        LeavesOf(panels, 'SPLIT9');
        DockPaneCount(panels, 'right');
        MembersOf(panels, 'SPLIT9');
    });
    assert.deepEqual(MembersOf(panels, 'SPLIT9'), []);
});

const FLOAT_RECT = { x: 10, y: 20, w: 300, h: 200 };

function floatedFromLeftDock()
{
    const panels = NormalizeLayout(DefaultPanels());
    MoveTo(panels, 'P', { type: 'zone', zone: 'left' });
    MoveTo(panels, 'F', { type: 'float', rect: { ...FLOAT_RECT } });
    Detach(panels, 'P');
    return NormalizeLayout(panels);
}

test('a floating pane still docks back to its side after an export and import', () =>
{
    const panels = floatedFromLeftDock();
    assert.equal(panels.paneHome.F.zone, 'left');
    const entry = SavedLayoutEntry('Floaty', panels, []);
    const result = ReadLayoutImport(throughFile(LayoutFileJson(entry, ZONE_FIT)));
    assert.equal(result.problem, null);
    const back = result.entries[0].panels;
    assert.equal(back.paneHome.F.zone, 'left');
    DockBack(back, 'F');
    assert.ok(back.zones.left.includes('F'));
    assert.equal(back.zones.right.includes('F'), false);
});

const WELL_ROOT_SHAPES = {
    groupTypedSplit: { type: 'split', id: 'g1', tabs: ['gallery'], active: 'gallery' },
    splitTypedGroup: { type: 'group', dir: 'row', children: [], sizes: [] },
    splitWithoutChildren: { type: 'split', dir: 'row', sizes: [] },
    nestedBad: {
        type: 'split',
        dir: 'row',
        sizes: [1],
        children: [{ type: 'split', id: 'g2', tabs: [], active: 'x' }],
    },
};

test('a well node must match its own type: group fields for a group, children for a split', () =>
{
    Object.entries(WELL_ROOT_SHAPES).forEach(([label, root]) =>
    {
        const panels = { ...DefaultPanels(), well: { root } };
        assert.equal(ConformPanels(panels), null, label);
        assert.equal(ReadLayoutImport(fileWith({ panels })).entries.length, 0, label);
    });
    const group = { type: 'group', id: 'g1', tabs: ['gallery'], active: 'gallery' };
    const split = { type: 'split', dir: 'row', sizes: [1], children: [group] };
    assert.notEqual(ConformPanels({ ...DefaultPanels(), well: { root: split } }), null);
});

test('the well renderer reads a node with no children or sizes as empty', () =>
{
    const source = readFileSync(new URL(
        '../tools/score-studio/studio/workspace/panels/panelsWell.js',
        import.meta.url,
    ), 'utf8');
    assert.ok(source.includes('(node.children ?? [])'));
    assert.ok(source.includes('node.sizes ?? []'));
});

test('hiding and showing a pane with no remembered home or flex does not crash', () =>
{
    const bare = { ...DefaultPanels(), paneHome: {}, flex: {}, tabs: {} };
    assert.doesNotThrow(() =>
    {
        HidePane(bare, 'E3');
        ShowPane(bare, 'E3');
    });
    assert.ok(PlacedPanel(bare, 'E3'));
});

test('unknown panels fields are dropped and the real layouts all conform unchanged', () =>
{
    const extra = { ...DefaultPanels(), notAField: 1 };
    assert.equal(Object.hasOwn(ConformPanels(extra), 'notAField'), false);
    const real = [
        DefaultPanels(),
        ...PresetLetters().map((letter) => PresetPanels(letter)),
        ...BuiltInLayouts().map((layout) => ResolveWindowLayout(layout, []).panels),
    ];
    real.forEach((panels) =>
    {
        const normalised = NormalizeLayout(structuredClone(panels));
        assert.equal(IsSafePanels(normalised), true);
        assert.deepEqual(ConformPanels(normalised), normalised);
    });
});

test('a file over the size or layout count is refused and says why', () =>
{
    const one = JSON.parse(fileWith({}));
    const many = Array(LayoutConfig.library.maxSavedLayouts + 1).fill(one);
    const bundle = { $schema: LayoutConfig.library.bundleSchema, layouts: many };
    const tooMany = ReadLayoutImport(throughFile(bundle));
    assert.deepEqual(tooMany.entries, []);
    assert.ok(tooMany.problem.includes(String(LayoutConfig.library.maxSavedLayouts)));
    const huge = fileWith({ name: 'x'.repeat(LayoutConfig.library.maxImportBytes * OVER_LIMIT) });
    const tooBig = ReadLayoutImport(huge);
    assert.deepEqual(tooBig.entries, []);
    assert.ok(tooBig.problem.includes(String(LayoutConfig.library.maxImportBytes)));
});

test('a taken name at the limit gets a copy suffix that still fits, and survives a round trip', () =>
{
    const longName = 'x'.repeat(LayoutConfig.library.maxNameLength);
    const file = fileWith({ name: longName });
    const first = ReadLayoutImport(file);
    const second = ReadLayoutImport(file);
    const added = AddImportedLayouts([], [...first.entries, ...second.entries]);
    assert.equal(added.length, OVER_LIMIT);
    added.forEach((layout) => assert.ok(layout.name.length <= LayoutConfig.library.maxNameLength));
    assert.notEqual(added[0].name, added[1].name);
    const bundle = ReadLayoutImport(throughFile(LayoutBundleJson(added, ZONE_FIT)));
    assert.equal(bundle.problem, null);
    assert.deepEqual(names(bundle.entries), names(added));
    const copy = UniqueLayoutName(longName, added);
    assert.ok(copy.length <= LayoutConfig.library.maxNameLength);
    assert.equal(LayoutNameProblem(copy, added), null);
});

function fullLibrary(count)
{
    return Array.from({ length: count }, (_, index) => entry(`Layout ${index}`));
}

test('a library at the cap has no room, and a 51st save, copy or import is refused', () =>
{
    const cap = LayoutConfig.library.maxSavedLayouts;
    store.SetSavedLayouts(fullLibrary(cap - ONE_LAYOUT));
    assert.equal(RoomForLayouts(store.GetSavedLayouts()), ONE_LAYOUT);
    assert.equal(LibraryHasRoom(), true);
    const added = AddLayoutsFromFile([entry('Last'), entry('Spare')]);
    assert.deepEqual(added, ['Last']);
    assert.equal(store.GetSavedLayouts().length, cap);
    assert.equal(RoomForLayouts(store.GetSavedLayouts()), 0);
    assert.equal(LibraryHasRoom(), false);
    assert.deepEqual(AddLayoutsFromFile([entry('More')]), []);
    assert.equal(store.GetSavedLayouts().length, cap);
    store.ResetPanelsStore();
});

test('Export all of a full or over-full library writes a bundle that imports back', () =>
{
    const cap = LayoutConfig.library.maxSavedLayouts;
    [cap, cap + OVER_LIMIT].forEach((count) =>
    {
        const exported = ExportableLayouts(fullLibrary(count));
        assert.equal(exported.length, cap);
        const result = ReadLayoutImport(throughFile(LayoutBundleJson(exported, ZONE_FIT)));
        assert.equal(result.problem, null);
        assert.deepEqual(names(result.entries), names(exported));
    });
});

test('a bundle at the layout cap imports in good time', () =>
{
    const one = JSON.parse(fileWith({}));
    const many = Array(LayoutConfig.library.maxSavedLayouts).fill(one);
    const bundle = { $schema: LayoutConfig.library.bundleSchema, layouts: many };
    const result = ReadLayoutImport(throughFile(bundle));
    assert.equal(result.problem, null);
    assert.equal(AddImportedLayouts([], result.entries).length, many.length);
});

test('Save As refuses live panels that a reload would skip, and keeps sound ones', () =>
{
    const sound = NormalizeLayout(PresetPanels(PRESET_LETTER));
    const broken = { ...DefaultPanels(), zones: NOT_A_ZONE_MAP };
    assert.equal(PanelsReloadSafely(sound), true);
    assert.equal(PanelsReloadSafely(broken), false);
});
