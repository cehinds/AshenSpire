// The workspace panels model: moving, hiding and showing, tidying, packing docks, tab groups,
// sizes, the layout file round trip and every built-in layout. Pure; no page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { StudioText } from '../tools/score-studio/studioText.js';
import features from '../tools/score-studio/studio/features/features.json' with { type: 'json' };
import { JoinTabs, Detach } from '../tools/score-studio/studio/workspace/panels/panelsModel.js';
import {
    HidePane,
    NormalizeDockStacks,
    PackDock,
    ReorderEdgeTab,
    SetAutoHide,
    ShowPane,
} from '../tools/score-studio/studio/workspace/panels/panelsModelDocks.js';
import { HomeTarget, MoveTo } from '../tools/score-studio/studio/workspace/panels/panelsModelMove.js';
import { NormalizeSplits, SplitBeside } from '../tools/score-studio/studio/workspace/panels/panelsModelSplits.js';
import { AllGroups, NormalizeSizes } from '../tools/score-studio/studio/workspace/panels/panelsModelWell.js';
import { NormalizeLayout } from '../tools/score-studio/studio/workspace/panels/panelsNormalize.js';
import {
    ApplyPanelsLayout,
    ApplyRecipe,
    BuiltInLayouts,
    DefaultPanels,
    DeleteSavedLayout,
    PanelsLayoutJson,
    PresetLetterOf,
    PresetLetters,
    PresetPanels,
    ResolveWindowLayout,
    SavedLayoutEntry,
    UpsertSavedLayout,
} from '../tools/score-studio/studio/workspace/panels/panelsLayoutsModel.js';
import {
    ContainerOf,
    DockZoneOf,
    HiddenZoneOf,
    PlacedPanel,
} from '../tools/score-studio/studio/workspace/panels/panelsQueries.js';
import {
    SetStackShare,
    SnapShare,
    SnapZoneSize,
    StoredZoneSize,
    StoreZoneSize,
    ZoneSizeCss,
} from '../tools/score-studio/studio/workspace/panels/panelsSizing.js';
import { PreviewDockSizes } from '../tools/score-studio/studio/workspace/panels/panelsDockPreview.js';
import { EntryTitle } from '../tools/score-studio/studio/workspace/panels/panelsTitles.js';
import {
  PaneConfig as panes,
  ZoneFitConfig,
} from '../tools/score-studio/studio/workspace/panels/panelsShared.js';
import * as store from '../tools/score-studio/studio/workspace/panels/panelsStore.js';

const PANELS_DIR = fileURLToPath(
    new URL('../tools/score-studio/studio/workspace/panels/', import.meta.url),
);
const MAX_LINES = 400;
const MADE_UP_ID = /^(T|SPLIT|DOCK|SEC|g)\d+$/;
const KNOWN_IDS = new Set([...panes.panes.map((pane) => pane.id), panes.ids.galleryTab]);
const NOT_FOLDED = () => false;
const RECT = { x: 10, y: 20, w: 300, h: 200 };

const fresh = () => NormalizeLayout(DefaultPanels());

function wellTabs(panels)
{
    return AllGroups(panels).flatMap((group) => group.tabs);
}

function everyPaneId(panels)
{
    return [
        ...Object.values(panels.tree).flat(),
        ...Object.values(panels.zones).flat(),
        ...Object.values(panels.paneHidden).flat(),
        ...Object.keys(panels.floats),
        ...wellTabs(panels),
    ];
}

function assertOnlyKnownPanes(panels)
{
    const unknown = everyPaneId(panels).filter((id) => !KNOWN_IDS.has(id) && !MADE_UP_ID.test(id));
    assert.deepEqual(unknown, []);
}

test('the default panels hold the mockup\'s arrangement and only known panes', () =>
{
    const panels = fresh();
    assert.deepEqual(panels.zones.right, ['P']);
    assert.deepEqual(panels.zones.bottom, ['L', 'OUT']);
    assert.deepEqual(panels.tree.P, ['D', 'F']);
    assert.deepEqual(panels.tree.D, ['E2', 'E3', 'E4', 'E6', 'E5']);
    assert.deepEqual(panels.zones.center, ['C:character', 'C:loadout', 'C:deck', 'C:class', 'C:card', 'C:item']);
    assert.equal(panels.autoHide.bottom, true);
    assertOnlyKnownPanes(panels);
});

test('moveTo puts a pane in a zone, a stack slot, a float, or beside another pane', () =>
{
    const panels = fresh();
    MoveTo(panels, 'F', { type: 'zone', zone: 'left' });
    assert.deepEqual(panels.zones.left, ['F']);
    assert.deepEqual(panels.tree.P, ['D']);
    MoveTo(panels, 'F', { type: 'stack', stack: 'P', slot: 0 });
    assert.deepEqual(panels.tree.P, ['F', 'D']);
    MoveTo(panels, 'F', { type: 'float', rect: { ...RECT } });
    assert.deepEqual(panels.floats.F, RECT);
    assert.equal(PlacedPanel(panels, 'F'), true);
    assert.equal(ContainerOf(panels, 'F'), null);
    MoveTo(panels, 'F', { type: 'split', node: 'L', side: 'right' });
    assert.equal(panels.floats.F, undefined);
    assert.equal(DockZoneOf(panels, 'F'), 'bottom');
});

test('moveTo refuses to drop a stack into itself', () =>
{
    const panels = fresh();
    MoveTo(panels, 'P', { type: 'stack', stack: 'D', slot: 0 });
    assert.deepEqual(panels.tree.P, ['D', 'F']);
    assert.deepEqual(panels.zones.right, ['P']);
});

test('moveTo to the well adds a tab or splits the well into a second group', () =>
{
    const panels = fresh();
    MoveTo(panels, 'J', { type: 'well', group: 'g1' });
    assert.deepEqual(panels.well.root.tabs, ['gallery', 'J']);
    MoveTo(panels, 'K', { type: 'wellSplit', group: 'g1', side: 'bottom' });
    assert.equal(panels.well.root.type, 'split');
    assert.equal(panels.well.root.dir, 'column');
    assert.deepEqual(panels.well.root.sizes, [0.5, 0.5]);
    assert.deepEqual(wellTabs(panels), ['gallery', 'J', 'K']);
});

test('a split beside a tab group goes beside the whole group', () =>
{
    const panels = fresh();
    JoinTabs(panels, 'F', 'D');
    MoveTo(panels, 'L', { type: 'split', node: 'F', side: 'right' });
    const split = Object.keys(panels.tree).find((key) => key.startsWith('SPLIT'));
    assert.ok(split);
    assert.deepEqual(panels.tree[split], ['T1', 'L']);
    assert.equal(panels.splitDir[split], 'row');
});

test('hiding a pane remembers its place and showing it puts it back', () =>
{
    const panels = fresh();
    assert.equal(HidePane(panels, 'F'), true);
    assert.equal(HiddenZoneOf(panels, 'F'), 'right');
    assert.deepEqual(panels.tree.P, ['D']);
    assert.deepEqual(panels.paneHome.F, {
        key: 'P',
        index: 1,
        partner: 'D',
        kind: 'stack',
        axis: 'y',
    });
    assert.equal(ShowPane(panels, 'F'), true);
    assert.deepEqual(panels.tree.P, ['D', 'F']);
    assert.equal(HiddenZoneOf(panels, 'F'), null);
    assert.deepEqual(panels.paneHome, {});
});

test('a hidden pane returns beside its partner when its old stack is gone', () =>
{
    const panels = fresh();
    HidePane(panels, 'F');
    MoveTo(panels, 'D', { type: 'zone', zone: 'left' });
    ShowPane(panels, 'F');
    assert.equal(PlacedPanel(panels, 'F'), true);
    assert.equal(HiddenZoneOf(panels, 'F'), null);
});

test('only a docked pane can hide, and only a hidden one can show', () =>
{
    const panels = fresh();
    MoveTo(panels, 'F', { type: 'float', rect: { ...RECT } });
    assert.equal(HidePane(panels, 'F'), false);
    assert.equal(ShowPane(panels, 'D'), false);
});

test('auto hide folds a whole dock without moving its panes', () =>
{
    const panels = fresh();
    SetAutoHide(panels, 'right', true);
    assert.equal(panels.autoHide.right, true);
    assert.deepEqual(panels.zones.right, ['P']);
});

test('tidying drops empty and one-child splits and tab groups', () =>
{
    const panels = fresh();
    SplitBeside(panels, 'F', 'L', 'top');
    const split = Object.keys(panels.tree).find((key) => key.startsWith('SPLIT'));
    Detach(panels, 'F');
    NormalizeSplits(panels);
    assert.equal(panels.tree[split], undefined);
    assert.equal(panels.splitDir[split], undefined);
    assert.deepEqual(panels.zones.bottom, ['L', 'OUT']);
    JoinTabs(panels, 'F', 'D');
    Detach(panels, 'F');
    NormalizeLayout(panels);
    assert.deepEqual(panels.tabs, {});
    assert.ok(panels.tree.P.includes('D'));
});

test('the layout puts card sections back in their stack and fills a missing center', () =>
{
    const panels = fresh();
    Detach(panels, 'E3');
    delete panels.zones.center;
    NormalizeLayout(panels);
    assert.ok(panels.tree.D.includes('E3'));
    assert.deepEqual(panels.zones.center, ['C:character', 'C:loadout', 'C:deck', 'C:class', 'C:card', 'C:item']);
});

test('a layout stored before the Class kind gets Classes after Decks, not last', () =>
{
    const panels = fresh();
    panels.zones.center = ['C:item', 'C:card', 'C:loadout', 'C:deck'];
    delete panels.knownKinds;
    NormalizeLayout(panels);
    assert.deepEqual(
        panels.zones.center,
        ['C:character', 'C:item', 'C:card', 'C:loadout', 'C:deck', 'C:class'],
    );
    panels.zones.center = ['C:card', 'C:item'];
    delete panels.knownKinds;
    NormalizeLayout(panels);
    assert.deepEqual(panels.zones.center, ['C:character', 'C:class', 'C:card', 'C:item']);
});

test('a section the user closed stays closed, and a never-seen kind is added once', () =>
{
    const panels = fresh();
    Detach(panels, 'C:loadout');
    NormalizeLayout(panels);
    assert.equal(panels.zones.center.includes('C:loadout'), false);
    const stored = fresh();
    stored.zones.center = ['C:loadout', 'C:deck', 'C:card', 'C:item'];
    delete stored.knownKinds;
    NormalizeLayout(stored);
    assert.ok(stored.zones.center.includes('C:class'));
    Detach(stored, 'C:class');
    NormalizeLayout(stored);
    assert.equal(stored.zones.center.includes('C:class'), false);
});

test('a layout stored before the Character kind gets Characters first, and every pane once', () =>
{
    const panels = fresh();
    panels.zones.center = ['C:loadout', 'C:deck', 'C:class', 'C:card', 'C:item'];
    delete panels.knownKinds;
    NormalizeLayout(panels);
    assert.deepEqual(panels.zones.center, [
        'C:character',
        'C:loadout',
        'C:deck',
        'C:class',
        'C:card',
        'C:item',
    ]);
});

test('well sizes are scaled to add up to one', () =>
{
    const split = { sizes: [1, 3] };
    NormalizeSizes(split);
    assert.deepEqual(split.sizes, [0.25, 0.75]);
});

test('a dock packs into one stack, moves as one, and unpacks when it lands alone', () =>
{
    const panels = fresh();
    const stack = PackDock(panels, 'right');
    assert.deepEqual(panels.zones.right, [stack]);
    assert.deepEqual(panels.tree[stack], ['P']);
    assert.equal(panels.dockTitles[stack], StudioText('workspacePanels.docks.right'));
    assert.equal(EntryTitle(panels, stack), 'Right dock');
    assert.equal(HomeTarget(panels, stack).zone, 'right');
    NormalizeDockStacks(panels);
    assert.deepEqual(panels.zones.right, ['P']);
    assert.deepEqual(panels.dockTitles, {});
    assert.deepEqual(panels.dockHome, {});
});

test('moving a whole dock sends every pane to the other side', () =>
{
    const panels = fresh();
    MoveTo(panels, 'L', { type: 'zone', zone: 'right' });
    MoveTo(panels, 'dock:right', { type: 'zone', zone: 'left' });
    assert.deepEqual(panels.zones.left, ['P', 'L']);
    assert.deepEqual(panels.zones.right, []);
    assert.equal(Object.keys(panels.tree).some((key) => key.startsWith('DOCK')), false);
});

test('joining tabs makes a group, adds to it, and moves a whole group member by member', () =>
{
    const panels = fresh();
    assert.equal(JoinTabs(panels, 'F', 'D'), true);
    assert.deepEqual(panels.tree.P, ['T1']);
    assert.deepEqual(panels.tree.T1, ['D', 'F']);
    assert.equal(panels.tabs.T1, 'F');
    assert.equal(JoinTabs(panels, 'F', 'D'), false);
    assert.equal(JoinTabs(panels, 'D', 'D'), false);
    MoveTo(panels, 'L', { type: 'tab', node: 'D' });
    assert.deepEqual(panels.tree.T1, ['D', 'L', 'F']);
    JoinTabs(panels, 'T1', 'P');
    assert.equal(panels.tree.P.includes('T1'), false);
});

test('edge tabs reorder within the list they share', () =>
{
    const panels = fresh();
    MoveTo(panels, 'N', { type: 'zone', zone: 'right' });
    assert.equal(ReorderEdgeTab(panels, 'N', 'P', true), true);
    assert.deepEqual(panels.zones.right, ['N', 'P']);
    assert.equal(ReorderEdgeTab(panels, 'N', 'L', true), false);
});

test('a pane\'s home follows panes.json and falls back when its stack is gone', () =>
{
    const panels = fresh();
    assert.deepEqual(HomeTarget(panels, 'F'), { type: 'stack', stack: 'P', slot: 99 });
    assert.deepEqual(HomeTarget(panels, 'E2'), { type: 'stack', stack: 'D', slot: 99 });
    assert.deepEqual(HomeTarget(panels, 'L'), { type: 'zone', zone: 'bottom' });
    assert.deepEqual(HomeTarget(panels, 'N'), { type: 'zone', zone: 'left' });
    assert.deepEqual(HomeTarget(panels, 'C:card'), { type: 'zone', zone: 'center' });
    assert.deepEqual(HomeTarget(panels, 'J'), { type: 'well', group: 'g1' });
    MoveTo(panels, 'P', { type: 'float', rect: { ...RECT } });
    Detach(panels, 'P');
    assert.deepEqual(HomeTarget(panels, 'F'), { type: 'zone', zone: 'right' });
});

test('the preset letters match the arrangements they build', () =>
{
    assert.deepEqual(PresetLetters(), ['a', 'b', 'c', 'd', 'e']);
    PresetLetters().forEach((letter) =>
    {
        assert.equal(PresetLetterOf(PresetPanels(letter)), letter);
    });
    const odd = fresh();
    MoveTo(odd, 'F', { type: 'zone', zone: 'left' });
    assert.equal(PresetLetterOf(odd), 'f');
});

test('the layout file round trip keeps hidden panes, splits, tabs and floats', () =>
{
    const panels = fresh();
    HidePane(panels, 'F');
    SplitBeside(panels, 'N', 'L', 'top');
    JoinTabs(panels, 'E3', 'E2');
    MoveTo(panels, 'J', { type: 'float', rect: { ...RECT } });
    NormalizeLayout(panels);
    const file = JSON.parse(JSON.stringify(PanelsLayoutJson(panels, { snapPx: 9 }, ['b', 'a'])));
    const back = ApplyPanelsLayout(file, ZoneFitConfig.zoneFit);
    const { $note, ...saved } = file.panels;
    assert.ok($note);
    assert.deepEqual(back.panels, saved);
    assert.equal(back.zoneFit.snapPx, 9);
    assert.equal(back.zoneFit.maxShare, ZoneFitConfig.zoneFit.maxShare);
    assert.deepEqual(back.foldedKeys, ['a', 'b']);
});

test('a layout file with no panels leaves the current ones', () =>
{
    const back = ApplyPanelsLayout({}, ZoneFitConfig.zoneFit);
    assert.equal(back.panels, null);
    assert.deepEqual(back.foldedKeys, []);
});

test('every built-in layout applies and holds only known panes', () =>
{
    const layouts = BuiltInLayouts();
    assert.equal(layouts.length, 6);
    layouts.forEach((layout) =>
    {
        assert.ok(layout.name && layout.note);
        const result = ResolveWindowLayout(layout, ['node:P', 'section:x']);
        assertOnlyKnownPanes(result.panels);
        assert.deepEqual(result.foldedKeys, ['section:x']);
    });
});

test('recipes hide panes, open them at home and fold docks', () =>
{
    const byName = Object.fromEntries(BuiltInLayouts().map((layout) => [layout.name, layout]));
    const editing = ResolveWindowLayout(byName['Card editing'], []).panels;
    assert.equal(PlacedPanel(editing, 'L'), false);
    const coding = ResolveWindowLayout(byName.Coding, []).panels;
    assert.deepEqual(coding.zones.left, ['U', 'N']);
    assert.equal(wellTabs(coding).includes('K'), true);
    assert.equal(coding.autoHide.bottom, false);
    const playing = ResolveWindowLayout(byName.Playtesting, []);
    assert.equal(playing.gameWhere, 'center');
    const wide = ResolveWindowLayout(byName['Wide gallery'], []).panels;
    assert.deepEqual(wide.autoHide, { left: true, right: true, bottom: true });
    const panels = fresh();
    assert.equal(ApplyRecipe(panels, { open: ['S'] }), null);
    assert.deepEqual(panels.zones.bottom, ['L', 'OUT', 'S']);
});

test('a saved layout restores its panes and its pane folds, and keeps section folds', () =>
{
    const panels = fresh();
    MoveTo(panels, 'F', { type: 'zone', zone: 'left' });
    const entry = SavedLayoutEntry('Mine', panels, ['node:F', 'section:x']);
    assert.deepEqual(entry.folded, ['node:F']);
    const result = ResolveWindowLayout(entry, ['node:P', 'section:y']);
    assert.deepEqual(result.panels.zones.left, ['F']);
    assert.deepEqual(result.foldedKeys, ['section:y', 'node:F']);
    const layouts = UpsertSavedLayout([], entry);
    assert.equal(UpsertSavedLayout(layouts, { ...entry, folded: [] }).length, 1);
    assert.deepEqual(DeleteSavedLayout(layouts, 'Mine'), []);
});

test('dock sizes follow the zone fit', () =>
{
    const panels = fresh();
    const fit = ZoneFitConfig.zoneFit;
    assert.equal(ZoneSizeCss(panels, 'left', fit, NOT_FOLDED), '0px');
    assert.equal(ZoneSizeCss(panels, 'right', fit, NOT_FOLDED), 'min(440px, 34%)');
    assert.equal(ZoneSizeCss(panels, 'bottom', fit, NOT_FOLDED), `${fit.tabStripPx}px`);
    SetAutoHide(panels, 'bottom', false);
    assert.equal(ZoneSizeCss(panels, 'bottom', fit, NOT_FOLDED), 'calc(36% + 0px)');
    assert.equal(ZoneSizeCss(panels, 'bottom', fit, () => true), `${fit.foldedHeadPx}px`);
});

const WINDOW_WIDTH = 1280;
const NARROW_WIDTH = 1000;
const WINDOW_HEIGHT = 800;
const RIGHT = 'right';
const LEFT = 'left';
const USER_SIZE = 600;
const OVER_MAX_SIZE = 9000;
const WIDE_DOCK = 700;
const ZONE_FIT = ZoneFitConfig.zoneFit;
const MAX_PERCENT = `${ZONE_FIT.maxShare * 100}%`;

function boxOf(width)
{
    return {
        width,
        height: WINDOW_HEIGHT,
    };
}

function dragSide(panels, zone, size, width)
{
    const snap = SnapZoneSize(
        zone,
        size,
        boxOf(width),
        ZONE_FIT,
        panels,
    );
    StoreZoneSize(panels, zone, snap, ZONE_FIT);
    return snap;
}

function bothDocks(rightSize, leftSize)
{
    const panels = fresh();
    MoveTo(panels, 'L', {
        type: 'zone',
        zone: LEFT,
    });
    panels.sizes.left = leftSize;
    panels.sizes.right = rightSize;
    panels.userSized = {
        left: true,
        right: true,
    };
    return panels;
}

test('a default side dock is capped at the fit share', () =>
{
    const fitPercent = `${ZONE_FIT.sideMaxShare * 100}%`;
    assert.equal(fresh().userSized.right, false);
    const drawn = ZoneSizeCss(fresh(), RIGHT, ZONE_FIT, NOT_FOLDED);
    assert.ok(drawn.includes(`440px, ${fitPercent}`), drawn);
});

test('a dragged side dock is drawn at its size, up to the drag clamp', () =>
{
    const panels = fresh();
    dragSide(panels, RIGHT, USER_SIZE, WINDOW_WIDTH);
    assert.equal(panels.sizes.right, USER_SIZE);
    const drawn = ZoneSizeCss(panels, RIGHT, ZONE_FIT, NOT_FOLDED);
    assert.ok(drawn.startsWith(`min(${USER_SIZE}px, ${MAX_PERCENT}`), drawn);
    const clamp = dragSide(panels, RIGHT, OVER_MAX_SIZE, WINDOW_WIDTH);
    assert.equal(clamp.size, WINDOW_WIDTH * ZONE_FIT.maxShare);
});

test('a layout saved before the user-sized flag reads as fitted', () =>
{
    const old = DefaultPanels();
    delete old.userSized;
    const loaded = NormalizeLayout(old);
    assert.equal(loaded.userSized.right, false);
    const fitPercent = `${ZONE_FIT.sideMaxShare * 100}%`;
    const drawn = ZoneSizeCss(loaded, RIGHT, ZONE_FIT, NOT_FOLDED);
    assert.ok(drawn.includes(`440px, ${fitPercent}`), drawn);
});

test('dragging a dock back to the fitted size clears the user-sized flag', () =>
{
    const panels = fresh();
    dragSide(panels, RIGHT, USER_SIZE, WINDOW_WIDTH);
    assert.equal(panels.userSized.right, true);
    dragSide(panels, RIGHT, ZONE_FIT.sideSnaps[0], WINDOW_WIDTH);
    assert.equal(panels.userSized.right, false);
});

test('two dragged side docks leave the centre its minimum', () =>
{
    const panels = fresh();
    MoveTo(panels, 'L', {
        type: 'zone',
        zone: LEFT,
    });
    dragSide(panels, RIGHT, WIDE_DOCK, WINDOW_WIDTH);
    const left = dragSide(panels, LEFT, WIDE_DOCK, WINDOW_WIDTH);
    const rightPx = panels.sizes.right;
    const centrePx = WINDOW_WIDTH - rightPx - left.size;
    assert.ok(centrePx >= WINDOW_WIDTH * ZONE_FIT.minCenterShare - 1, `centre ${centrePx}`);
});

const CSS_PERCENT = /(\d+(?:\.\d+)?)%/g;
const CSS_PIXELS = /(\d+(?:\.\d+)?)px/g;

// Evaluates the min/max/calc CSS the docks are drawn with at a body width.
function drawnPx(css, width)
{
    const expression = css
        .replace(CSS_PERCENT, (match, value) => `(${value} * ${width} / 100)`)
        .replace(CSS_PIXELS, '$1')
        .replace(/min\(/g, 'Math.min(')
        .replace(/max\(/g, 'Math.max(')
        .replace(/calc\(/g, '(');
    return Function(`return ${expression}`)();
}

function drawnDock(panels, zone, width)
{
    return drawnPx(ZoneSizeCss(panels, zone, ZONE_FIT, NOT_FOLDED), width);
}

test('two user-sized docks share the room fairly, also after a shrink', () =>
{
    const panels = bothDocks(USER_SIZE, USER_SIZE);
    const keepPx = NARROW_WIDTH * (1 - ZONE_FIT.minCenterShare);
    assert.equal(drawnDock(panels, LEFT, NARROW_WIDTH), keepPx / 2);
    assert.equal(drawnDock(panels, RIGHT, NARROW_WIDTH), keepPx / 2);
    const wide = drawnDock(panels, RIGHT, WINDOW_WIDTH);
    assert.equal(wide, drawnDock(panels, LEFT, WINDOW_WIDTH));
    assert.ok(wide * 2 <= WINDOW_WIDTH * (1 - ZONE_FIT.minCenterShare));
});

test('docks that fit are drawn at their own size', () =>
{
    const panels = bothDocks(USER_SIZE, USER_SIZE);
    assert.equal(drawnDock(panels, RIGHT, WINDOW_WIDTH * 2), USER_SIZE);
});

test('an auto-hidden side dock counts as its strip, in the drag and the drawing', () =>
{
    const panels = bothDocks(USER_SIZE, WIDE_DOCK);
    SetAutoHide(panels, LEFT, true);
    const drag = SnapZoneSize(RIGHT, OVER_MAX_SIZE, boxOf(WINDOW_WIDTH), ZONE_FIT, panels);
    panels.sizes.right = drag.size;
    assert.equal(drawnDock(panels, RIGHT, WINDOW_WIDTH), drag.size);
    assert.equal(drag.size, WINDOW_WIDTH * ZONE_FIT.maxShare);
});

test('grabbing a trimmed splitter does not jump either dock', () =>
{
    const panels = bothDocks(USER_SIZE, USER_SIZE);
    const keepPx = NARROW_WIDTH * (1 - ZONE_FIT.minCenterShare);
    const grabbed = keepPx / 2;
    const snap = dragSide(panels, RIGHT, grabbed + 1, NARROW_WIDTH);
    assert.equal(snap.size, grabbed + 1);
    assert.equal(drawnDock(panels, RIGHT, NARROW_WIDTH), grabbed + 1);
    assert.equal(drawnDock(panels, LEFT, NARROW_WIDTH), grabbed - 1);
});

test('a dock squeezed below the fitted size refits again', () =>
{
    const panels = bothDocks(USER_SIZE, USER_SIZE);
    const fitted = NARROW_WIDTH * ZONE_FIT.sideMaxShare;
    const roomPx = NARROW_WIDTH * (1 - ZONE_FIT.minCenterShare);
    dragSide(panels, RIGHT, roomPx - ZONE_FIT.minSidePx, NARROW_WIDTH);
    assert.ok(panels.sizes.left <= fitted);
    assert.equal(panels.userSized.right, true);
    assert.equal(panels.userSized.left, false);
});

const LEFT_VAR = '--zl';
const SQUEEZE_WIDTH = 580;
const FITS_WIDTH = 360;
const COLLAPSE_WIDTH = 100;

function previewVars(panels, rawSize, width = NARROW_WIDTH)
{
    const vars = {};
    const body = { style: { setProperty: (name, value) => { vars[name] = value; } } };
    const snap = SnapZoneSize(RIGHT, rawSize, boxOf(width), ZONE_FIT, panels);
    PreviewDockSizes(body, RIGHT, snap, panels, ZONE_FIT);
    return vars;
}

test('the opposite dock previews its normal width again once nothing squeezes it', () =>
{
    const panels = fresh();
    MoveTo(panels, 'L', { type: 'zone', zone: LEFT });
    const fittedPx = NARROW_WIDTH * ZONE_FIT.sideMaxShare;
    const squeezed = previewVars(panels, SQUEEZE_WIDTH)[LEFT_VAR];
    assert.equal(drawnPx(squeezed, NARROW_WIDTH), ZONE_FIT.minSidePx);
    assert.equal(drawnPx(previewVars(panels, FITS_WIDTH)[LEFT_VAR], NARROW_WIDTH), fittedPx);
    assert.equal(drawnPx(previewVars(panels, COLLAPSE_WIDTH)[LEFT_VAR], NARROW_WIDTH), fittedPx);
});

test('a squeezed dock keeps its content size apart from its hidden-tab strip', () =>
{
    const panels = bothDocks(USER_SIZE, USER_SIZE);
    MoveTo(panels, 'OUT', { type: 'zone', zone: LEFT });
    HidePane(panels, 'OUT');
    const before = drawnDock(panels, LEFT, NARROW_WIDTH);
    assert.equal(before, drawnDock(panels, RIGHT, NARROW_WIDTH));
    const snap = dragSide(panels, RIGHT, FITS_WIDTH, NARROW_WIDTH);
    assert.equal(snap.size, FITS_WIDTH);
    assert.equal(drawnDock(panels, LEFT, NARROW_WIDTH), before);
});

test('the opposite dock previews the width it will have once released', () =>
{
    const panels = bothDocks(USER_SIZE, USER_SIZE);
    const preview = previewVars(panels, FITS_WIDTH, WINDOW_WIDTH)[LEFT_VAR];
    const snap = dragSide(panels, RIGHT, FITS_WIDTH, WINDOW_WIDTH);
    assert.equal(snap.size, FITS_WIDTH);
    assert.equal(drawnPx(preview, WINDOW_WIDTH), drawnDock(panels, LEFT, WINDOW_WIDTH));
    assert.equal(drawnDock(panels, LEFT, WINDOW_WIDTH), USER_SIZE);
});

test('a dock squeezed to a share above the fitted size stays user-sized', () =>
{
    const panels = bothDocks(USER_SIZE, USER_SIZE);
    MoveTo(panels, 'OUT', { type: 'zone', zone: LEFT });
    HidePane(panels, 'OUT');
    const snap = dragSide(panels, RIGHT, ZONE_FIT.sideSnaps[2], NARROW_WIDTH);
    assert.equal(snap.size, ZONE_FIT.sideSnaps[2]);
    assert.equal(panels.userSized.left, true);
    const room = NARROW_WIDTH * (1 - ZONE_FIT.minCenterShare);
    assert.equal(drawnDock(panels, LEFT, NARROW_WIDTH), room - snap.size);
});

test('a dragged dock edge snaps, floors and collapses', () =>
{
    const box = { width: 1280, height: 800 };
    const fit = ZoneFitConfig.zoneFit;
    const snapped = SnapZoneSize('left', 450, box, fit);
    assert.deepEqual([snapped.size, snapped.snapped, snapped.collapse], [440, true, false]);
    assert.equal(SnapZoneSize('left', 100, box, fit).collapse, true);
    assert.equal(SnapZoneSize('left', 230, box, fit).size, 230);
    assert.equal(SnapZoneSize('left', 9000, box, fit).size, box.width * fit.maxShare);
    const bottom = SnapZoneSize('bottom', 300, box, fit);
    assert.equal(StoredZoneSize('bottom', bottom), 0.36);
    assert.equal(StoredZoneSize('left', snapped), 440);
});

test('a stack splitter snaps to set shares and keeps panes above the minimum', () =>
{
    assert.deepEqual(SnapShare(450, 0, 900), { share: 0.5, snapped: true });
    assert.equal(SnapShare(5, 0, 900).snapped, false);
    assert.ok(SnapShare(5, 0, 900).share >= 60 / 900);
    const panels = fresh();
    SetStackShare(panels, 'D', 'F', 0.25, 2);
    assert.deepEqual([panels.flex.D, panels.flex.F], [0.5, 1.5]);
});

test('the store remembers a removed float and tells listeners once per change', () =>
{
    store.ResetPanelsStore();
    const topics = [];
    const stop = store.Subscribe((topic) => topics.push(topic));
    store.MutatePanels((panels) => MoveTo(panels, 'F', { type: 'float', rect: { ...RECT } }));
    store.SetFloatMax('F');
    store.MutatePanels((panels) => MoveTo(panels, 'F', HomeTarget(panels, 'F')));
    assert.deepEqual(store.GetLastFloat('F'), RECT);
    assert.equal(store.GetFloatMax(), null);
    assert.deepEqual(store.GetPanels().tree.P, ['D', 'F']);
    assert.deepEqual(topics, ['panels', 'ui', 'panels']);
    stop();
    store.SetFolded('node:P', true);
    assert.equal(store.IsFolded('node:P'), true);
    assert.equal(topics.length, 3);
    store.ClearFoldedWithPrefix('node:');
    assert.deepEqual(store.GetFoldedKeys(), []);
    store.ResetPanelsStore();
});

test('the store snapshot is a copy and reset restores the defaults', () =>
{
    store.ResetPanelsStore();
    const snapshot = store.SnapshotPanels();
    store.MutatePanels((panels) => MoveTo(panels, 'F', { type: 'zone', zone: 'left' }));
    assert.deepEqual(snapshot.zones.left, []);
    store.ResetPanels();
    assert.deepEqual(store.GetPanels().zones.left, []);
    assert.deepEqual(store.GetZoneFit(), ZoneFitConfig.zoneFit);
});

test('every pane has a title, and its feature (when it names one) exists', () =>
{
    const featureIds = new Set(features.features.map((feature) => feature.id));
    panes.panes.forEach((pane) =>
    {
        const title = StudioText(`workspacePanels.panes.${pane.id}`);
        assert.notEqual(title, `workspacePanels.panes.${pane.id}`);
        assert.ok(pane.feature === null || featureIds.has(pane.feature), pane.id);
    });
});

test('the panes Studio has no feature for are hidden', () =>
{
    const hidden = panes.panes.filter((pane) => pane.hidden).map((pane) => pane.id).sort();
    assert.deepEqual(hidden, ['M', 'O', 'R', 'S']);
});

test('no panels module is longer than 400 lines', () =>
{
    const files = readdirSync(PANELS_DIR).filter((name) => name.endsWith('.js'));
    const long = files
        .map((name) => [name, readFileSync(`${PANELS_DIR}${name}`, 'utf8').split('\n').length])
        .filter(([, lines]) => lines > MAX_LINES);
    assert.deepEqual(long, []);
});
