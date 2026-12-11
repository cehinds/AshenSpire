// The Studio layout defaults: Game rules opens in the Inspector and Solution Explorer starts
// folded on a fresh layout; the document choice and an unfolded explorer bring today's layout back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import cases from './fixtures/score-studio-layout-defaults.json' with { type: 'json' };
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

const { settings, hostValues, titles, routing } = cases;

function freshStorage()
{
    globalThis.localStorage = MemoryStorage();
    return globalThis.localStorage;
}

function freshAutoHide()
{
    return FreshStart(null, [], null).panels.autoHide;
}

function readJson(path)
{
    return JSON.parse(readFileSync(path, cases.encoding));
}

function sourceFiles(folder)
{
    return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    {
        const path = join(folder, entry.name);
        if (entry.isDirectory())
        {
            return sourceFiles(path);
        }
        return path.endsWith(routing.extension)
            ? [path]
            : [];
    });
}

test(titles.fresh, () =>
{
    freshStorage();
    assert.equal(LayoutDefault(settings.host), hostValues.inspector);
    assert.equal(GameRulesInInspector(), true);
    assert.equal(SolutionExplorerCollapsed(), true);
    assert.equal(freshAutoHide()[cases.dockSide], true);
});

test(titles.document, () =>
{
    freshStorage();
    assert.equal(SetLayoutDefault(settings.host, hostValues.document), true);
    assert.equal(GameRulesInInspector(), false);
    assert.deepEqual(LayoutDefaultOptions(settings.host), [
        hostValues.inspector,
        hostValues.document,
    ]);
});

test(titles.unfolded, () =>
{
    freshStorage();
    SetLayoutDefault(settings.explorer, false);
    assert.equal(SolutionExplorerCollapsed(), false);
    assert.equal(freshAutoHide()[cases.dockSide], false);
});

test(titles.onlyDefault, () =>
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

test(titles.invalid, () =>
{
    const storage = freshStorage();
    assert.equal(SetLayoutDefault(settings.host, hostValues.unknown), false);
    assert.equal(SetLayoutDefault(settings.explorer, cases.wrongTypeExplorer), false);
    storage.setItem(cases.storageKey, cases.unreadableStored);
    assert.equal(LayoutDefault(settings.host), hostValues.inspector);
    assert.equal(SolutionExplorerCollapsed(), true);
});

test(titles.routing, () =>
{
    const root = join(process.cwd(), routing.sourceRoot);
    const allowed = routing.allowedFiles.map((file) => join(root, file));
    const offenders = sourceFiles(root)
        .filter((file) => !allowed.includes(file))
        .filter((file) =>
        {
            const text = readFileSync(file, cases.encoding);
            return routing.paneKeyPatterns.some((pattern) => text.includes(pattern));
        });
    assert.deepEqual(offenders, []);
});

test(titles.returns, () =>
{
    const inspector = readJson(routing.inspectorConfig);
    const layout = readJson(routing.layoutConfig);
    const view = inspector.views.list.find((listed) => listed.id === routing.viewId);
    assert.equal(view.returnsOnSelect, true);
    assert.equal(layout.inspectorView, view.id);
    assert.equal(layout.inspectorPane, inspector.ids.properties);
});
