// tests/content-templates.test.mjs - content entries that extend a template build as full entries.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    cpSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    EXTENDS_KEY,
    ExtendsResolver,
    MergeOver,
} from '../src/config/extendsMerge.js';
import {
    CONTENT_TEMPLATES_PATH,
    ReadResolvedContent,
    ResolveContentEntries,
} from '../tools/lib/content-templates.mjs';
import {
    DEFAULT_PACK,
    check,
    write,
} from '../tools/character-sheets.mjs';

const TEXT_ENCODING = 'utf8';
const TESTS_FOLDER = dirname(fileURLToPath(import.meta.url));
const ROOT = join(TESTS_FOLDER, '..');
const CASES = readJson(join(TESTS_FOLDER, 'fixtures', 'content-templates.json'));
const TEMPLATES = readJson(join(ROOT, CONTENT_TEMPLATES_PATH));
const CHARACTERS_FILE = 'characters.json';
const PACK_FILES = [
    CHARACTERS_FILE,
    'enemyCards.json',
    'gear.json',
    'enemyRelics.json',
];
const SHEETS_FOLDER = 'characters';
const PROBLEM_KIND = 'cards';
const FILE_SEPARATOR = ': ';
const PLACEHOLDER = /\{(\w+)\}/g;

function readJson(location)
{
    return JSON.parse(readFileSync(location, TEXT_ENCODING));
}

function writeJson(path, value)
{
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function filled(code, fill)
{
    return TEMPLATES.messages[code].replace(PLACEHOLDER, (match, key) =>
    {
        return fill[key];
    });
}

// A scratch root whose templates.json holds only one case's templates.
function rootWithTemplates(templates)
{
    const root = mkdtempSync(join(tmpdir(), 'content-templates-'));
    const kind = {
        files: [CASES.problemFile],
        keyField: TEMPLATES.kinds[PROBLEM_KIND].keyField,
        templates,
    };
    writeJson(join(root, CONTENT_TEMPLATES_PATH), {
        messages: TEMPLATES.messages,
        kinds: { [PROBLEM_KIND]: kind },
    });
    return root;
}

function clonePack()
{
    const dir = mkdtempSync(join(tmpdir(), 'content-templates-pack-'));
    for (const file of PACK_FILES)
    {
        cpSync(join(DEFAULT_PACK, file), join(dir, file));
    }
    cpSync(join(DEFAULT_PACK, SHEETS_FOLDER), join(dir, SHEETS_FOLDER), { recursive: true });
    return dir;
}

test('MergeOver merges objects deep, replaces lists and drops notes and extends', () =>
{
    const { parent, child, expected } = CASES.merge;
    const merged = MergeOver(parent, child);
    assert.deepEqual(merged, expected);
    assert.equal(Object.hasOwn(merged, EXTENDS_KEY), false);
    assert.equal(JSON.stringify(merged), JSON.stringify(expected), 'own keys come first');
});

for (const found of CASES.problems)
{
    test(`${found.name} fails with the message from templates.json`, () =>
    {
        const root = rootWithTemplates(found.templates);
        try
        {
            const expected = CASES.problemFile + FILE_SEPARATOR + filled(found.code, found.fill);
            assert.throws(() =>
            {
                ResolveContentEntries(CASES.problemFile, found.entries, root);
            }, (error) =>
            {
                return error.message.split('\n').includes(expected);
            });
        }
        finally
        {
            rmSync(root, { recursive: true, force: true });
        }
    });
}

test('every template in templates.json resolves with no problem', () =>
{
    for (const [kindName, kind] of Object.entries(TEMPLATES.kinds))
    {
        const resolver = new ExtendsResolver(kind.templates);
        for (const id of resolver.TemplateIds())
        {
            assert.deepEqual(resolver.Template(id).problems, [], `${kindName}.${id}`);
        }
    }
});

test('templated card and relic entries resolve through the content files', () =>
{
    for (const { path, entries, expected } of CASES.templatedFiles)
    {
        const [resolved] = ResolveContentEntries(path, entries);
        assert.equal(Object.hasOwn(resolved, EXTENDS_KEY), false, path);
        for (const [key, value] of Object.entries(expected))
        {
            assert.deepEqual(resolved[key], value, `${path} ${key}`);
        }
    }
});

test('ReadResolvedContent reads a templated file the way the build sees it', () =>
{
    const root = mkdtempSync(join(tmpdir(), 'content-templates-read-'));
    cpSync(join(ROOT, CONTENT_TEMPLATES_PATH), join(root, CONTENT_TEMPLATES_PATH));
    for (const { path, entries } of CASES.templatedFiles)
    {
        writeJson(join(root, path), entries);
        const expected = ResolveContentEntries(path, entries, root);
        assert.deepEqual(ReadResolvedContent(path, root), expected, path);
    }
    rmSync(root, {
        recursive: true,
        force: true,
    });
});

test('files no kind names and entries without extends pass through untouched', () =>
{
    const { path, entries } = CASES.templatedFiles[0];
    assert.equal(ResolveContentEntries(CASES.untemplatedPath, entries), entries);
    const plain = entries.map((entry) =>
    {
        return { id: entry.id };
    });
    assert.equal(ResolveContentEntries(path, plain), plain);
});

test('a templated enemy sheet builds a row and keeps its short form on write', () =>
{
    const { sheet, expectedRow, expectedTier } = CASES.enemySheet;
    const dir = clonePack();
    const sheetPath = join(dir, SHEETS_FOLDER, `${sheet.id}.json`);
    try
    {
        writeJson(sheetPath, sheet);
        assert.deepEqual(write(dir).problems, []);
        const rows = readJson(join(dir, CHARACTERS_FILE));
        const row = rows.find((candidate) =>
        {
            return candidate.id === sheet.id;
        });
        assert.deepEqual(row.tags, expectedRow.tags);
        assert.deepEqual(row.levelProfile, expectedRow.levelProfile);
        assert.equal(row.enemy.poiseMax, expectedRow.poiseMax);
        const saved = JSON.parse(readFileSync(sheetPath, TEXT_ENCODING));
        const { derived, ...authored } = saved;
        assert.deepEqual(authored, sheet);
        assert.equal(derived.tier, expectedTier);
        assert.deepEqual(check(dir), []);
    }
    finally
    {
        rmSync(dir, { recursive: true, force: true });
    }
});
