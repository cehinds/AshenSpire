// Unit tests for Code editor word wrap, find, bookmarks, and Row B toolbar/history config.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
    LineHeightAt,
    LineTopOffset,
    LoadCodeWrap,
    MeasureWrappedLines,
    SaveCodeWrap,
} from '../tools/score-studio/studio/workspace/code/codeWrap.js';
import {
    FindMatches,
    MatchNearOffset,
    NextMatchIndex,
} from '../tools/score-studio/studio/workspace/code/codeFind.js';
import {
    BookmarksOf,
    HasBookmark,
    NextBookmark,
    PrevBookmark,
    ResetBookmarks,
    ToggleBookmark,
} from '../tools/score-studio/studio/workspace/code/codeBookmarks.js';
import { VisibleCodeTools } from '../tools/score-studio/studio/workspace/gallery/rowBCodeTools.js';

const rowB = JSON.parse(readFileSync(
    new URL('../tools/score-studio/studio/workspace/config/rowB.json', import.meta.url),
    'utf8',
));
const rowBText = JSON.parse(readFileSync(
    new URL('../tools/score-studio/studioText/workspaceRowB.json', import.meta.url),
    'utf8',
));

test('codeWrap: persists preference with ON default and computes wrapped offsets', () =>
{
    const store = new Map();
    const prev = globalThis.localStorage;
    globalThis.localStorage = {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, String(value)),
    };
    try
    {
        assert.equal(LoadCodeWrap(), true);
        SaveCodeWrap(false);
        assert.equal(LoadCodeWrap(), false);
        SaveCodeWrap(true);
        assert.equal(LoadCodeWrap(), true);
    }
    finally
    {
        globalThis.localStorage = prev;
    }

    const fixed = MeasureWrappedLines(null, 'a\nb\nc', 18, false);
    assert.deepEqual(fixed.heights, [18, 18, 18]);
    assert.deepEqual(fixed.tops, [0, 18, 36]);

    const wrapped = { lineHeight: 18, heights: [18, 54, 18], tops: [0, 18, 72] };
    assert.equal(LineTopOffset(wrapped, 1), 0);
    assert.equal(LineTopOffset(wrapped, 2), 18);
    assert.equal(LineTopOffset(wrapped, 3), 72);
    assert.equal(LineHeightAt(wrapped, 2), 54);
});

test('codeFind: locates case-insensitive matches and cycles forward/backward', () =>
{
    const text = '{\n  "name": "Acid Splash",\n  "flavor": "acid rain"\n}';
    const matches = FindMatches(text, 'ACID');
    assert.equal(matches.length, 2);
    assert.equal(matches[0].line, 2);
    assert.equal(matches[1].line, 3);
    assert.equal(FindMatches(text, '').length, 0);

    assert.equal(MatchNearOffset(matches, 0), 0);
    assert.equal(MatchNearOffset(matches, matches[0].end), 1);
    assert.equal(MatchNearOffset(matches, text.length), 0);

    assert.equal(NextMatchIndex(2, 0, 1), 1);
    assert.equal(NextMatchIndex(2, 1, 1), 0);
    assert.equal(NextMatchIndex(2, 0, -1), 1);
    assert.equal(NextMatchIndex(0, -1, 1), -1);
});

test('codeBookmarks: toggles bookmarks per file and wraps prev/next jumps', () =>
{
    ResetBookmarks();
    const path = 'cards/core.evade.json';
    assert.equal(ToggleBookmark(path, 29), true);
    assert.equal(ToggleBookmark(path, 5), true);
    assert.equal(ToggleBookmark(path, 14), true);
    assert.deepEqual(BookmarksOf(path), [5, 14, 29]);
    assert.equal(HasBookmark(path, 14), true);

    assert.equal(NextBookmark(path, 1), 5);
    assert.equal(NextBookmark(path, 5), 14);
    assert.equal(NextBookmark(path, 29), 5);
    assert.equal(PrevBookmark(path, 29), 14);
    assert.equal(PrevBookmark(path, 5), 29);

    assert.equal(ToggleBookmark(path, 14), false);
    assert.deepEqual(BookmarksOf(path), [5, 29]);
    ResetBookmarks();
});

test('rowB config: visible Code tools are wired and History uses unified split buttons', () =>
{
    const visibleIds = VisibleCodeTools(rowB.codeTools.tools)
        .filter((tool) => !tool.separator)
        .map((tool) => tool.id);
    assert.deepEqual(visibleIds, [
        'build',
        'findFiles',
        'wrap',
        'find',
        'goToLine',
        'format',
        'bookmark',
        'prevBookmark',
        'nextBookmark',
        'compare',
    ]);
    assert.equal(rowB.history.classes.split, 'hist-split');
    assert.equal(rowB.history.paneId, 'Y');
    assert.ok(rowBText.history.noUndo);
    assert.ok(rowBText.history.noRedo);
    assert.ok(rowBText.history.openHistory);
});
