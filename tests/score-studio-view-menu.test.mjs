// The View menu holds the pane toggles in Visual Studio order; Window keeps window management.
import test from 'node:test';
import assert from 'node:assert/strict';
import menuMap from '../tools/score-studio/studio/workspace/menus/menuMap.json' with { type: 'json' };
import { PaneConfig as panes } from '../tools/score-studio/studio/workspace/panels/panelsShared.js';

const PANE_ACTION = 'pane';
const VIEW_SECTION = 'view';
const LAYOUTS_SECTION = 'layouts';
const TOOL_WINDOWS = ['U', 'P', 'D', 'K', 'N', 'Y', 'L', 'OUT', 'F'];
const OTHER_WINDOWS = ['J', 'X:rules', 'X:effects', 'X:sandbox', 'X:weights', 'X:design'];
const GALLERY_PANES = [
    'gallery',
    'C:loadout',
    'C:deck',
    'C:class',
    'C:card',
    'C:item',
    'C:character',
];
const CARD_SECTIONS = ['E2', 'E3', 'E4', 'E6', 'E5'];
const INSPECTOR_VIEW_PREFIX = 'menu-window-';

function paneIds(menuName)
{
    return menuMap.menus[menuName]
        .filter((entry) => entry.action === PANE_ACTION)
        .map((entry) => entry.arg);
}

test('View lists the tool windows, the gallery panes and the other windows', () =>
{
    const viewPanes = paneIds('View');
    for (const id of [...TOOL_WINDOWS, ...GALLERY_PANES, ...OTHER_WINDOWS])
    {
        assert.ok(viewPanes.includes(id), `${id} is in View`);
    }
});

test('every pane View lists is a pane the workspace knows', () =>
{
    const known = [panes.ids.galleryTab, ...panes.panes.map((pane) => pane.id)];
    for (const id of paneIds('View'))
    {
        assert.ok(known.includes(id), `${id} is in panes.json`);
    }
});

test('View keeps the zoom section and Window no longer toggles the panes in View', () =>
{
    assert.ok(menuMap.menus.View.some((entry) => entry.section === VIEW_SECTION));
    const windowPanes = paneIds('Window');
    const viewPanes = paneIds('View');
    assert.deepEqual(windowPanes.filter((id) => viewPanes.includes(id)), []);
    assert.deepEqual(windowPanes, CARD_SECTIONS);
});

test('Window keeps the Inspector views and the layouts', () =>
{
    const windowMenu = menuMap.menus.Window;
    const inspectorViews = windowMenu.filter(
        (entry) => entry.command?.startsWith(INSPECTOR_VIEW_PREFIX),
    );
    assert.ok(inspectorViews.length > 0);
    assert.ok(windowMenu.some((entry) => entry.section === LAYOUTS_SECTION));
});
