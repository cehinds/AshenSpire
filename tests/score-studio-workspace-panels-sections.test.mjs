// Sections inside panes and split panes: order, fold keys, tear-off records and sizing maths
// (docs/design/studio-mockup-port.md, task 2.5). The pure model first, then the DOM behaviour.
import test from 'node:test';
import assert from 'node:assert/strict';
import sections from '../tools/score-studio/studio/workspace/config/sections.json' with { type: 'json' };
import partitions from '../tools/score-studio/studio/workspace/config/partitions.json' with { type: 'json' };
import { StudioText } from '../tools/score-studio/studioText.js';
import { DefaultPanels } from '../tools/score-studio/studio/workspace/panels/panelsLayoutsModel.js';
import { Detach } from '../tools/score-studio/studio/workspace/panels/panelsModel.js';
import { NormalizeLayout } from '../tools/score-studio/studio/workspace/panels/panelsNormalize.js';
import { PlacedPanel } from '../tools/score-studio/studio/workspace/panels/panelsQueries.js';
import { PaneTitle } from '../tools/score-studio/studio/workspace/panels/panelsTitles.js';
import {
    BesideTarget,
    CanTearOff,
    EnsurePartPane,
    EnsureSectionPane,
    GetSectionHeight,
    GetSectionOrder,
    IsPartTorn,
    IsTornOff,
    MoveEntry,
    OrderKey,
    RankNames,
    ResetSectionsUi,
    RestoreSectionsUi,
    SectionName,
    SectionPaneFor,
    SetPartSize,
    SetSectionHeight,
    SetSectionOrder,
    SizeSection,
    SnapshotSectionsUi,
    TearOffSection,
} from '../tools/score-studio/studio/workspace/panels/panelsSectionsModel.js';
import {
    ClampPartWidth,
    DraggedWidth,
    PartOf,
    PartSizeKey,
    PartTemplate,
    PartWidth,
    PartitionOf,
    ResizedSide,
} from '../tools/score-studio/studio/workspace/panels/panelsPartitionsModel.js';

const HOST = 'D';
const SECTION_NAME = 'Effects';
const OTHER_NAME = 'Tags';
const NAMES = ['Basics', SECTION_NAME, OTHER_NAME];
const FLOAT_CHOICE = sections.tearOff.choices.float;
const BESIDE_CHOICE = sections.tearOff.choices.beside;
const ASSET_HOST = 'S';

function freshPanels()
{
    ResetSectionsUi();
    return DefaultPanels();
}

test('a section name drops its trailing count', () =>
{
    assert.equal(SectionName('Effects (3)'), 'Effects');
    assert.equal(SectionName('Effects (3) '), 'Effects');
    assert.equal(SectionName('Card (text)'), 'Card (text)');
});

test('the order key does not depend on the order shown', () =>
{
    assert.equal(OrderKey(HOST, NAMES), OrderKey(HOST, [...NAMES].reverse()));
    assert.notEqual(OrderKey(HOST, NAMES), OrderKey(HOST, ['Basics', SECTION_NAME]));
});

test('ranking follows the saved order and puts unknown names last', () =>
{
    const order = [OTHER_NAME, 'Basics'];
    assert.deepEqual(RankNames(NAMES, order), [OTHER_NAME, 'Basics', SECTION_NAME]);
    assert.deepEqual(RankNames(NAMES, undefined), NAMES);
});

test('moving a name uses the drop slot, which counts the moved one', () =>
{
    assert.deepEqual(MoveEntry(NAMES, 0, 3), [SECTION_NAME, OTHER_NAME, 'Basics']);
    assert.deepEqual(MoveEntry(NAMES, 2, 0), [OTHER_NAME, 'Basics', SECTION_NAME]);
    assert.deepEqual(MoveEntry(NAMES, 1, 2), NAMES);
});

test('section order persists through a snapshot and restores', () =>
{
    ResetSectionsUi();
    const key = OrderKey(HOST, NAMES);
    SetSectionOrder(key, MoveEntry(NAMES, 0, 3));
    SetSectionHeight(HOST, 200);
    SetPartSize(PartSizeKey(ASSET_HOST, partitions.hosts[ASSET_HOST].parts[0]), 250);
    const saved = JSON.parse(JSON.stringify(SnapshotSectionsUi()));
    ResetSectionsUi();
    assert.equal(GetSectionOrder(key), undefined);
    RestoreSectionsUi(saved);
    assert.deepEqual(GetSectionOrder(key), [SECTION_NAME, OTHER_NAME, 'Basics']);
    assert.equal(GetSectionHeight(HOST), 200);
    RestoreSectionsUi(undefined);
    assert.equal(GetSectionHeight(HOST), undefined);
});

test('a dragged card section snaps to its content and never gets thinner than the minimum', () =>
{
    const natural = 120;
    const near = SizeSection(natural + sections.size.snapPx, natural);
    assert.equal(near.fits, true);
    assert.equal(near.height, natural);
    assert.equal(near.stored, undefined);
    const far = SizeSection(natural + sections.size.snapPx + 1, natural);
    assert.equal(far.fits, false);
    assert.equal(far.stored, natural + sections.size.snapPx + 1);
    const thin = SizeSection(1, 500);
    assert.equal(thin.height, sections.size.minPx);
});

test('fold keys keep the mockup shapes', () =>
{
    assert.equal(sections.foldKeys.sub + HOST + sections.foldKeys.separator + SECTION_NAME,
        'sub:D:Effects');
    assert.equal(sections.foldKeys.props + 'E3', 'props:E3');
});

test('tearing a section off makes a SEC pane in the store and places it', () =>
{
    const panels = freshPanels();
    const id = TearOffSection(panels, { host: HOST, name: SECTION_NAME }, FLOAT_CHOICE);
    assert.match(id, /^SEC\d+$/);
    assert.deepEqual(panels.sectionPanes[id].host, HOST);
    assert.equal(panels.sectionPanes[id].name, SECTION_NAME);
    assert.ok(panels.floats[id]);
    assert.equal(PaneTitle(panels, id), SECTION_NAME);
    assert.equal(IsTornOff(panels, HOST, SECTION_NAME), true);
    assert.equal(IsTornOff(panels, HOST, OTHER_NAME), false);
});

test('tearing the same section off again finds its pane', () =>
{
    const panels = freshPanels();
    const first = TearOffSection(panels, { host: HOST, name: SECTION_NAME }, FLOAT_CHOICE);
    assert.equal(EnsureSectionPane(panels, HOST, SECTION_NAME), first);
    assert.equal(SectionPaneFor(panels, HOST, SECTION_NAME), first);
    const second = EnsureSectionPane(panels, HOST, OTHER_NAME);
    assert.notEqual(second, first);
});

test('closing the torn-off pane returns the section to its host', () =>
{
    const panels = freshPanels();
    const id = TearOffSection(panels, { host: HOST, name: SECTION_NAME }, FLOAT_CHOICE);
    Detach(panels, id);
    NormalizeLayout(panels);
    assert.equal(panels.sectionPanes[id], undefined);
    assert.equal(IsTornOff(panels, HOST, SECTION_NAME), false);
});

test('a record whose host shows another view is a different section pane', () =>
{
    const panels = freshPanels();
    const view = { gitTab: 'branches' };
    const id = TearOffSection(panels, { host: HOST, name: SECTION_NAME }, FLOAT_CHOICE, view);
    assert.equal(IsTornOff(panels, HOST, SECTION_NAME, view), true);
    assert.equal(IsTornOff(panels, HOST, SECTION_NAME, { gitTab: 'history' }), false);
    assert.equal(SectionPaneFor(panels, HOST, SECTION_NAME, view), id);
});

test('opening beside splits the host when it is docked and floats beside it otherwise', () =>
{
    const panels = freshPanels();
    const docked = EnsureSectionPane(panels, HOST, SECTION_NAME);
    const beside = BesideTarget(panels, docked, HOST);
    assert.equal(beside.type, 'split');
    assert.equal(beside.side, sections.tearOff.besideSide);
    panels.floats[HOST] = { x: 10, y: 20, w: 300, h: 200 };
    Detach(panels, HOST);
    panels.floats[HOST] = { x: 10, y: 20, w: 300, h: 200 };
    const floated = BesideTarget(panels, docked, HOST);
    assert.equal(floated.type, 'float');
    assert.equal(floated.rect.x, 10 + 300 + sections.tearOff.floatBesideGapPx);
});

test('opening beside places a docked host and its section pane side by side', () =>
{
    const panels = freshPanels();
    const id = TearOffSection(panels, { host: HOST, name: SECTION_NAME }, BESIDE_CHOICE);
    assert.equal(PlacedPanel(panels, id), true);
    assert.equal(PlacedPanel(panels, HOST), true);
});

test('some panes never give a section up, nor does a torn-off pane', () =>
{
    const panels = freshPanels();
    sections.tearOff.skipHosts.forEach((host) => assert.equal(CanTearOff(panels, host), false));
    assert.equal(CanTearOff(panels, ''), false);
    assert.equal(CanTearOff(panels, HOST), true);
    const id = TearOffSection(panels, { host: HOST, name: SECTION_NAME }, FLOAT_CHOICE);
    assert.equal(CanTearOff(panels, id), false);
});

test('a part tears off whole and comes back when its pane closes', () =>
{
    const panels = freshPanels();
    const part = PartOf(ASSET_HOST, 'S2');
    const id = TearOffSection(panels, { host: ASSET_HOST, part }, FLOAT_CHOICE);
    assert.equal(panels.sectionPanes[id].part, 'S2');
    assert.equal(panels.sectionPanes[id].name, part.name);
    assert.equal(IsPartTorn(panels, ASSET_HOST, 'S2'), true);
    assert.equal(IsPartTorn(panels, ASSET_HOST, 'S3'), false);
    assert.equal(EnsurePartPane(panels, ASSET_HOST, part), id);
    Detach(panels, id);
    NormalizeLayout(panels);
    assert.equal(IsPartTorn(panels, ASSET_HOST, 'S2'), false);
});

test('partition widths start at their size and take a dragged width', () =>
{
    ResetSectionsUi();
    const list = PartOf(ASSET_HOST, 'S2');
    const editor = PartOf(ASSET_HOST, 'S3');
    const library = PartOf(ASSET_HOST, 'S4');
    assert.equal(PartWidth(ASSET_HOST, list), list.size);
    assert.equal(PartTemplate(ASSET_HOST, [list, editor, library]),
        `${list.size}px ${partitions.growWidth} ${library.size}px`);
    SetPartSize(PartSizeKey(ASSET_HOST, list), 200);
    assert.equal(PartWidth(ASSET_HOST, list), 200);
    assert.equal(PartTemplate(ASSET_HOST, [list, library]), `200px ${library.size}px`);
});

test('a dragged part width holds to its limits', () =>
{
    const list = PartOf(ASSET_HOST, 'S2');
    assert.equal(ClampPartWidth(list, 10), list.min);
    assert.equal(ClampPartWidth(list, 9999), list.max);
    assert.equal(ClampPartWidth(list, 200.4), 200);
});

test('a border drag resizes the fixed neighbour, not the growing one', () =>
{
    const list = PartOf(ASSET_HOST, 'S2');
    const editor = PartOf(ASSET_HOST, 'S3');
    const library = PartOf(ASSET_HOST, 'S4');
    assert.equal(ResizedSide(list, editor), list);
    assert.equal(ResizedSide(editor, library), library);
});

test('the pointer gives a width from the left edge, or from the right one', () =>
{
    const box = { left: 100, right: 400 };
    assert.equal(DraggedWidth(250, box, true, 1), 150);
    assert.equal(DraggedWidth(250, box, false, 1), 150);
    assert.equal(DraggedWidth(300, box, true, 2), 100);
    assert.equal(PartitionOf('Z'), null);
});

test('the section words resolve', () =>
{
    const { textPrefix, textKeys } = sections;
    Object.values(textKeys).forEach((key) =>
    {
        const full = textPrefix + key;
        assert.notEqual(StudioText(full), full);
    });
    sections.tearOff.targets.forEach((target) =>
    {
        [target.labelKey, target.tipKey].forEach((key) =>
        {
            assert.notEqual(StudioText(textPrefix + key), textPrefix + key);
        });
    });
    Object.values(partitions.textKeys).forEach((key) =>
    {
        const full = partitions.textPrefix + key;
        assert.notEqual(StudioText(full), full);
    });
});
