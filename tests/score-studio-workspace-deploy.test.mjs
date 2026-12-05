// The workspace Deploy & Lists pane's data: Studio's lists and local deploy become the mockup's
// rows, the Filter, the sorts and the summary (docs/design/studio-mockup-port.md, task 3.7).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    BuildDeployRows,
    CountKinds,
    DeployButtonText,
    DeployButtonTip,
    DeployClassNames,
    DeployFilterVocabulary,
    DeployModeChoices,
    DeployMoveOfDrag,
    DeploySummaryText,
    EmptyListText,
    MakeDeployFilter,
    SyncFilterClasses,
} from '../tools/score-studio/studio/workspace/deploy/deployRowsModel.js';

const CLASS_ROWS = [
    {
        id: 'starseer',
        name: 'Starseer',
    },
    {
        id: 'reaver',
        name: 'Reaver',
    },
];
const CLASS_NAMES = {
    starseer: 'Starseer',
    reaver: 'Reaver',
};
const ENTRY_NAMES = { acid: 'Acid Splash' };

const LISTS = [
    {
        id: 'kit',
        kind: 'loadout',
        name: 'Poison Test Kit',
        assignedClassId: 'reaver',
        entries: ['a'],
        deployMode: 'replaceStarting',
    },
    {
        id: 'starter',
        kind: 'deck',
        name: 'Starter',
        assignedClassId: 'starseer',
        entries: ['acid', 'acid2'],
        deployMode: 'replaceStarting',
    },
    {
        id: 'any',
        kind: 'deck',
        name: 'Any Deck',
        assignedClassId: null,
        entries: [],
        deployMode: 'replaceStarting',
    },
];

function inputsWith(changes)
{
    const filter = MakeDeployFilter();
    SyncFilterClasses(filter, DeployClassNames(CLASS_ROWS));
    return {
        lists: LISTS,
        deploy: {
            mergeStrategy: 'lastWins',
            lists: [],
        },
        filter,
        query: '',
        classNameOf: classId => CLASS_NAMES[classId] ?? classId,
        entryNameOf: (kind, entry) => ENTRY_NAMES[entry] ?? entry,
        ...changes,
    };
}

function idsOf(rows)
{
    return rows.map(row => row.id);
}

test('fixture lists become rows: loadouts first, then decks, with meta and item names', () =>
{
    const rows = BuildDeployRows(inputsWith({}));
    assert.deepEqual(idsOf(rows), ['kit', 'starter', 'any']);
    assert.equal(rows[0].meta, 'Reaver · 1 gear');
    assert.equal(rows[1].meta, 'Starseer · 2 cards');
    assert.equal(rows[2].meta, 'Classless · 0 cards');
    assert.deepEqual(rows[1].entries.map(entry => entry.name), ['Acid Splash', 'acid2']);
    assert.equal(rows.some(row => row.isDeployed), false);
});

test('deployed lists come first in deploy order, carry their mode and move limits', () =>
{
    const deploy = {
        mergeStrategy: 'lastWins',
        lists: [
            {
                id: 'starter',
                kind: 'deck',
                deployMode: 'addToPool',
            },
            {
                id: 'kit',
                kind: 'loadout',
                deployMode: 'replaceStarting',
            },
        ],
    };
    const rows = BuildDeployRows(inputsWith({ deploy }));
    assert.deepEqual(idsOf(rows), ['starter', 'kit', 'any']);
    assert.equal(rows[0].deployMode, 'addToPool');
    assert.deepEqual([rows[0].canMoveUp, rows[0].canMoveDown], [false, true]);
    assert.deepEqual([rows[1].canMoveUp, rows[1].canMoveDown], [true, false]);
    assert.deepEqual([rows[2].canMoveUp, rows[2].canMoveDown], [false, false]);
});

test('search, kind, class and Only deployed filters narrow the rows', () =>
{
    assert.deepEqual(idsOf(BuildDeployRows(inputsWith({ query: ' DECK ' }))), ['any']);
    const kinds = inputsWith({});
    kinds.filter.shown.delete('loadout');
    assert.deepEqual(idsOf(BuildDeployRows(kinds)), ['starter', 'any']);
    const classes = inputsWith({});
    classes.filter.classes.delete('Reaver');
    assert.deepEqual(idsOf(BuildDeployRows(classes)), ['starter', 'any']);
    const onlyDeployed = inputsWith({});
    onlyDeployed.filter.onlyDeployed = true;
    assert.deepEqual(idsOf(BuildDeployRows(onlyDeployed)), []);
});

test('sorts by name, class and type, and reverses', () =>
{
    const byName = inputsWith({});
    byName.filter.sort = 'name';
    assert.deepEqual(idsOf(BuildDeployRows(byName)), ['any', 'kit', 'starter']);
    byName.filter.descending = true;
    assert.deepEqual(idsOf(BuildDeployRows(byName)), ['starter', 'kit', 'any']);
    const byClass = inputsWith({});
    byClass.filter.sort = 'class';
    assert.deepEqual(idsOf(BuildDeployRows(byClass)), ['any', 'kit', 'starter']);
    const byKind = inputsWith({});
    byKind.filter.sort = 'kind';
    byKind.filter.order = ['deck', 'loadout'];
    assert.deepEqual(idsOf(BuildDeployRows(byKind)), ['starter', 'any', 'kit']);
});

test('a class seen later turns on by itself', () =>
{
    const filter = MakeDeployFilter();
    SyncFilterClasses(filter, ['Starseer']);
    filter.classes.delete('Starseer');
    SyncFilterClasses(filter, ['Starseer', 'Herald']);
    assert.deepEqual([...filter.classes], ['Herald']);
});

test('the filter vocabulary and mode choices carry the Studio words', () =>
{
    const vocabulary = DeployFilterVocabulary(DeployClassNames(CLASS_ROWS));
    assert.equal(vocabulary.kindLabels.deck, 'Decks');
    assert.deepEqual(vocabulary.classes, ['Starseer', 'Reaver', 'Classless']);
    assert.deepEqual(vocabulary.sorts.map(([id]) => id), ['custom', 'name', 'class', 'kind']);
    const modes = DeployModeChoices(['replaceStarting', 'addToPool', 'overrideRewards']);
    assert.deepEqual(modes.map(mode => mode.label), ['Replace', 'Add', 'Rewards']);
    assert.equal(modes[0].tip, 'Replaces the starting deck or gear.');
});

test('counts, empty words, the summary line and the deploy button', () =>
{
    assert.deepEqual(CountKinds(LISTS), {
        loadout: 1,
        deck: 2,
    });
    const filter = MakeDeployFilter();
    assert.equal(
        EmptyListText({
            listCount: 3,
            deployCount: 0,
            filter,
        }),
        'No list matches the filter.',
    );
    assert.equal(
        EmptyListText({
            listCount: 0,
            deployCount: 0,
            filter,
        }),
        'No decks or loadouts yet.',
    );
    filter.onlyDeployed = true;
    assert.match(
        EmptyListText({
            listCount: 3,
            deployCount: 0,
            filter,
        }),
        /Nothing deployed/,
    );
    assert.equal(
        DeploySummaryText({
            count: 1,
            strategy: 'lastWins',
            targetLabel: 'Local Overlay',
        }),
        '1 list · Last wins · Local Overlay',
    );
    assert.equal(
        DeploySummaryText({
            count: 2,
            strategy: 'orderedStack',
            targetLabel: 'Local Overlay',
        }),
        '2 lists · Ordered stack · Local Overlay',
    );
    assert.equal(DeployButtonText(3), '▶ Deploy (3)');
    assert.ok(DeployButtonTip(3).startsWith('Deploy 3 & Play: '));
});

test('dragging a deployed row moves it in the deploy order; others cannot move', () =>
{
    const deployIds = ['a', 'b', 'c'];
    assert.deepEqual(
        DeployMoveOfDrag(deployIds, ['a', 'b', 'c', 'x'], 0, 2),
        {
            fromIndex: 0,
            toIndex: 2,
        },
    );
    assert.deepEqual(
        DeployMoveOfDrag(deployIds, ['a', 'b', 'c', 'x'], 0, 3),
        {
            fromIndex: 0,
            toIndex: 2,
        },
    );
    assert.equal(DeployMoveOfDrag(deployIds, ['a', 'b', 'c', 'x'], 3, 0), null);
});
