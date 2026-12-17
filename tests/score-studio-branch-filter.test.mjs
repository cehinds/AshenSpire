// The Manage branches search keeps the branches that hold every typed word, in any case.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    BranchSearchWords,
    FilterBranches,
} from '../tools/score-studio/studio/git/branchFilter.js';

const BRANCHES = [
    'dev',
    'feature/StudioWalkthroughBlockers',
    'feature/DeckLists',
    'fix/StudioCrash',
    'main',
];

test('an empty or blank search keeps every branch', () =>
{
    assert.deepEqual(FilterBranches(BRANCHES, ''), BRANCHES);
    assert.deepEqual(FilterBranches(BRANCHES, '   '), BRANCHES);
    assert.deepEqual(FilterBranches(BRANCHES, undefined), BRANCHES);
});

test('a word matches anywhere in the name, ignoring case', () =>
{
    assert.deepEqual(
        FilterBranches(BRANCHES, 'STUDIO'),
        [
            'feature/StudioWalkthroughBlockers',
            'fix/StudioCrash',
        ],
    );
});

test('every word must match, in any order', () =>
{
    assert.deepEqual(
        FilterBranches(BRANCHES, 'blockers feature'),
        ['feature/StudioWalkthroughBlockers'],
    );
    assert.deepEqual(FilterBranches(BRANCHES, 'nothing'), []);
});

test('the search splits on any run of spaces', () =>
{
    assert.deepEqual(BranchSearchWords('  a   b '), ['a', 'b']);
});
