// The Studio layout defaults: Game rules opens in the Inspector and Solution Explorer starts
// folded on a fresh layout; the document choice and an unfolded explorer bring today's layout back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MemoryStorage } from './helpers/studioStorage.mjs';
import {
    GameRulesInInspector,
    LayoutDefault,
    LayoutDefaultOptions,
    SetLayoutDefault,
    SolutionExplorerCollapsed,
} from '../tools/score-studio/studio/workspace/settings/layoutDefaults.js';
import {
    BuiltInLayouts,
    FreshStart,
} from '../tools/score-studio/studio/workspace/panels/panelsLayoutsModel.js';

const cases = JSON.parse(readFileSync(
    new URL('./fixtures/score-studio-layout-defaults.json', import.meta.url),
    'utf8',
));
const { settings, hostValues } = cases;

function freshStorage()
{
    globalThis.localStorage = MemoryStorage();
    return globalThis.localStorage;
}

function freshAutoHide()
{
    return FreshStart(null, [], null).panels.autoHide;
}

test('a fresh Studio shows Game rules in the Inspector and folds Solution Explorer', () =>
{
    freshStorage();
    assert.equal(LayoutDefault(settings.host), hostValues.inspector);
    assert.equal(GameRulesInInspector(), true);
    assert.equal(SolutionExplorerCollapsed(), true);
    assert.equal(freshAutoHide()[cases.dockSide], true);
});

test('the document choice brings the Game rules tab back', () =>
{
    freshStorage();
    assert.equal(SetLayoutDefault(settings.host, hostValues.document), true);
    assert.equal(GameRulesInInspector(), false);
    assert.deepEqual(LayoutDefaultOptions(settings.host), [
        hostValues.inspector,
        hostValues.document,
    ]);
});

test('an unfolded explorer choice gives a fresh layout the open dock', () =>
{
    freshStorage();
    SetLayoutDefault(settings.explorer, false);
    assert.equal(SolutionExplorerCollapsed(), false);
    assert.equal(freshAutoHide()[cases.dockSide], false);
});

test('only the default built-in layout takes the explorer choice', () =>
{
    freshStorage();
    SetLayoutDefault(settings.explorer, false);
    const unfolded = BuiltInLayouts().map((layout) => layout.autoHide?.[cases.dockSide]);
    SetLayoutDefault(settings.explorer, true);
    const folded = BuiltInLayouts().map((layout) => layout.autoHide?.[cases.dockSide]);
    const changed = BuiltInLayouts().filter((layout, index) => unfolded[index] !== folded[index]);
    assert.deepEqual(
        changed.map((layout) => layout.id),
        [cases.layoutId],
    );
});

test('a value the setting does not allow, or unreadable storage, keeps the default', () =>
{
    const storage = freshStorage();
    assert.equal(SetLayoutDefault(settings.host, hostValues.unknown), false);
    assert.equal(SetLayoutDefault(settings.explorer, cases.wrongTypeExplorer), false);
    storage.setItem(cases.storageKey, cases.unreadableStored);
    assert.equal(LayoutDefault(settings.host), hostValues.inspector);
    assert.equal(SolutionExplorerCollapsed(), true);
});

function sourceFiles(folder)
{
    return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    {
        const path = join(folder, entry.name);
        if (entry.isDirectory())
        {
            return sourceFiles(path);
        }
        return path.endsWith(cases.routing.extension)
            ? [path]
            : [];
    });
}

test('only the Game rules reveal opens the Game rules pane, so every opener follows the setting', () =>
{
    const root = join(process.cwd(), cases.routing.sourceRoot);
    const allowed = cases.routing.allowedFiles.map((file) => join(root, file));
    const offenders = sourceFiles(root)
        .filter((file) => !allowed.includes(file))
        .filter((file) =>
        {
            const text = readFileSync(file, 'utf8');
            return cases.routing.paneKeyPatterns.some((pattern) => text.includes(pattern));
        });
    assert.deepEqual(offenders, []);
});

test('the Game rules Inspector view gives way to a newly selected card', () =>
{
    const inspector = JSON.parse(readFileSync(cases.routing.inspectorConfig, 'utf8'));
    const layout = JSON.parse(readFileSync(cases.routing.layoutConfig, 'utf8'));
    const view = inspector.views.list.find((listed) => listed.id === cases.routing.viewId);
    assert.equal(view.returnsOnSelect, true);
    assert.equal(layout.inspectorView, view.id);
    assert.equal(layout.inspectorPane, inspector.ids.properties);
});
