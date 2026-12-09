// Row B and the status bar of the workspace page (docs/design/studio-mockup-port.md, 3.3, 3.8):
// the shared gallery filter state and the status items' view-models.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ApplyFilter,
    DisplayOf,
    FilteredEntries,
    GalleryFilterState,
    KindCounts,
    MakeFilter,
    ResetGalleryFilterState,
    SetClassVocabulary,
    SetDisplay,
    SetEntriesSource,
    SetFilterQuery,
    SetGrouped,
    SubscribeGalleryFilter,
    ViewKey,
} from '../tools/score-studio/studio/workspace/gallery/galleryFilterState.js';
import { NormalizeDisplay } from '../tools/score-studio/studio/workspace/gallery/galleryViews.js';
import rowB from '../tools/score-studio/studio/workspace/config/rowBConfig.js';

const CLASS_NAMES = ['Starseer', 'Reaver', 'Classless'];
const ROWS = [
    { kind: 'deck', name: 'Starlist', cls: 'Starseer', cp: 0 },
    { kind: 'card', name: 'Comet Lance', cls: 'Starseer', cp: 24, shifted: false },
    { kind: 'card', name: 'Astral Bolt', cls: 'Starseer', cp: 18 },
    { kind: 'card', name: 'Rending Cut', cls: 'Reaver', cp: 19, rank: '1' },
    { kind: 'item', name: 'Vigil Plate', cls: 'Reaver', cp: 0 },
    { kind: 'card', name: 'Ward', cls: 'Classless', cp: 12, rank: '2', shifted: true },
];

function freshFilter()
{
    return MakeFilter(rowB.filter.kinds, rowB.filter.shown, CLASS_NAMES);
}

function namesOf(rows)
{
    return rows.map(row => row.name);
}

function startingRows()
{
    return ROWS.filter(row => rowB.filter.shown.includes(row.kind));
}

test('the starting filter shows the configured types in the mockup type order', () =>
{
    const filter = freshFilter();
    assert.deepEqual(filter.order, ['character', 'loadout', 'deck', 'class', 'card', 'item']);
    const names = namesOf(ApplyFilter(filter, ROWS, ''));
    assert.deepEqual(names, namesOf(startingRows()));
});

test('search narrows by name, ignoring case and spaces around it', () =>
{
    const rows = ApplyFilter(freshFilter(), ROWS, '  LANCE ');
    assert.deepEqual(namesOf(rows), ['Comet Lance']);
});

test('unticking a class and a type removes their rows', () =>
{
    const filter = freshFilter();
    filter.classes.delete('Reaver');
    filter.shown.delete('deck');
    assert.deepEqual(namesOf(ApplyFilter(filter, ROWS, '')), ['Comet Lance', 'Astral Bolt', 'Ward']);
});

test('sorting by name, class, combat power and type, and descending', () =>
{
    const filter = freshFilter();
    filter.sort = 'name';
    assert.equal(namesOf(ApplyFilter(filter, ROWS, ''))[0], 'Astral Bolt');
    filter.sort = 'cp';
    assert.equal(namesOf(ApplyFilter(filter, ROWS, ''))[0], 'Starlist');
    filter.descending = true;
    assert.equal(namesOf(ApplyFilter(filter, ROWS, ''))[0], 'Comet Lance');
    filter.descending = false;
    filter.sort = 'class';
    assert.equal(namesOf(ApplyFilter(filter, ROWS, ''))[0], 'Ward');
    filter.sort = 'kind';
    filter.order = ['card', 'deck', 'loadout', 'item'];
    assert.equal(ApplyFilter(filter, ROWS, '')[0].kind, 'card');
});

test('the input rows are never reordered', () =>
{
    const before = namesOf(ROWS);
    const filter = freshFilter();
    filter.sort = 'name';
    ApplyFilter(filter, ROWS, '');
    assert.deepEqual(namesOf(ROWS), before);
});

test('the More group narrows by rank and by a moved rank', () =>
{
    const filter = freshFilter();
    filter.studio.rank = '2';
    const ranked = namesOf(ApplyFilter(filter, ROWS, ''));
    assert.ok(ranked.includes('Ward'));
    assert.ok(!ranked.includes('Rending Cut'));
    filter.studio.rank = 'all';
    filter.studio.shifted = true;
    const moved = namesOf(ApplyFilter(filter, ROWS, ''));
    assert.ok(moved.includes('Ward'));
    assert.ok(!moved.includes('Comet Lance'));
});

test('sorting and filtering by SP and MP cost order cards and honour 3+ buckets', () =>
{
    const costRows = [
        { kind: 'deck', name: 'Starlist', cls: 'Starseer', cp: 0, costOf: () => null },
        { kind: 'card', name: 'Spark', cls: 'Starseer', cp: 4, costOf: () => ({ stamina: 0, mana: 1 }) },
        { kind: 'card', name: 'Nova', cls: 'Starseer', cp: 30, costOf: () => ({ stamina: 3, mana: 4 }) },
        { kind: 'card', name: 'Slash', cls: 'Reaver', cp: 10, costOf: () => ({ stamina: 1, mana: 0 }) },
        { kind: 'card', name: 'Guard', cls: 'Reaver', cp: 8, costOf: () => ({ stamina: 1, mana: 0 }) },
    ];
    const filter = freshFilter();
    filter.shown = new Set(['card']);
    filter.sort = 'sp';
    assert.deepEqual(namesOf(ApplyFilter(filter, costRows, '')), ['Spark', 'Guard', 'Slash', 'Nova']);
    filter.descending = true;
    assert.deepEqual(namesOf(ApplyFilter(filter, costRows, '')), ['Nova', 'Slash', 'Guard', 'Spark']);
    filter.descending = false;
    filter.sort = 'mp';
    assert.deepEqual(namesOf(ApplyFilter(filter, costRows, '')), ['Guard', 'Slash', 'Spark', 'Nova']);
    filter.sort = 'custom';
    filter.studio.sp = '1';
    assert.deepEqual(namesOf(ApplyFilter(filter, costRows, '')), ['Slash', 'Guard']);
    filter.studio.sp = 'all';
    filter.studio.mp = '3+';
    assert.deepEqual(namesOf(ApplyFilter(filter, costRows, '')), ['Nova']);
});

test('kind counts count every row of a kind', () =>
{
    assert.deepEqual(KindCounts(ROWS), { deck: 1, card: 4, item: 1 });
});

test('the shared state filters its entries source and tells its listeners', () =>
{
    ResetGalleryFilterState();
    SetClassVocabulary(CLASS_NAMES);
    SetEntriesSource(() => ROWS);
    let heard = 0;
    const stop = SubscribeGalleryFilter(() =>
    {
        heard++;
    });
    assert.equal(FilteredEntries().length, startingRows().length);
    SetFilterQuery('bolt');
    assert.deepEqual(namesOf(FilteredEntries()), ['Astral Bolt']);
    assert.equal(heard, 1);
    stop();
    SetFilterQuery('');
    assert.equal(heard, 1);
    ResetGalleryFilterState();
});

test('a class the vocabulary adds is ticked and an unticked one stays unticked', () =>
{
    ResetGalleryFilterState();
    SetClassVocabulary(CLASS_NAMES);
    GalleryFilterState().filter.classes.delete('Reaver');
    SetClassVocabulary([...CLASS_NAMES, 'Rogue']);
    const { classes } = GalleryFilterState().filter;
    assert.ok(classes.has('Rogue'));
    assert.ok(!classes.has('Reaver'));
    ResetGalleryFilterState();
});

test('changing grouping preserves the chosen display and card size', () =>
{
    ResetGalleryFilterState();
    const startingDisplay = NormalizeDisplay(rowB.views.defaultDisplay);
    assert.equal(DisplayOf(ViewKey()), startingDisplay);
    SetDisplay(ViewKey(), 'boxes');
    assert.equal(DisplayOf(rowB.views.sections), 'boxes');
    SetGrouped(false);
    assert.equal(ViewKey(), rowB.views.combined);
    assert.equal(DisplayOf(ViewKey()), 'boxes');
    SetDisplay(ViewKey(), 'list');
    SetGrouped(true);
    assert.equal(DisplayOf(ViewKey()), 'list');
    ResetGalleryFilterState();
});

// The status bar's view-models and the view scale.
const statusModule = await import('../tools/score-studio/studio/workspace/status/statusModel.js');
const viewModule = await import('../tools/score-studio/studio/workspace/status/viewScale.js');

test('the problems count becomes the issues view', () =>
{
    const { IssueView } = statusModule;
    assert.deepEqual(IssueView('0'), { errors: 0, warnings: 0, hasIssues: false });
    assert.deepEqual(IssueView('3'), { errors: 3, warnings: 0, hasIssues: true });
    assert.equal(IssueView('').hasIssues, false);
});

test('the branch view shows the last name and keeps the whole one in the tip', () =>
{
    const view = statusModule.BranchView('feature/rowb', 'rowb');
    assert.ok(view.label.endsWith('rowb'));
    assert.ok(view.tip.includes('feature/rowb'));
    assert.equal(statusModule.BranchView('', '').visible, false);
});

test('a typed zoom percent stays inside the gallery bounds', () =>
{
    const bounds = statusModule.PercentBounds();
    assert.ok(bounds.min < 100 && bounds.max > 100);
    assert.equal(statusModule.ClampPercent(5), bounds.min);
    assert.equal(statusModule.ClampPercent(5000), bounds.max);
    assert.equal(statusModule.ClampPercent(125), 125);
    assert.equal(statusModule.ParsePercent('150 %'), 150);
    assert.equal(statusModule.ParsePercent(''), null);
});

test('zoom and text steps move to the nearest step and stop at the ends', () =>
{
    const steps = [0.5, 1, 2];
    assert.equal(viewModule.StepIn(steps, 1, 1), 2);
    assert.equal(viewModule.StepIn(steps, 2, 1), 2);
    assert.equal(viewModule.StepIn(steps, 0.5, -1), 0.5);
    assert.equal(viewModule.StepIn(steps, 0.9, -1), 0.5);
    assert.equal(viewModule.ClampZoom(9), 2);
});

test('the text size sheet reads only the workspace sheets', () =>
{
    const rule = size => ({ selectorText: '.x', style: { fontSize: size } });
    const workspaceSheet = { href: 'http://h/tools/score-studio/studio/workspace/css/a.css', cssRules: [rule('12px'), rule('1em')] };
    const gameSheet = { href: 'http://h/game.css', cssRules: [rule('20px')] };
    const kitSheet = { href: null, ownerNode: { id: 'component-css' }, cssRules: [rule('9px')] };
    const rules = viewModule.TextScaleRules([workspaceSheet, gameSheet, kitSheet]);
    assert.equal(rules.length, 2);
    assert.ok(rules[0].includes('12px'));
    assert.ok(rules[1].includes('9px'));
});
