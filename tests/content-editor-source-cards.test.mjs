// Every games/ashenspire/content/cards file has a Content tab section, and a card edit saves only that card.
// Paths and the edited card come from tests/fixtures/content-editor-source-cards.json.
import assert from 'node:assert/strict';
import {
    copyFileSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { ReadContentFile, SaveContentFile } from '../tools/content-editor-files.mjs';
import { TextHash } from '../tools/content-editor-hash.mjs';
import { UsageIndex } from '../tools/content-editor-usage.mjs';
import { IsEditableContentPath, REPO_ROOT } from '../tools/owner/ownerSteps.mjs';
import { buildToolFor } from '../tools/serve.mjs';
import { ContentApi } from '../tools/score-studio/contentEditor/contentApi.js';
import { ContentSection } from '../tools/score-studio/contentEditor/contentSection.js';
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import {
    EDITOR_CONFIG,
    ExpandedSections,
    UI_CONFIG,
} from './helpers/content-editor-config.mjs';

const TEXT_ENCODING = 'utf8';
const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/content-editor-source-cards.json', import.meta.url),
    TEXT_ENCODING,
));
const SECTIONS = await ExpandedSections();
const INDENT = UI_CONFIG.sizes.jsonIndent;
const FOLDER_SEPARATOR = '/';
const NEWLINE = '\n';
const TRAILING_COMMA = /,$/;
const QUERY_START = '?';
const ID_PARAMETER = 'id';
const WHERE_USED = JSON.parse(readFileSync(
    new URL('../tools/score-studio/contentEditor/whereUsed.json', import.meta.url),
    TEXT_ENCODING,
));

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

test('a card pool section saves the edited card and leaves the rest unchanged', async () =>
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

// ContentApi.WhereUsed answered by the server's usage index over the repo, as the route answers.
function repoUsageApi()
{
    const index = new UsageIndex(REPO_ROOT);
    const answer = {
        routes: {
            usage: '',
        },
        Request: async (url) =>
        {
            const query = new URLSearchParams(url.slice(url.indexOf(QUERY_START)));
            return { uses: await index.Find(query.get(ID_PARAMETER)) };
        },
    };
    return {
        WhereUsed: (id, self) => ContentApi.prototype.WhereUsed.call(answer, id, self),
    };
}

// A section stand-in holding one entry, so DeleteUnused runs as the Delete button runs it.
function deletingSection(statuses)
{
    return {
        whereUsed: WHERE_USED.panel,
        store: {
            api: repoUsageApi(),
        },
        setStatus: (text, isError) => statuses.push({ text, isError }),
    };
}

// Deletes `cardId` as the Delete button does; returns whether it was removed and the status lines.
async function tryDelete(sectionId, cardId)
{
    const section = SECTIONS.find((candidate) => candidate.id === sectionId);
    const statuses = [];
    let removed = false;
    const entry = {
        file: section.file,
        key: cardId,
        UsageId: () => cardId,
        Label: () => cardId,
        Remove: () =>
        {
            removed = true;
        },
    };
    await ContentSection.prototype.DeleteUnused.call(deletingSection(statuses), entry);
    return {
        removed,
        statuses,
    };
}

test('a source card that other content names is not deleted; the refusal names it', async () =>
{
    for (const used of FIXTURE.usedCards)
    {
        const { removed, statuses } = await tryDelete(used.section, used.cardId);
        assert.equal(removed, false, used.cardId);
        assert.equal(statuses.length, 1, used.cardId);
        assert.equal(statuses[0].isError, true, used.cardId);
        assert.ok(statuses[0].text.includes(used.userName), statuses[0].text);
    }
});

test('an entry whose id sits at a dot path is not listed as a use of itself', async () =>
{
    const { file, id } = FIXTURE.nestedIdEntry;
    const uses = await new UsageIndex(REPO_ROOT).Find(id);
    const own = uses.filter((use) => use.file === file && use.key === id);
    assert.deepEqual(own, []);
});
