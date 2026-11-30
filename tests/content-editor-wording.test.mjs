// The Wording section's pure parts: CSV saves that change only edited cells, the copy lint,
// the token preview and the flags for tokens code no longer passes. Fixtures live in JSON.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CONTENT_STATUS } from '../tools/content-editor-error.mjs';
import { PrepareContentText } from '../tools/content-editor-files.mjs';
import { MergeConfig } from '../tools/score-studio/contentEditor/contentConfig.js';
import { LintCopy } from '../tools/score-studio/contentEditor/copyLint.js';
import { CodecFor } from '../tools/score-studio/contentEditor/fileCodecs.js';
import {
    CsvShapeProblems,
    FormatCsvLike,
    ParseCsvTable,
} from '../tools/score-studio/contentEditor/csvText.js';
import { PreviewParts, TemplateTokens } from '../tools/score-studio/contentEditor/tokenPreview.js';
import { WordingTable } from '../tools/score-studio/contentEditor/wordingModel.js';

const UI_STRINGS_PATH = 'content/source/uiStrings.csv';
const FIXTURE = readJson('tests/fixtures/content-editor-wording.json');
const WORDING = readJson('tools/score-studio/contentEditor/wording.json');
const STUDIO_WORDING = readJson('tools/score-studio/contentEditor/studioWording.json');
const STUDIO_WORDING_CONFIG = MergeConfig(WORDING, STUDIO_WORDING);
const EDITOR_UI = readJson('tools/score-studio/contentEditor/contentEditorUi.json');
const JSON_INDENT = EDITOR_UI.sizes.jsonIndent;
const STUDIO_CODEC = STUDIO_WORDING.codec;
const CSV = FIXTURE.csv;
const CSV_TEXT = CSV.lines.map((line) => `${line}${CSV.lineEnding}`).join('');
const SHORT_FORM = WORDING.forms[0].column;
const FULL_FORM = WORDING.forms[1].column;

function readJson(path)
{
    return JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
}

function fixtureTable()
{
    return new WordingTable(ParseCsvTable(CSV_TEXT), WORDING);
}

function changedLines(before, after)
{
    const afterLines = after.split(CSV.lineEnding);
    return before.split(CSV.lineEnding).filter((line, index) => line !== afterLines[index]);
}

test('the real uiStrings.csv round-trips byte for byte and has every configured column', () =>
{
    const text = readFileSync(new URL(`../${UI_STRINGS_PATH}`, import.meta.url), 'utf8');
    assert.equal(FormatCsvLike(text, ParseCsvTable(text)), text);
    assert.deepEqual(CsvShapeProblems(text), []);
    assert.ok(new WordingTable(ParseCsvTable(text), WORDING).Ids().length > 0);
});

test('an edit re-encodes only that cell and keeps comments and line endings', () =>
{
    const table = ParseCsvTable(CSV_TEXT);
    table.rows[CSV.edit.row][CSV.edit.column] = CSV.edit.text;
    const saved = FormatCsvLike(CSV_TEXT, table);
    const [changed] = changedLines(saved, CSV_TEXT);
    assert.equal(changedLines(saved, CSV_TEXT).length, 1);
    assert.ok(changed.includes(CSV.edit.encoded));
    assert.equal(saved.split(CSV.lineEnding).length, CSV_TEXT.split(CSV.lineEnding).length);
    assert.equal(ParseCsvTable(saved).rows[CSV.edit.row][CSV.edit.column], CSV.edit.text);
});

test('a line break is written as \\n inside quotes and reads back the same', () =>
{
    const table = ParseCsvTable(CSV_TEXT);
    table.rows[CSV.edit.row][CSV.edit.column] = CSV.multiline.text;
    const saved = FormatCsvLike(CSV_TEXT, table);
    assert.ok(saved.includes(CSV.multiline.encoded));
    assert.equal(ParseCsvTable(saved).rows[CSV.edit.row][CSV.edit.column], CSV.multiline.text);
});

test('the save check keeps a CSV as sent and refuses a row of the wrong width', () =>
{
    assert.equal(PrepareContentText(CSV_TEXT, UI_STRINGS_PATH), CSV_TEXT);
    const broken = `${CSV_TEXT}${CSV.shortRow}${CSV.lineEnding}`;
    assert.equal(CsvShapeProblems(broken).length, 1);
    assert.throws(() => PrepareContentText(broken, UI_STRINGS_PATH), (error) =>
    {
        return error.status === CONTENT_STATUS.badRequest;
    });
});

test('the copy rules from wording.json catch dashes, long labels and wordy sentences', () =>
{
    const {
        clean,
        dash,
        longShort,
        wordy,
    } = FIXTURE.lint;
    assert.deepEqual(
        LintCopy(
            clean,
            FULL_FORM,
            WORDING.lint,
        ),
        [],
    );
    const dashBreaks = LintCopy(
        dash,
        FULL_FORM,
        WORDING.lint,
    );
    assert.equal(dashBreaks.length, 1);
    const shortBreaks = LintCopy(
        longShort,
        SHORT_FORM,
        WORDING.lint,
    );
    assert.equal(shortBreaks.length, 1);
    assert.deepEqual(
        LintCopy(
            longShort,
            FULL_FORM,
            WORDING.lint,
        ),
        [],
    );
    const wordyBreaks = LintCopy(
        wordy,
        FULL_FORM,
        WORDING.lint,
    );
    assert.equal(wordyBreaks.length, 1);
    assert.deepEqual(
        LintCopy(
            '',
            SHORT_FORM,
            WORDING.lint,
        ),
        [],
    );
});

test('the token preview fills sampled tokens and leaves the rest marked', () =>
{
    const {
        text,
        samples,
        preview,
    } = FIXTURE.tokens;
    const parts = PreviewParts(
        text,
        samples,
        WORDING.tokenPattern,
    );
    assert.equal(parts.map((part) => part.text).join(''), preview);
    const unsampled = parts.filter((part) => part.token && !part.sampled);
    const unsampledTokens = unsampled.map((part) => part.token);
    assert.deepEqual(
        unsampledTokens,
        TemplateTokens(preview, WORDING.tokenPattern),
    );
});

test('a blank cell inherits from the row it extends', () =>
{
    const table = fixtureTable();
    const [house, child] = table.Ids();
    assert.equal(table.Resolved(child, SHORT_FORM).from, house);
    assert.equal(table.Resolved(child, SHORT_FORM).text, table.Cell(house, SHORT_FORM));
    assert.equal(table.Resolved(child, FULL_FORM).from, child);
    assert.equal(table.Group(child), child.split(WORDING.groupSeparator)[0]);
});

test('flags name a token code does not pass and one no form uses; open calls are skipped', () =>
{
    const table = fixtureTable();
    const [, child, titled] = table.Ids();
    assert.deepEqual(table.Flags(titled, FIXTURE.usage), FIXTURE.expectedFlags);
    assert.deepEqual(table.Flags(child, FIXTURE.usage), []);
});

test('the token picker offers what code passes first, then tokens other forms use', () =>
{
    const table = fixtureTable();
    const titled = table.Ids()[2];
    const passed = FIXTURE.usage.ids[titled][SHORT_FORM].tokens;
    const choices = table.TokenChoices(titled, SHORT_FORM, FIXTURE.usage);
    assert.deepEqual(choices.slice(0, passed.length), passed);
    assert.equal(new Set(choices).size, choices.length);
    const [fullToken] = TemplateTokens(table.Cell(titled, FULL_FORM), WORDING.tokenPattern);
    assert.ok(choices.includes(fullToken));
});

test('a studioText file is a table of its text leaves and saves back byte for byte', () =>
{
    const { file, area, noteKey } = FIXTURE.studioText;
    const codec = CodecFor(file, STUDIO_CODEC);
    const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    const table = codec.Parse(text);
    const idIndex = table.columns.indexOf(STUDIO_CODEC.columns.id);
    const ids = table.rows.map((cells) => cells[idIndex]);
    assert.ok(ids.length > 0);
    assert.ok(ids.every((id) => id.startsWith(`${area}${STUDIO_CODEC.pathSeparator}`)));
    assert.ok(ids.every((id) => !id.endsWith(noteKey)));
    assert.equal(codec.Format(text, table, JSON_INDENT), text);
});

test('an edited studioText row changes only its own leaf', () =>
{
    const { file, edit } = FIXTURE.studioText;
    const codec = CodecFor(file, STUDIO_CODEC);
    const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    const table = new WordingTable(codec.Parse(text), STUDIO_WORDING_CONFIG);
    const [firstId] = table.Ids();
    const [valueForm] = STUDIO_WORDING.forms;
    table.SetCell(
        firstId,
        valueForm.column,
        edit,
    );
    const saved = codec.Format(text, table.table, JSON_INDENT);
    const savedLines = saved.split('\n');
    const changed = text.split('\n').filter((line, index) => line !== savedLines[index]);
    assert.equal(changed.length, 1);
    assert.deepEqual(codec.Parse(saved).rows[0], table.table.rows[0]);
});
