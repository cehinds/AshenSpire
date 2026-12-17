// Sections inside panes and split panes: order, fold keys, tear-off records and sizing maths
// (docs/design/studio-mockup-port.md, task 2.5). The pure model first, then the DOM behaviour.
import test from 'node:test';
import assert from 'node:assert/strict';
import sections from '../tools/score-studio/studio/workspace/config/sections.json' with { type: 'json' };
import partitions from '../tools/score-studio/studio/workspace/config/partitions.json' with { type: 'json' };
import { StudioText } from '../tools/score-studio/studioText.js';
import { installDom, rewardDom } from './helpers/dom.mjs';
import {
    GetPanels,
    IsFolded,
    MutatePanels,
    ResetPanelsStore,
} from '../tools/score-studio/studio/workspace/panels/panelsStore.js';
import { PanelsHooks, RunPanelsHook } from '../tools/score-studio/studio/workspace/panels/panelsHooks.js';
import {
    BindSections,
    ConfigureSections,
    InstallPanelsSections,
    RegisterHostRenderer,
    SubFoldKey,
} from '../tools/score-studio/studio/workspace/panels/panelsSections.js';
import { DropSection, NameOf } from '../tools/score-studio/studio/workspace/panels/panelsSectionsDom.js';
import {
    FillSectionPane,
    TearOffNow,
} from '../tools/score-studio/studio/workspace/panels/panelsSectionsTearOff.js';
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

// ---- The DOM behaviour: binding a pane's section labels ----

const BODY_PANE = 'D';
const LABEL_CLASS = 'section-label';
const ITEM_CLASS = 'row';
const SUB_LABEL_CLASS = sections.classes.subLabel;
const BOUND_KEY = sections.attributes.bound;

function installSectionsDom()
{
    const dom = rewardDom();
    const proto = Object.getPrototypeOf(dom.document.createElement('div'));
    Object.defineProperty(proto, 'parentElement', {
        configurable: true,
        get()
        {
            return this.parentNode;
        },
    });
    const restore = installDom(dom);
    ResetPanelsStore();
    ResetSectionsUi();
    ConfigureSections({
        viewOf: () => ({}),
        renderHost: () => null,
        onChange: () => undefined,
    });
    const removeHandlers = InstallPanelsSections();
    return {
        dom,
        restore: () =>
        {
            removeHandlers();
            restore();
        },
    };
}

function section(dom, name)
{
    const label = dom.document.createElement('div');
    label.className = LABEL_CLASS;
    label.textContent = name;
    const item = dom.document.createElement('div');
    item.className = ITEM_CLASS;
    item.textContent = `${name} body`;
    return [label, item];
}

function paneBody(dom, names)
{
    const body = dom.document.createElement('div');
    body.className = 'node-body';
    names.forEach((name) => body.append(...section(dom, name)));
    return body;
}

function labelNames(body)
{
    return body.children
        .filter((child) => child.classList.contains(LABEL_CLASS))
        .map((child) => child.textContent);
}

function withSectionsDom(run)
{
    const { dom, restore } = installSectionsDom();
    try
    {
        run(dom);
    }
    finally
    {
        restore();
    }
}

function click(dom, node)
{
    node.dispatchEvent(new dom.Event('click', { bubbles: true }));
}

test('binding makes a label fold its section and remember it in the store', () =>
{
    withSectionsDom((dom) =>
    {
        const body = paneBody(dom, NAMES);
        BindSections(body, BODY_PANE);
        const label = body.children[2];
        const item = body.children[3];
        assert.equal(label.classList.contains(SUB_LABEL_CLASS), true);
        assert.equal(label.dataset[BOUND_KEY], sections.flag);
        click(dom, label);
        assert.equal(IsFolded(SubFoldKey(BODY_PANE, SECTION_NAME)), true);
        assert.equal(item.hidden, true);
        click(dom, label);
        assert.equal(IsFolded(SubFoldKey(BODY_PANE, SECTION_NAME)), false);
        assert.equal(item.hidden, false);
    });
});

test('a bound label is skipped when the pane binds again', () =>
{
    withSectionsDom((dom) =>
    {
        const body = paneBody(dom, NAMES);
        BindSections(body, BODY_PANE);
        const label = body.children[0];
        const listeners = label.listeners.get('click').length;
        BindSections(body, BODY_PANE);
        assert.equal(label.listeners.get('click').length, listeners);
    });
});

test('dropping a section keeps its order for the pane and a redraw restores it', () =>
{
    withSectionsDom((dom) =>
    {
        const body = paneBody(dom, NAMES);
        BindSections(body, BODY_PANE);
        DropSection(body.children[4], body, 0);
        assert.deepEqual(labelNames(body), [OTHER_NAME, 'Basics', SECTION_NAME]);
        assert.equal(body.children[1].textContent, `${OTHER_NAME} body`);
        const redrawn = paneBody(dom, NAMES);
        BindSections(redrawn, BODY_PANE);
        assert.deepEqual(labelNames(redrawn), [OTHER_NAME, 'Basics', SECTION_NAME]);
        const snapshot = JSON.parse(JSON.stringify(SnapshotSectionsUi()));
        ResetSectionsUi();
        RestoreSectionsUi(snapshot);
        const restored = paneBody(dom, NAMES);
        BindSections(restored, BODY_PANE);
        assert.deepEqual(labelNames(restored), [OTHER_NAME, 'Basics', SECTION_NAME]);
    });
});

test('another pane with the same sections keeps its own order', () =>
{
    withSectionsDom((dom) =>
    {
        const body = paneBody(dom, NAMES);
        BindSections(body, BODY_PANE);
        DropSection(body.children[4], body, 0);
        const other = paneBody(dom, NAMES);
        BindSections(other, 'P');
        assert.deepEqual(labelNames(other), NAMES);
    });
});

test('a torn-off section leaves its pane and returns when its pane closes', () =>
{
    withSectionsDom((dom) =>
    {
        const id = TearOffNow({ host: BODY_PANE, name: SECTION_NAME }, FLOAT_CHOICE);
        assert.equal(GetPanels().sectionPanes[id].name, SECTION_NAME);
        const body = paneBody(dom, NAMES);
        BindSections(body, BODY_PANE);
        assert.deepEqual(labelNames(body), ['Basics', OTHER_NAME]);
        MutatePanels((panels) =>
        {
            Detach(panels, id);
            NormalizeLayout(panels);
        });
        const again = paneBody(dom, NAMES);
        BindSections(again, BODY_PANE);
        assert.deepEqual(labelNames(again), NAMES);
    });
});

test('the paneBodyDrawn hook binds, and fills a torn-off pane from its first pane', () =>
{
    withSectionsDom((dom) =>
    {
        const id = TearOffNow({ host: BODY_PANE, name: SECTION_NAME }, FLOAT_CHOICE);
        const hostBody = paneBody(dom, NAMES);
        ConfigureSections({ renderHost: () => hostBody });
        const body = dom.document.createElement('div');
        RunPanelsHook(PanelsHooks.paneBodyDrawn, body, id);
        assert.equal(body.classList.contains(sections.classes.paneBody), true);
        const wrap = body.children[0];
        assert.equal(wrap.children[0].textContent, SECTION_NAME);
        assert.equal(wrap.children[0].classList.contains(SUB_LABEL_CLASS), true);
    });
});

test('a torn-off pane whose section is not showing says so', () =>
{
    withSectionsDom((dom) =>
    {
        const id = TearOffNow({ host: BODY_PANE, name: 'Missing' }, FLOAT_CHOICE);
        ConfigureSections({ renderHost: () => paneBody(dom, NAMES) });
        const body = dom.document.createElement('div');
        FillSectionPane(body, id);
        const note = body.children[0];
        assert.equal(note.className, sections.classes.empty);
        assert.match(note.textContent, /Missing/);
    });
});

test('a host that registered its own renderer fills the pane, one with none says so', () =>
{
    withSectionsDom((dom) =>
    {
        const id = TearOffNow({ host: BODY_PANE, name: SECTION_NAME }, FLOAT_CHOICE);
        const remove = RegisterHostRenderer(BODY_PANE, () => paneBody(dom, NAMES));
        const body = dom.document.createElement('div');
        FillSectionPane(body, id);
        assert.equal(body.children[0].children[0].textContent, SECTION_NAME);
        remove();
        const empty = dom.document.createElement('div');
        FillSectionPane(empty, id);
        assert.equal(empty.children[0].className, sections.classes.empty);
    });
});

test('a label that declares its name keeps it when its chrome adds text', () =>
{
    withSectionsDom((dom) =>
    {
        const label = dom.document.createElement('div');
        label.dataset[sections.attributes.nameData] = SECTION_NAME;
        label.textContent = `${SECTION_NAME}Undo`;
        assert.equal(NameOf(label), SECTION_NAME);
    });
});

test('the install removes its handlers again', () =>
{
    const { dom, restore } = installSectionsDom();
    try
    {
        const body = paneBody(dom, NAMES);
        RunPanelsHook(PanelsHooks.paneBodyDrawn, body, BODY_PANE);
        assert.equal(body.children[0].dataset[BOUND_KEY], sections.flag);
    }
    finally
    {
        restore();
    }
    const later = installDom(rewardDom());
    try
    {
        const body = paneBody({ document }, NAMES);
        RunPanelsHook(PanelsHooks.paneBodyDrawn, body, BODY_PANE);
        assert.equal(body.children[0].dataset[BOUND_KEY], undefined);
    }
    finally
    {
        later();
    }
});
