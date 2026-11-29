// Every content/source/cards file has a Content tab section, and a card edit saves only that card.
// Paths and the edited card come from tests/fixtures/content-editor-source-cards.json.
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { ReadContentFile, SaveContentFile } from '../tools/content-editor-files.mjs';
import { TextHash } from '../tools/content-editor-hash.mjs';
import { IsEditableContentPath, REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { buildToolFor } from '../tools/serve.mjs';
import { ResolveSections } from '../tools/score-studio/contentEditor/contentConfig.js';
import { ContentSection } from '../tools/score-studio/contentEditor/contentSection.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { EDITOR_CONFIG, UI_CONFIG } from './helpers/content-editor-config.mjs';

const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-source-cards.json', import.meta.url),
    'utf8',
));
const SECTIONS = ResolveSections(EDITOR_CONFIG);
const INDENT = UI_CONFIG.sizes.jsonIndent;
const TEXT_ENCODING = 'utf8';
const FOLDER_SEPARATOR = '/';
const NEWLINE = '\n';
const TRAILING_COMMA = /,$/;

const tempRoot = mkdtempSync(join(tmpdir(), 'content-editor-source-cards-'));

after(() =>
{
    rmSync(tempRoot, { recursive: true, force: true });
});

function cardFilePaths()
{
    return readdirSync(join(REPO_ROOT, FIXTURE.cardFolder))
        .filter((name) => name.endsWith(FIXTURE.fileExtension))
        .map((name) => `${FIXTURE.cardFolder}${FOLDER_SEPARATOR}${name}`);
}

// A ContentApi stand-in that reads and saves through the server's own file functions.
function fileApi(root)
{
    return {
        ReadFile: (path) => ReadContentFile(root, path),
        SaveFile: (path, text, baseText) =>
            SaveContentFile(
                root,
                path,
                text,
                TextHash(baseText),
            ),
    };
}

function copyIntoTempRoot(path)
{
    const target = join(tempRoot, path);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(REPO_ROOT, path), target);
}

// The values on the saved lines that differ from the original, so layout drift shows as extras.
function changedLines(originalText, savedText)
{
    const originalLines = originalText.split(NEWLINE);
    const savedLines = savedText.split(NEWLINE);
    assert.equal(savedLines.length, originalLines.length);
    return savedLines
        .filter((line, index) => line !== originalLines[index])
        .map((line) => JSON.parse(`{${line.trim().replace(TRAILING_COMMA, '')}}`))
        .map((pair) => Object.values(pair)[0]);
}

// Runs the field edit the form's input runs, on one selected card of an open file.
function applyField(store, file, card, field, value)
{
    const section = {
        selected: {
            file,
            Read: () => card,
        },
        store,
        AfterChange: () =>
        {},
    };
    ContentSection.prototype.ApplyField.call(section, field, value);
}

test('every card pool file has a card section the owner may save and the game rebuilds', () =>
{
    const paths = cardFilePaths();
    assert.ok(paths.length > 0, FIXTURE.cardFolder);
    for (const path of paths)
    {
        const section = SECTIONS.find((candidate) => candidate.file === path);
        assert.ok(section, `${path} has no Content tab section`);
        assert.ok(EDITOR_CONFIG.fieldSets[section.fieldSet], `${section.id}: ${section.fieldSet}`);
        assert.ok(IsEditableContentPath(path), `${path} is not owner-editable`);
        assert.equal(buildToolFor(path), FIXTURE.rebuildTool, path);
    }
});

test('editing one card in a card pool section saves that card and leaves the rest as they were', async () =>
{
    const { roundTrip } = FIXTURE;
    const section = SECTIONS.find((candidate) => candidate.id === roundTrip.section);
    const field = EDITOR_CONFIG.fieldSets[section.fieldSet].find((candidate) =>
    {
        return candidate.path === roundTrip.field;
    });
    copyIntoTempRoot(section.file);
    const originalText = readFileSync(join(tempRoot, section.file), TEXT_ENCODING);
    const store = new ContentStore(fileApi(tempRoot), INDENT, () =>
    {});
    const cards = await store.Load(section.file);
    const card = cards.find((candidate) => candidate[section.keyField] === roundTrip.cardId);
    applyField(store, section.file, card, field, roundTrip.value);
    const result = await store.SaveAll();
    assert.deepEqual(result.saved, [section.file]);
    const savedText = readFileSync(join(tempRoot, section.file), TEXT_ENCODING);
    const expected = JSON.parse(originalText);
    expected.find((candidate) => candidate[section.keyField] === roundTrip.cardId)[field.path] =
        roundTrip.value;
    assert.deepEqual(JSON.parse(savedText), expected);
    assert.deepEqual(changedLines(originalText, savedText), [roundTrip.value]);
});
