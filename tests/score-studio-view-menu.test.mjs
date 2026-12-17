// The View menu holds the pane toggles in Visual Studio order; Window keeps window management.
import test from 'node:test';
import assert from 'node:assert/strict';
import menuMap from '../tools/score-studio/studio/workspace/menus/menuMap.json' with { type: 'json' };
import { CardSections, PaneConfig as panes } from '../tools/score-studio/studio/workspace/panels/panelsShared.js';
import cases from './fixtures/score-studio-view-menu.json' with { type: 'json' };

function paneIds(menuName)
{
    return menuMap.menus[menuName]
        .filter((entry) => entry.action === cases.pane)
        .map((entry) => entry.arg);
}

test(cases.groups, () =>
{
    const viewPanes = paneIds(cases.view);
    for (const id of [...cases.toolWindows, ...cases.gallery, ...cases.otherWindows])
    {
        assert.ok(viewPanes.includes(id), id + cases.inView);
    }
});

test(cases.known, () =>
{
    const known = [panes.ids.galleryTab, ...panes.panes.map((pane) => pane.id)];
    for (const id of paneIds(cases.view))
    {
        assert.ok(known.includes(id), id + cases.inPanes);
    }
});

test(cases.separate, () =>
{
    assert.ok(menuMap.menus.View.some((entry) => entry.section === cases.zoom));
    const windowPanes = paneIds(cases.window);
    const viewPanes = paneIds(cases.view);
    assert.deepEqual(windowPanes.filter((id) => viewPanes.includes(id)), []);
    assert.deepEqual(windowPanes, CardSections);
});

test(cases.layouts, () =>
{
    const windowMenu = menuMap.menus.Window;
    const inspectorViews = windowMenu.filter(
        (entry) => entry.command?.startsWith(cases.inspectorPrefix),
    );
    assert.ok(inspectorViews.length > 0);
    assert.ok(windowMenu.some((entry) => entry.section === cases.layoutSection));
});

test(cases.finder, () =>
{
    assert.ok(menuMap.menus.View.some((entry) => entry.section === cases.findTools));
    assert.ok(menuMap.menus.Tools.some((entry) => entry.section === cases.pinnedTools));
});
