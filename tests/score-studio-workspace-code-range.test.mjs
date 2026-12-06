// The marked range of the Code view: a record that is the whole document is flagged, so the view
// flashes it once instead of tinting every line.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    MarkRecordRange,
    MarkedRange,
    ResetRangeMarks,
} from '../tools/score-studio/studio/workspace/code/codeRange.js';

const PATH = 'fixture/whole.json';
const WHOLE_TEXT = '{\n  "id": "one",\n  "name": "One"\n}';
const NESTED_TEXT = '{\n  "rows": [\n    {\n      "id": "a"\n    }\n  ]\n}';

test('a record that is the whole document is marked whole', () =>
{
    ResetRangeMarks();
    MarkRecordRange(PATH, []);
    assert.equal(MarkedRange(PATH, WHOLE_TEXT).whole, true);
});

test('a record inside a document is not whole', () =>
{
    ResetRangeMarks();
    MarkRecordRange(PATH, ['rows', 0]);
    const range = MarkedRange(PATH, NESTED_TEXT);
    assert.equal(range.whole, false);
    assert.ok(range.startLine > 1);
});

const LINE_HEIGHT = 20;
const SAVED_TOP = 500;
const RANGE = { startLine: 40, endLine: 45 };

test('a pending line reveal wins over the saved scroll position', async () =>
{
    const { RestoredScrollTop } = await import(
        '../tools/score-studio/studio/workspace/code/codeRange.js'
    );
    const base = {
        scrollToRange: false,
        range: RANGE,
        lineHeight: LINE_HEIGHT,
        saved: SAVED_TOP,
    };
    assert.equal(RestoredScrollTop({ ...base, revealPending: true }), undefined);
    assert.equal(RestoredScrollTop({ ...base, revealPending: false }), SAVED_TOP);
    assert.ok(RestoredScrollTop({ ...base, revealPending: false, scrollToRange: true }) > 0);
});

test('the editor stays through a change that only adds a tab, and changes when it must', async () =>
{
    const { EditorStays } = await import(
        '../tools/score-studio/studio/workspace/code/codeModel.js'
    );
    const same = {
        shownPath: 'fixture/a.json',
        activePath: 'fixture/a.json',
        shownText: 'text',
        liveText: 'text',
        revealPending: false,
        scrollRequested: false,
    };
    assert.equal(EditorStays(same), true);
    assert.equal(EditorStays({ ...same, activePath: 'fixture/b.json' }), false);
    assert.equal(EditorStays({ ...same, liveText: 'other' }), false);
    assert.equal(EditorStays({ ...same, revealPending: true }), false);
    assert.equal(EditorStays({ ...same, scrollRequested: true }), false);
    assert.equal(EditorStays({ ...same, shownPath: null }), false);
});
