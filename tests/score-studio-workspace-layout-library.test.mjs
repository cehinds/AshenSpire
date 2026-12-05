// The layout manager's model: names, overwrite, rename, copy, delete, reorder, the default
// choice, and the export and import of layout files. Pure; no page.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    BuiltInLayouts,
    DefaultPanels,
    DeleteSavedLayout,
    PresetPanels,
    ResolveWindowLayout,
    SavedLayoutEntry,
    UpsertSavedLayout,
} from '../tools/score-studio/studio/workspace/panels/panelsLayoutsModel.js';
import {
    AddImportedLayouts,
    CopiedLayoutEntry,
    DefaultLayoutOf,
    HasSavedLayout,
    IsDefaultLayout,
    LayoutBundleJson,
    LayoutFileJson,
    LayoutKey,
    LayoutNameProblem,
    MoveSavedLayout,
    ReadLayoutImport,
    RenameSavedLayout,
    UniqueLayoutName,
} from '../tools/score-studio/studio/workspace/panels/panelsLayoutLibrary.js';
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
        throughFile({ $schema: LayoutConfig.schema, name: FIRST, panels: { tree: {} } }),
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
