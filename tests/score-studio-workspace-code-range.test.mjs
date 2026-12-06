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
