// Only a Labels pane that can be seen keeps the label scanner running.
import test from 'node:test';
import assert from 'node:assert/strict';
import hosted from '../tools/score-studio/studio/workspace/config/hosted.json' with { type: 'json' };
import { PaneShown } from '../tools/score-studio/studio/workspace/debug/labels/labelsPaneShown.js';
import { CreateScanGate } from '../tools/score-studio/studio/workspace/debug/labels/labelScanGate.js';
import { DefaultPanels } from '../tools/score-studio/studio/workspace/panels/panelsLayoutsModel.js';

const PANE = hosted.labels.pane;
const OPEN_DOCK = 'right';
const AUTO_HIDDEN_DOCK = 'bottom';
const GROUP = 'tabs:test';
const OTHER_TAB = 'P';

function panelsWith(change)
{
    const panels = DefaultPanels();
    change(panels);
    return panels;
}

test('a pane that is not placed is not shown', () =>
{
    assert.equal(PaneShown(panelsWith(() => {}), PANE), false);
});

test('a floating pane and a pane docked on an open edge are shown', () =>
{
    const floating = panelsWith((panels) =>
    {
        panels.floats[PANE] = {};
    });
    const docked = panelsWith((panels) =>
    {
        panels.zones[OPEN_DOCK].push(PANE);
    });
    assert.equal(PaneShown(floating, PANE), true);
    assert.equal(PaneShown(docked, PANE), true);
});

test('a pane parked on a hidden edge is not shown', () =>
{
    const hidden = panelsWith((panels) =>
    {
        panels.paneHidden[OPEN_DOCK].push(PANE);
    });
    assert.equal(PaneShown(hidden, PANE), false);
});

test('a pane on an auto-hidden dock is not shown', () =>
{
    const folded = panelsWith((panels) =>
    {
        panels.zones[AUTO_HIDDEN_DOCK].push(PANE);
    });
    assert.equal(PaneShown(folded, PANE), false);
});

test('a pane in the well is shown only as the active tab', () =>
{
    const behind = panelsWith((panels) =>
    {
        panels.well.root.tabs.push(PANE);
    });
    assert.equal(PaneShown(behind, PANE), false);
    behind.well.root.active = PANE;
    assert.equal(PaneShown(behind, PANE), true);
});

test('a pane in a dock tab group is shown only as the group shows it', () =>
{
    const grouped = panelsWith((panels) =>
    {
        panels.zones[OPEN_DOCK] = [GROUP];
        panels.tree[GROUP] = [OTHER_TAB, PANE];
        panels.tabs[GROUP] = OTHER_TAB;
    });
    assert.equal(PaneShown(grouped, PANE), false);
    grouped.tabs[GROUP] = PANE;
    assert.equal(PaneShown(grouped, PANE), true);
});

test('a pane parked on an edge is shown while its flyout is open, and not after', () =>
{
    const parked = panelsWith((panels) =>
    {
        panels.paneHidden[OPEN_DOCK].push(PANE);
    });
    const open = {
        zone: OPEN_DOCK,
        tab: PANE,
    };
    const closed = {
        zone: null,
        tab: PANE,
    };
    const elsewhere = {
        zone: 'left',
        tab: PANE,
    };
    assert.equal(PaneShown(parked, PANE, open), true);
    assert.equal(PaneShown(parked, PANE, closed), false);
    assert.equal(PaneShown(parked, PANE, elsewhere), false);
});

test('the scan starts when the flyout opens and stops when it closes', () =>
{
    const parked = panelsWith((panels) =>
    {
        panels.paneHidden[OPEN_DOCK].push(PANE);
    });
    const flyout = {
        zone: null,
        tab: PANE,
    };
    const calls = {
        start: 0,
        stop: 0,
    };
    const gate = CreateScanGate({
        wanted: () => PaneShown(parked, PANE, flyout),
        start: () =>
        {
            calls.start += 1;
        },
        stop: () =>
        {
            calls.stop += 1;
        },
    });
    gate.Sync();
    flyout.zone = OPEN_DOCK;
    gate.Sync();
    assert.deepEqual(calls, {
        start: 1,
        stop: 0,
    });
    flyout.zone = null;
    gate.Sync();
    assert.deepEqual(calls, {
        start: 1,
        stop: 1,
    });
});
