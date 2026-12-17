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
  CardSections,
  PaneConfig as panes,
  ZoneFitConfig,
} from '../tools/score-studio/studio/workspace/panels/panelsShared.js';
import * as store from '../tools/score-studio/studio/workspace/panels/panelsStore.js';

import cases from './fixtures/score-studio-workspace-panels-model.json' with { type: 'json' };

const { panes: ids, tokens, sizes, css } = cases;
const PANELS_DIR = fileURLToPath(
    new URL(tokens.panelsDirectory, import.meta.url),
);
const MAX_LINES = sizes.maxLines;
const MADE_UP_ID = /^(T|SPLIT|DOCK|SEC|g)\d+$/;
const KNOWN_IDS = new Set([...panes.panes.map((pane) => pane.id), panes.ids.galleryTab]);
const NOT_FOLDED = () => false;
const RECT = { x: sizes.x, y: sizes.y, w: sizes.width, h: sizes.height };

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

test(cases.names.arrangement, () =>
{
    const panels = fresh();
    assert.deepEqual(panels.zones.right, [ids.inspector]);
    assert.deepEqual(panels.zones.bottom, [ids.terminal, ids.output]);
    assert.deepEqual(panels.tree.P, [ids.properties, ids.lists]);
    assert.deepEqual(panels.tree.D, CardSections);
    assert.deepEqual(panels.zones.center, [ids.character, ids.loadout, ids.deck, ids.class, ids.card, ids.item]);
    assert.equal(panels.autoHide.bottom, true);
    assertOnlyKnownPanes(panels);
});

test(cases.names.move, () =>
{
    const panels = fresh();
    MoveTo(panels, ids.lists, { type: tokens.zone, zone: tokens.left });
    assert.deepEqual(panels.zones.left, [ids.lists]);
    assert.deepEqual(panels.tree.P, [ids.properties]);
    MoveTo(panels, ids.lists, { type: tokens.stack, stack: ids.inspector, slot: 0 });
    assert.deepEqual(panels.tree.P, [ids.lists, ids.properties]);
    MoveTo(panels, ids.lists, { type: tokens.float, rect: { ...RECT } });
    assert.deepEqual(panels.floats.F, RECT);
    assert.equal(PlacedPanel(panels, ids.lists), true);
    assert.equal(ContainerOf(panels, ids.lists), null);
    MoveTo(panels, ids.lists, { type: tokens.split, node: ids.terminal, side: tokens.right });
    assert.equal(panels.floats.F, undefined);
    assert.equal(DockZoneOf(panels, ids.lists), tokens.bottom);
});

test(cases.names.rejectCycle, () =>
{
    const panels = fresh();
    MoveTo(panels, ids.inspector, { type: tokens.stack, stack: ids.properties, slot: 0 });
    assert.deepEqual(panels.tree.P, [ids.properties, ids.lists]);
    assert.deepEqual(panels.zones.right, [ids.inspector]);
});

test(cases.names.wellSplit, () =>
{
    const panels = fresh();
    MoveTo(panels, ids.playtest, { type: tokens.well, group: ids.firstWell });
    assert.deepEqual(panels.well.root.tabs, [ids.gallery, ids.playtest]);
    MoveTo(panels, ids.code, { type: tokens.wellSplit, group: ids.firstWell, side: tokens.bottom });
    assert.equal(panels.well.root.type, tokens.split);
    assert.equal(panels.well.root.dir, tokens.column);
    assert.deepEqual(panels.well.root.sizes, [sizes.half, sizes.half]);
    assert.deepEqual(wellTabs(panels), [ids.gallery, ids.playtest, ids.code]);
});

test(cases.names.adjacentSplit, () =>
{
    const panels = fresh();
    JoinTabs(panels, ids.lists, ids.properties);
    MoveTo(panels, ids.terminal, { type: tokens.split, node: ids.lists, side: tokens.right });
    const split = Object.keys(panels.tree).find((key) => key.startsWith(tokens.splitPrefix));
    assert.ok(split);
    assert.deepEqual(panels.tree[split], [ids.firstTabs, ids.terminal]);
    assert.equal(panels.splitDir[split], tokens.row);
});

test(cases.names.restoreHidden, () =>
{
    const panels = fresh();
    assert.equal(HidePane(panels, ids.lists), true);
    assert.equal(HiddenZoneOf(panels, ids.lists), tokens.right);
    assert.deepEqual(panels.tree.P, [ids.properties]);
    assert.deepEqual(panels.paneHome.F, {
        key: ids.inspector,
        index: 1,
        partner: ids.properties,
        kind: tokens.stack,
        axis: tokens.y,
    });
    assert.equal(ShowPane(panels, ids.lists), true);
    assert.deepEqual(panels.tree.P, [ids.properties, ids.lists]);
    assert.equal(HiddenZoneOf(panels, ids.lists), null);
    assert.deepEqual(panels.paneHome, {});
});

test(cases.names.missingPartner, () =>
{
    const panels = fresh();
    HidePane(panels, ids.lists);
    MoveTo(panels, ids.properties, { type: tokens.zone, zone: tokens.left });
    ShowPane(panels, ids.lists);
    assert.equal(PlacedPanel(panels, ids.lists), true);
    assert.equal(HiddenZoneOf(panels, ids.lists), null);
});

test(cases.names.hideDockOnly, () =>
{
    const panels = fresh();
    MoveTo(panels, ids.lists, { type: tokens.float, rect: { ...RECT } });
    assert.equal(HidePane(panels, ids.lists), false);
    assert.equal(ShowPane(panels, ids.properties), false);
});

test(cases.names.autoHide, () =>
{
    const panels = fresh();
    SetAutoHide(panels, tokens.right, true);
    assert.equal(panels.autoHide.right, true);
    assert.deepEqual(panels.zones.right, [ids.inspector]);
});

test(cases.names.tidy, () =>
{
    const panels = fresh();
    SplitBeside(panels, ids.lists, ids.terminal, tokens.top);
    const split = Object.keys(panels.tree).find((key) => key.startsWith(tokens.splitPrefix));
    Detach(panels, ids.lists);
    NormalizeSplits(panels);
    assert.equal(panels.tree[split], undefined);
    assert.equal(panels.splitDir[split], undefined);
    assert.deepEqual(panels.zones.bottom, [ids.terminal, ids.output]);
    JoinTabs(panels, ids.lists, ids.properties);
    Detach(panels, ids.lists);
    NormalizeLayout(panels);
    assert.deepEqual(panels.tabs, {});
    assert.ok(panels.tree.P.includes(ids.properties));
});

test(cases.names.restoreSections, () =>
{
    const panels = fresh();
    Detach(panels, ids.effects);
    delete panels.zones.center;
    NormalizeLayout(panels);
    assert.ok(panels.tree.D.includes(ids.effects));
    assert.deepEqual(panels.zones.center, [ids.character, ids.loadout, ids.deck, ids.class, ids.card, ids.item]);
});

test(cases.names.insertClass, () =>
{
    const panels = fresh();
    panels.zones.center = [ids.item, ids.card, ids.loadout, ids.deck];
    delete panels.knownKinds;
    NormalizeLayout(panels);
    assert.deepEqual(
        panels.zones.center,
        [ids.character, ids.item, ids.card, ids.loadout, ids.deck, ids.class],
    );
    panels.zones.center = [ids.card, ids.item];
    delete panels.knownKinds;
    NormalizeLayout(panels);
    assert.deepEqual(panels.zones.center, [ids.character, ids.class, ids.card, ids.item]);
});

test(cases.names.closedSection, () =>
{
    const panels = fresh();
    Detach(panels, ids.loadout);
    NormalizeLayout(panels);
    assert.equal(panels.zones.center.includes(ids.loadout), false);
    const stored = fresh();
    stored.zones.center = [ids.loadout, ids.deck, ids.card, ids.item];
    delete stored.knownKinds;
    NormalizeLayout(stored);
    assert.ok(stored.zones.center.includes(ids.class));
    Detach(stored, ids.class);
    NormalizeLayout(stored);
    assert.equal(stored.zones.center.includes(ids.class), false);
});

test(cases.names.insertCharacter, () =>
{
    const panels = fresh();
    panels.zones.center = [ids.loadout, ids.deck, ids.class, ids.card, ids.item];
    delete panels.knownKinds;
    NormalizeLayout(panels);
    assert.deepEqual(panels.zones.center, [
        ids.character,
        ids.loadout,
        ids.deck,
        ids.class,
        ids.card,
        ids.item,
    ]);
});

test(cases.names.normalizeSizes, () =>
{
    const split = { sizes: [1, sizes.weight] };
    NormalizeSizes(split);
    assert.deepEqual(split.sizes, [sizes.quarter, sizes.threeQuarters]);
});

test(cases.names.pack, () =>
{
    const panels = fresh();
    const stack = PackDock(panels, tokens.right);
    assert.deepEqual(panels.zones.right, [stack]);
    assert.deepEqual(panels.tree[stack], [ids.inspector]);
    assert.equal(panels.dockTitles[stack], StudioText(tokens.dockTitleKey));
    assert.equal(EntryTitle(panels, stack), tokens.rightTitle);
    assert.equal(HomeTarget(panels, stack).zone, tokens.right);
    NormalizeDockStacks(panels);
    assert.deepEqual(panels.zones.right, [ids.inspector]);
    assert.deepEqual(panels.dockTitles, {});
    assert.deepEqual(panels.dockHome, {});
});

test(cases.names.moveDock, () =>
{
    const panels = fresh();
    MoveTo(panels, ids.terminal, { type: tokens.zone, zone: tokens.right });
    MoveTo(panels, tokens.rightDock, { type: tokens.zone, zone: tokens.left });
    assert.deepEqual(panels.zones.left, [ids.inspector, ids.terminal]);
    assert.deepEqual(panels.zones.right, []);
    assert.equal(Object.keys(panels.tree).some((key) => key.startsWith(tokens.dockPrefix)), false);
});

test(cases.names.group, () =>
{
    const panels = fresh();
    assert.equal(JoinTabs(panels, ids.lists, ids.properties), true);
    assert.deepEqual(panels.tree.P, [ids.firstTabs]);
    assert.deepEqual(panels.tree.T1, [ids.properties, ids.lists]);
    assert.equal(panels.tabs.T1, ids.lists);
    assert.equal(JoinTabs(panels, ids.lists, ids.properties), false);
    assert.equal(JoinTabs(panels, ids.properties, ids.properties), false);
    MoveTo(panels, ids.terminal, { type: tokens.tab, node: ids.properties });
    assert.deepEqual(panels.tree.T1, [ids.properties, ids.terminal, ids.lists]);
    JoinTabs(panels, ids.firstTabs, ids.inspector);
    assert.equal(panels.tree.P.includes(ids.firstTabs), false);
});

test(cases.names.reorder, () =>
{
    const panels = fresh();
    MoveTo(panels, ids.git, { type: tokens.zone, zone: tokens.right });
    assert.equal(ReorderEdgeTab(panels, ids.git, ids.inspector, true), true);
    assert.deepEqual(panels.zones.right, [ids.git, ids.inspector]);
    assert.equal(ReorderEdgeTab(panels, ids.git, ids.terminal, true), false);
});

test(cases.names.home, () =>
{
    const panels = fresh();
    assert.deepEqual(HomeTarget(panels, ids.lists), { type: tokens.stack, stack: ids.inspector, slot: sizes.appendSlot });
    assert.deepEqual(HomeTarget(panels, ids.basics), { type: tokens.stack, stack: ids.properties, slot: sizes.appendSlot });
    assert.deepEqual(HomeTarget(panels, ids.terminal), { type: tokens.zone, zone: tokens.bottom });
    assert.deepEqual(HomeTarget(panels, ids.git), { type: tokens.zone, zone: tokens.left });
    assert.deepEqual(HomeTarget(panels, ids.card), { type: tokens.zone, zone: tokens.center });
    assert.deepEqual(HomeTarget(panels, ids.playtest), { type: tokens.well, group: ids.firstWell });
    MoveTo(panels, ids.inspector, { type: tokens.float, rect: { ...RECT } });
    Detach(panels, ids.inspector);
    assert.deepEqual(HomeTarget(panels, ids.lists), { type: tokens.zone, zone: tokens.right });
});

test(cases.names.presets, () =>
{
    assert.deepEqual(PresetLetters(), [tokens.a, tokens.b, tokens.c, tokens.d, tokens.e]);
    PresetLetters().forEach((letter) =>
    {
        assert.equal(PresetLetterOf(PresetPanels(letter)), letter);
    });
    const odd = fresh();
    MoveTo(odd, ids.lists, { type: tokens.zone, zone: tokens.left });
    assert.equal(PresetLetterOf(odd), tokens.f);
});

test(cases.names.roundTrip, () =>
{
    const panels = fresh();
    HidePane(panels, ids.lists);
    SplitBeside(panels, ids.git, ids.terminal, tokens.top);
    JoinTabs(panels, ids.effects, ids.basics);
    MoveTo(panels, ids.playtest, { type: tokens.float, rect: { ...RECT } });
    NormalizeLayout(panels);
    const file = JSON.parse(JSON.stringify(PanelsLayoutJson(panels, { snapPx: sizes.snap }, [tokens.b, tokens.a])));
    const back = ApplyPanelsLayout(file, ZoneFitConfig.zoneFit);
    const { $note, ...saved } = file.panels;
    assert.ok($note);
    assert.deepEqual(back.panels, saved);
    assert.equal(back.zoneFit.snapPx, sizes.snap);
    assert.equal(back.zoneFit.maxShare, ZoneFitConfig.zoneFit.maxShare);
    assert.deepEqual(back.foldedKeys, [tokens.a, tokens.b]);
});

test(cases.names.missingPanels, () =>
{
    const back = ApplyPanelsLayout({}, ZoneFitConfig.zoneFit);
    assert.equal(back.panels, null);
    assert.deepEqual(back.foldedKeys, []);
});

test(cases.names.builtIns, () =>
{
    const layouts = BuiltInLayouts();
    assert.deepEqual(layouts.map((layout) => layout.id), cases.layoutIds);
    layouts.forEach((layout) =>
    {
        assert.ok(layout.name && layout.note);
        const result = ResolveWindowLayout(layout, [tokens.inspectorFold, tokens.firstFold]);
        assertOnlyKnownPanes(result.panels);
        assert.deepEqual(result.foldedKeys, [tokens.firstFold]);
    });
});

test(cases.names.recipe, () =>
{
    const byName = Object.fromEntries(BuiltInLayouts().map((layout) => [layout.name, layout]));
    const editing = ResolveWindowLayout(byName[tokens.cardEditing], []).panels;
    assert.equal(PlacedPanel(editing, ids.terminal), false);
    const coding = ResolveWindowLayout(byName.Coding, []).panels;
    assert.deepEqual(coding.zones.left, [ids.explorer, ids.git]);
    assert.equal(wellTabs(coding).includes(ids.code), true);
    assert.equal(coding.autoHide.bottom, false);
    const playing = ResolveWindowLayout(byName.Playtesting, []);
    assert.equal(playing.gameWhere, tokens.center);
    const wide = ResolveWindowLayout(byName[tokens.wideGallery], []).panels;
    assert.deepEqual(wide.autoHide, { left: true, right: true, bottom: true });
    const panels = fresh();
    assert.equal(ApplyRecipe(panels, { open: [ids.sandbox] }), null);
    assert.deepEqual(panels.zones.bottom, [ids.terminal, ids.output, ids.sandbox]);
});

test(cases.names.savedLayout, () =>
{
    const panels = fresh();
    MoveTo(panels, ids.lists, { type: tokens.zone, zone: tokens.left });
    const entry = SavedLayoutEntry(tokens.layoutName, panels, [tokens.listsFold, tokens.firstFold]);
    assert.deepEqual(entry.folded, [tokens.listsFold]);
    const result = ResolveWindowLayout(entry, [tokens.inspectorFold, tokens.secondFold]);
    assert.deepEqual(result.panels.zones.left, [ids.lists]);
    assert.deepEqual(result.foldedKeys, [tokens.secondFold, tokens.listsFold]);
    const layouts = UpsertSavedLayout([], entry);
    assert.equal(UpsertSavedLayout(layouts, { ...entry, folded: [] }).length, 1);
    assert.deepEqual(DeleteSavedLayout(layouts, tokens.layoutName), []);
});

test(cases.names.fit, () =>
{
    const panels = fresh();
    const fit = ZoneFitConfig.zoneFit;
    assert.equal(ZoneSizeCss(panels, tokens.left, fit, NOT_FOLDED), tokens.collapsed);
    assert.equal(ZoneSizeCss(panels, tokens.right, fit, NOT_FOLDED), tokens.fitWidth);
    assert.equal(ZoneSizeCss(panels, tokens.bottom, fit, NOT_FOLDED), fit.tabStripPx + css.pixels);
    SetAutoHide(panels, tokens.bottom, false);
    assert.equal(ZoneSizeCss(panels, tokens.bottom, fit, NOT_FOLDED), tokens.bottomHeight);
    assert.equal(ZoneSizeCss(panels, tokens.bottom, fit, () => true), fit.foldedHeadPx + css.pixels);
});

const WINDOW_WIDTH = sizes.windowWidth;
const NARROW_WIDTH = sizes.narrowWidth;
const WINDOW_HEIGHT = sizes.windowHeight;
const RIGHT = tokens.right;
const LEFT = tokens.left;
const USER_SIZE = sizes.userSize;
const OVER_MAX_SIZE = sizes.overMax;
const WIDE_DOCK = sizes.wideDock;
const ZONE_FIT = ZoneFitConfig.zoneFit;
const MAX_PERCENT = ZONE_FIT.maxShare * sizes.percent + css.percent;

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
    MoveTo(panels, ids.terminal, {
        type: tokens.zone,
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

test(cases.names.defaultCap, () =>
{
    const fitPercent = ZONE_FIT.sideMaxShare * sizes.percent + css.percent;
    assert.equal(fresh().userSized.right, false);
    const drawn = ZoneSizeCss(fresh(), RIGHT, ZONE_FIT, NOT_FOLDED);
    assert.ok(drawn.includes(css.fittedPrefix + fitPercent), drawn);
});

test(cases.names.dragCap, () =>
{
    const panels = fresh();
    dragSide(panels, RIGHT, USER_SIZE, WINDOW_WIDTH);
    assert.equal(panels.sizes.right, USER_SIZE);
    const drawn = ZoneSizeCss(panels, RIGHT, ZONE_FIT, NOT_FOLDED);
    assert.ok(drawn.startsWith(css.minimum + USER_SIZE + css.pixelSeparator + MAX_PERCENT), drawn);
    const clamp = dragSide(panels, RIGHT, OVER_MAX_SIZE, WINDOW_WIDTH);
    assert.equal(clamp.size, WINDOW_WIDTH * ZONE_FIT.maxShare);
});

test(cases.names.oldLayout, () =>
{
    const old = DefaultPanels();
    delete old.userSized;
    const loaded = NormalizeLayout(old);
    assert.equal(loaded.userSized.right, false);
    const fitPercent = ZONE_FIT.sideMaxShare * sizes.percent + css.percent;
    const drawn = ZoneSizeCss(loaded, RIGHT, ZONE_FIT, NOT_FOLDED);
    assert.ok(drawn.includes(css.fittedPrefix + fitPercent), drawn);
});

test(cases.names.clearDragFlag, () =>
{
    const panels = fresh();
    dragSide(panels, RIGHT, USER_SIZE, WINDOW_WIDTH);
    assert.equal(panels.userSized.right, true);
    dragSide(panels, RIGHT, ZONE_FIT.sideSnaps[0], WINDOW_WIDTH);
    assert.equal(panels.userSized.right, false);
});

test(cases.names.minimumCenter, () =>
{
    const panels = fresh();
    MoveTo(panels, ids.terminal, {
        type: tokens.zone,
        zone: LEFT,
    });
    dragSide(panels, RIGHT, WIDE_DOCK, WINDOW_WIDTH);
    const left = dragSide(panels, LEFT, WIDE_DOCK, WINDOW_WIDTH);
    const rightPx = panels.sizes.right;
    const centrePx = WINDOW_WIDTH - rightPx - left.size;
    assert.ok(centrePx >= WINDOW_WIDTH * ZONE_FIT.minCenterShare - 1, tokens.centerLabel + centrePx);
});

const CSS_PERCENT = /(\d+(?:\.\d+)?)%/g;
const CSS_PIXELS = /(\d+(?:\.\d+)?)px/g;

// Evaluates the min/max/calc CSS the docks are drawn with at a body width.
function drawnPx(style, width)
{
    const expression = style
        .replace(CSS_PERCENT, (match, value) => css.open + value + css.times + width + css.dividePercent)
        .replace(CSS_PIXELS, tokens.numberCapture)
        .replace(/min\(/g, tokens.mathMin)
        .replace(/max\(/g, tokens.mathMax)
        .replace(/calc\(/g, tokens.open);
    return Function(css.evaluate + expression)();
}

function drawnDock(panels, zone, width)
{
    return drawnPx(ZoneSizeCss(panels, zone, ZONE_FIT, NOT_FOLDED), width);
}

test(cases.names.fairShare, () =>
{
    const panels = bothDocks(USER_SIZE, USER_SIZE);
    const keepPx = NARROW_WIDTH * (1 - ZONE_FIT.minCenterShare);
    assert.equal(drawnDock(panels, LEFT, NARROW_WIDTH), keepPx / sizes.pair);
    assert.equal(drawnDock(panels, RIGHT, NARROW_WIDTH), keepPx / sizes.pair);
    const wide = drawnDock(panels, RIGHT, WINDOW_WIDTH);
    assert.equal(wide, drawnDock(panels, LEFT, WINDOW_WIDTH));
    assert.ok(wide * sizes.pair <= WINDOW_WIDTH * (1 - ZONE_FIT.minCenterShare));
});

test(cases.names.fitBoth, () =>
{
    const panels = bothDocks(USER_SIZE, USER_SIZE);
    assert.equal(drawnDock(panels, RIGHT, WINDOW_WIDTH * sizes.pair), USER_SIZE);
});

test(cases.names.strip, () =>
{
    const panels = bothDocks(USER_SIZE, WIDE_DOCK);
    SetAutoHide(panels, LEFT, true);
    const drag = SnapZoneSize(RIGHT, OVER_MAX_SIZE, boxOf(WINDOW_WIDTH), ZONE_FIT, panels);
    panels.sizes.right = drag.size;
    assert.equal(drawnDock(panels, RIGHT, WINDOW_WIDTH), drag.size);
    assert.equal(drag.size, WINDOW_WIDTH * ZONE_FIT.maxShare);
});

test(cases.names.splitter, () =>
{
    const panels = bothDocks(USER_SIZE, USER_SIZE);
    const keepPx = NARROW_WIDTH * (1 - ZONE_FIT.minCenterShare);
    const grabbed = keepPx / sizes.pair;
    const snap = dragSide(panels, RIGHT, grabbed + 1, NARROW_WIDTH);
    assert.equal(snap.size, grabbed + 1);
    assert.equal(drawnDock(panels, RIGHT, NARROW_WIDTH), grabbed + 1);
    assert.equal(drawnDock(panels, LEFT, NARROW_WIDTH), grabbed - 1);
});

test(cases.names.dragRefit, () =>
{
    const panels = bothDocks(USER_SIZE, USER_SIZE);
    const fitted = NARROW_WIDTH * ZONE_FIT.sideMaxShare;
    const roomPx = NARROW_WIDTH * (1 - ZONE_FIT.minCenterShare);
    dragSide(panels, RIGHT, roomPx - ZONE_FIT.minSidePx, NARROW_WIDTH);
    assert.ok(panels.sizes.left <= fitted);
    assert.equal(panels.userSized.right, true);
    assert.equal(panels.userSized.left, false);
});

const LEFT_VAR = tokens.leftVariable;
const SQUEEZE_WIDTH = sizes.squeezeWidth;
const FITS_WIDTH = sizes.fitsWidth;
const COLLAPSE_WIDTH = sizes.percent;

function previewVars(panels, rawSize, width = NARROW_WIDTH)
{
    const vars = {};
    const body = { style: { setProperty: (name, value) => { vars[name] = value; } } };
    const snap = SnapZoneSize(RIGHT, rawSize, boxOf(width), ZONE_FIT, panels);
    PreviewDockSizes(body, RIGHT, snap, panels, ZONE_FIT);
    return vars;
}

test(cases.names.refitPreview, () =>
{
    const panels = fresh();
    MoveTo(panels, ids.terminal, { type: tokens.zone, zone: LEFT });
    const fittedPx = NARROW_WIDTH * ZONE_FIT.sideMaxShare;
    const squeezed = previewVars(panels, SQUEEZE_WIDTH)[LEFT_VAR];
    assert.equal(drawnPx(squeezed, NARROW_WIDTH), ZONE_FIT.minSidePx);
    assert.equal(drawnPx(previewVars(panels, FITS_WIDTH)[LEFT_VAR], NARROW_WIDTH), fittedPx);
    assert.equal(drawnPx(previewVars(panels, COLLAPSE_WIDTH)[LEFT_VAR], NARROW_WIDTH), fittedPx);
});

test(cases.names.contentWidth, () =>
{
    const panels = bothDocks(USER_SIZE, USER_SIZE);
    MoveTo(panels, ids.output, { type: tokens.zone, zone: LEFT });
    HidePane(panels, ids.output);
    const before = drawnDock(panels, LEFT, NARROW_WIDTH);
    assert.equal(before, drawnDock(panels, RIGHT, NARROW_WIDTH));
    const snap = dragSide(panels, RIGHT, FITS_WIDTH, NARROW_WIDTH);
    assert.equal(snap.size, FITS_WIDTH);
    assert.equal(drawnDock(panels, LEFT, NARROW_WIDTH), before);
});

test(cases.names.releasePreview, () =>
{
    const panels = bothDocks(USER_SIZE, USER_SIZE);
    const preview = previewVars(panels, FITS_WIDTH, WINDOW_WIDTH)[LEFT_VAR];
    const snap = dragSide(panels, RIGHT, FITS_WIDTH, WINDOW_WIDTH);
    assert.equal(snap.size, FITS_WIDTH);
    assert.equal(drawnPx(preview, WINDOW_WIDTH), drawnDock(panels, LEFT, WINDOW_WIDTH));
    assert.equal(drawnDock(panels, LEFT, WINDOW_WIDTH), USER_SIZE);
});

test(cases.names.snapShare, () =>
{
    const panels = bothDocks(USER_SIZE, USER_SIZE);
    MoveTo(panels, ids.output, { type: tokens.zone, zone: LEFT });
    HidePane(panels, ids.output);
    const snap = dragSide(panels, RIGHT, ZONE_FIT.sideSnaps[sizes.snapIndex], NARROW_WIDTH);
    assert.equal(snap.size, ZONE_FIT.sideSnaps[sizes.snapIndex]);
    assert.equal(panels.userSized.left, true);
    const room = NARROW_WIDTH * (1 - ZONE_FIT.minCenterShare);
    assert.equal(drawnDock(panels, LEFT, NARROW_WIDTH), room - snap.size);
});

test(cases.names.dragEdge, () =>
{
    const box = { width: sizes.windowWidth, height: sizes.windowHeight };
    const fit = ZoneFitConfig.zoneFit;
    const snapped = SnapZoneSize(tokens.left, sizes.midpoint, box, fit);
    assert.deepEqual([snapped.size, snapped.snapped, snapped.collapse], [sizes.snapped, true, false]);
    assert.equal(SnapZoneSize(tokens.left, sizes.percent, box, fit).collapse, true);
    assert.equal(SnapZoneSize(tokens.left, sizes.freeDrag, box, fit).size, sizes.freeDrag);
    assert.equal(SnapZoneSize(tokens.left, sizes.overMax, box, fit).size, box.width * fit.maxShare);
    const bottom = SnapZoneSize(tokens.bottom, sizes.bottomDrag, box, fit);
    assert.equal(StoredZoneSize(tokens.bottom, bottom), sizes.bottomShare);
    assert.equal(StoredZoneSize(tokens.left, snapped), sizes.snapped);
});

test(cases.names.stackShare, () =>
{
    assert.deepEqual(SnapShare(sizes.midpoint, 0, sizes.stackHeight), { share: sizes.half, snapped: true });
    assert.equal(SnapShare(sizes.nearEdge, 0, sizes.stackHeight).snapped, false);
    assert.ok(SnapShare(sizes.nearEdge, 0, sizes.stackHeight).share >= sizes.minimumHeight / sizes.stackHeight);
    const panels = fresh();
    SetStackShare(panels, ids.properties, ids.lists, sizes.quarter, sizes.pair);
    assert.deepEqual([panels.flex.D, panels.flex.F], [sizes.half, sizes.largeFlex]);
});

test(cases.names.changeEvents, () =>
{
    store.ResetPanelsStore();
    const topics = [];
    const stop = store.Subscribe((topic) => topics.push(topic));
    store.MutatePanels((panels) => MoveTo(panels, ids.lists, { type: tokens.float, rect: { ...RECT } }));
    store.SetFloatMax(ids.lists);
    store.MutatePanels((panels) => MoveTo(panels, ids.lists, HomeTarget(panels, ids.lists)));
    assert.deepEqual(store.GetLastFloat(ids.lists), RECT);
    assert.equal(store.GetFloatMax(), null);
    assert.deepEqual(store.GetPanels().tree.P, [ids.properties, ids.lists]);
    assert.deepEqual(topics, [tokens.panels, tokens.ui, tokens.panels]);
    stop();
    store.SetFolded(tokens.inspectorFold, true);
    assert.equal(store.IsFolded(tokens.inspectorFold), true);
    assert.equal(topics.length, sizes.changeCount);
    store.ClearFoldedWithPrefix(tokens.nodePrefix);
    assert.deepEqual(store.GetFoldedKeys(), []);
    store.ResetPanelsStore();
});

test(cases.names.snapshot, () =>
{
    store.ResetPanelsStore();
    const snapshot = store.SnapshotPanels();
    store.MutatePanels((panels) => MoveTo(panels, ids.lists, { type: tokens.zone, zone: tokens.left }));
    assert.deepEqual(snapshot.zones.left, []);
    store.ResetPanels();
    assert.deepEqual(store.GetPanels().zones.left, []);
    assert.deepEqual(store.GetZoneFit(), ZoneFitConfig.zoneFit);
});

test(cases.names.titles, () =>
{
    const featureIds = new Set(features.features.map((feature) => feature.id));
    panes.panes.forEach((pane) =>
    {
        const title = StudioText(tokens.titlePrefix + pane.id);
        assert.notEqual(title, tokens.titlePrefix + pane.id);
        assert.ok(pane.feature === null || featureIds.has(pane.feature), pane.id);
    });
});

test(cases.names.hidden, () =>
{
    const hidden = panes.panes.filter((pane) => pane.hidden).map((pane) => pane.id).sort();
    assert.deepEqual(hidden, [ids.hiddenM, ids.hiddenO, ids.hiddenR, ids.sandbox]);
});

test(cases.names.moduleSize, () =>
{
    const files = readdirSync(PANELS_DIR).filter((name) => name.endsWith(tokens.moduleExtension));
    const long = files
        .map((name) => [name, readFileSync(PANELS_DIR + name, tokens.utf8).split(tokens.newline).length])
        .filter(([, lines]) => lines > MAX_LINES);
    assert.deepEqual(long, []);
});
