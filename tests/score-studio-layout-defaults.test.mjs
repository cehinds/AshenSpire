// The Studio layout defaults: Game rules opens in the Inspector and Solution Explorer starts
// folded on a fresh layout; the document choice and an unfolded explorer bring today's layout back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import cases from './fixtures/score-studio-layout-defaults.json' with { type: 'json' };
import defaultFile from '../games/ashenspire/studio/defaultLayout.json'
    with { type: 'json' };
import {
    DefaultLayoutDocument,
    DocumentWithSetting,
    GameRulesInInspector,
    LayoutDefault,
    LayoutDefaultOptions,
    SetDefaultLayoutDocument,
    SolutionExplorerCollapsed,
} from '../tools/score-studio/studio/workspace/settings/layoutDefaults.js';
import {
    BuiltInLayouts,
    FreshStart,
    PresetPanels,
    SavedLayoutEntry,
} from '../tools/score-studio/studio/workspace/panels/panelsLayoutsModel.js';
import { NormalizeLayout } from '../tools/score-studio/studio/workspace/panels/panelsNormalize.js';

const { settings, hostValues, titles, routing } = cases;

function freshDefault()
{
    SetDefaultLayoutDocument(defaultFile);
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
    freshDefault();
    assert.equal(LayoutDefault(settings.host), hostValues.inspector);
    assert.equal(GameRulesInInspector(), true);
    assert.equal(SolutionExplorerCollapsed(), true);
    assert.equal(freshAutoHide()[cases.dockSide], true);
});

test(titles.document, () =>
{
    freshDefault();
    SetDefaultLayoutDocument(DocumentWithSetting(settings.host, hostValues.document));
    assert.equal(GameRulesInInspector(), false);
    assert.deepEqual(LayoutDefaultOptions(settings.host), [
        hostValues.inspector,
        hostValues.document,
    ]);
    freshDefault();
});

test(titles.unfolded, () =>
{
    freshDefault();
    SetDefaultLayoutDocument(DocumentWithSetting(settings.explorer, false));
    assert.equal(SolutionExplorerCollapsed(), false);
    assert.equal(freshAutoHide()[cases.dockSide], false);
    freshDefault();
});

test(titles.invalid, () =>
{
    freshDefault();
    assert.equal(DocumentWithSetting(settings.host, hostValues.unknown), null);
    assert.equal(DocumentWithSetting(settings.explorer, cases.wrongTypeExplorer), null);
    assert.deepEqual(DefaultLayoutDocument(), defaultFile);
});

test(titles.fileToLayout, () =>
{
    freshDefault();
    const fresh = FreshStart(null, [], null);
    assert.deepEqual(fresh.panels, NormalizeLayout(structuredClone(defaultFile.panels)));
    assert.deepEqual(fresh.foldedKeys, defaultFile.folded);
});

test(titles.roundTrip, () =>
{
    freshDefault();
    const arranged = PresetPanels(cases.presetLetter);
    const { panels, folded } = SavedLayoutEntry('', arranged, []);
    SetDefaultLayoutDocument({
        ...DefaultLayoutDocument(),
        panels,
        folded,
    });
    const written = JSON.parse(JSON.stringify(DefaultLayoutDocument()));
    SetDefaultLayoutDocument(written);
    assert.deepEqual(
        FreshStart(null, [], null).panels,
        NormalizeLayout(structuredClone(arranged)),
    );
    freshDefault();
});

test(titles.userWins, () =>
{
    freshDefault();
    const own = SavedLayoutEntry(
        cases.userLayoutName,
        PresetPanels(cases.presetLetter),
        [],
    );
    const fresh = FreshStart(null, [own], own.name);
    assert.deepEqual(fresh.panels, NormalizeLayout(structuredClone(own.panels)));
    assert.notDeepEqual(fresh.panels, FreshStart(null, [], null).panels);
});

test(titles.oneSource, () =>
{
    const layouts = readJson(routing.layoutsConfig);
    const listed = layouts.layouts.list.map((layout) => layout.id);
    assert.equal(listed.includes(cases.layoutId), false);
    assert.equal(BuiltInLayouts().filter((layout) => layout.id === cases.layoutId).length, 1);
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

test(titles.headerDesign, () =>
{
    const inspector = readJson(routing.inspectorConfig);
    assert.equal(inspector.header.showDesignButton, false);
    const viewIds = inspector.views.list.map((view) => view.id);
    assert.ok(viewIds.includes(cases.designView));
});
