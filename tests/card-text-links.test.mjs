// Card text links: which terms of a card's text link to a Wording row, and that editing a linked
// row changes only that cell of the CSV. The cases live in tests/fixtures/card-text-links.json.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FormatCsvLike, ParseCsvTable } from '../tools/score-studio/contentEditor/csvText.js';
import {
    HasLinks,
    LinkSegments,
} from '../tools/score-studio/studio/workspace/inspector/cardTextTerms.js';
import {
    EditWordingCell,
    WordingTableFor,
} from '../tools/score-studio/studio/workspace/inspector/wordingEdit.js';

const FIXTURE = JSON.parse(
    readFileSync(new URL('./fixtures/card-text-links.json', import.meta.url), 'utf8'),
);
const ROW_IDS = new Set(FIXTURE.rowIds);
const CSV = FIXTURE.csv;
const CSV_TEXT = CSV.lines.map((line) => `${line}${CSV.lineEnding}`).join('');

function segmentsOf(text)
{
    return LinkSegments(text, ROW_IDS, FIXTURE.config);
}

test('terms cut a text into linked and plain segments as the fixture says', () =>
{
    for (const entry of FIXTURE.cases)
    {
        assert.deepEqual(segmentsOf(entry.text), entry.segments, entry.name);
    }
});

test('HasLinks is true only when a segment links to a row', () =>
{
    for (const entry of FIXTURE.cases)
    {
        const expected = entry.segments.some((segment) => segment.rowId !== null);
        assert.equal(HasLinks(segmentsOf(entry.text)), expected, entry.name);
    }
});

test('editing a linked row through the helper changes only that cell and marks the file', () =>
{
    const table = ParseCsvTable(CSV_TEXT);
    const marked = [];
    const store = { MarkChanged: (file) => marked.push(file) };
    const wording = WordingTableFor(table);
    EditWordingCell(
        store,
        wording,
        CSV.edit,
    );
    const saved = FormatCsvLike(CSV_TEXT, table);
    const before = CSV_TEXT.split(CSV.lineEnding);
    const after = saved.split(CSV.lineEnding);
    const changed = before.filter((line, index) => line !== after[index]);
    assert.equal(marked.length, 1);
    assert.equal(changed.length, 1);
    assert.equal(changed[0], before[CSV.changedLine]);
    assert.equal(wording.Cell(CSV.edit.id, CSV.edit.form), CSV.edit.text);
    const reread = WordingTableFor(ParseCsvTable(saved));
    assert.equal(reread.Cell(CSV.edit.id, CSV.edit.form), CSV.edit.text);
});
