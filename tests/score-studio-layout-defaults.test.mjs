// The Studio layout defaults: Game rules opens in the Inspector and Solution Explorer starts
// folded on a fresh layout; the document choice and an unfolded explorer bring today's layout back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
