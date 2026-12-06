// The breadcrumbs' model: file crumbs, JSON crumbs under the caret and the values beside a crumb.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    CaretCrumbs,
    CrumbLabel,
    CrumbSiblings,
    FileCrumbs,
    JsonCrumbs,
} from '../tools/score-studio/studio/workspace/code/codeBreadcrumbs.js';

const TEXT = JSON.stringify(
    {
        id: 'sample.one',
        effects: [
            { kind: 'first' },
            { kind: 'second' },
        ],
        grid: [[1, 2], [3]],
    },
    null,
    2,
);

test('the file path is one crumb per folder and the file last', () =>
{
    const crumbs = FileCrumbs('cards/sample.one.json');
    assert.deepEqual(crumbs.map((crumb) => crumb.label), ['cards', 'sample.one.json']);
    assert.deepEqual(crumbs.map((crumb) => crumb.isFile), [false, true]);
    assert.equal(crumbs[0].folderKey, 'cards');
});

test('an index joins the key before it', () =>
{
    assert.deepEqual(
        JsonCrumbs(['effects', 0, 'kind']).map((crumb) => crumb.label),
        ['effects[0]', 'kind'],
    );
    assert.equal(CrumbLabel(['effects', 1]), 'effects[1]');
});

test('an index after an index is its own crumb', () =>
{
    assert.deepEqual(
        JsonCrumbs(['grid', 1, 0]).map((crumb) => crumb.label),
        ['grid[1]', '[0]'],
    );
});

test('the crumbs follow the caret into the text', () =>
{
    const caret = TEXT.indexOf('"second"');
    const crumbs = CaretCrumbs(TEXT, caret);
    assert.deepEqual(crumbs.map((crumb) => crumb.label), ['effects[1]', 'kind']);
    assert.deepEqual(crumbs[0].path, ['effects', 1]);
    assert.equal(CaretCrumbs('{ broken', 2), null);
});

test('a crumb lists the values beside it', () =>
{
    const [effect] = JsonCrumbs(['effects', 0]);
    assert.deepEqual(
        CrumbSiblings(TEXT, effect).map((sibling) => sibling.label),
        ['effects[0]', 'effects[1]'],
    );
    const [id] = JsonCrumbs(['id']);
    assert.deepEqual(
        CrumbSiblings(TEXT, id).map((sibling) => sibling.label),
        ['id', 'effects', 'grid'],
    );
});
