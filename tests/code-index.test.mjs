// The code index (tools/code-index.mjs): the scanner reads tables, lists and call sites out of
// source text, and docs/score-studio/code-index.json matches what the scan writes today.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
    cpSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ResolveLine } from '../tools/code-index/resolveLine.js';
import { Tokenize } from '../tools/code-index/tokens.js';
import {
    CallStrings,
    ComparedStrings,
    EnclosingSymbol,
    FindDeclaration,
    ListStrings,
    RecordIds,
    TableKeys,
} from '../tools/code-index/scanSource.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CONFIG_FILE = 'tools/code-index.config.json';
const TABLE_SOURCE = [
    'export const TABLE = Object.freeze({',
    '    alpha: (ctx) => { return /[{]/.test(ctx) ? `x${ctx}{` : "}"; },',
    '    \'beta\': { nested: 1 },',
    '    gamma(ctx) { return 2; },',
    '    delta,',
    '});',
].join('\n');
const NO_ENTRIES = 0;

function keysOf(source, name)
{
    const tokens = Tokenize(source);
    return TableKeys(tokens, FindDeclaration(tokens, name));
}

test('a table gives its own keys and their lines, not the nested ones', () =>
{
    assert.deepEqual(
        keysOf(TABLE_SOURCE, 'TABLE'),
        [
            { name: 'alpha', line: 2 },
            { name: 'beta', line: 3 },
            { name: 'gamma', line: 4 },
            { name: 'delta', line: 5 },
        ],
    );
});

test('a list gives the strings written in it', () =>
{
    const tokens = Tokenize('const LIST = [\n  \'one\', \'two\',\n  ...OTHER,\n  [\'deep\'],\n];');
    assert.deepEqual(
        ListStrings(tokens, FindDeclaration(tokens, 'LIST')),
        [
            { name: 'one', line: 2 },
            { name: 'two', line: 2 },
        ],
    );
});

test('a call with a string first, or after one plain argument, is a site', () =>
{
    const source = [
        'function run(ctx) {',
        '  ctx.emit(\'first\', {});',
        '  emitEvent(ctx, "second");',
        '  other(\'third\');',
        '  ctx.emit(computed);',
        '}',
    ].join('\n');
    const sites = CallStrings(Tokenize(source), ['emit', 'emitEvent']);
    assert.deepEqual(
        sites.map(site => [site.name, site.line]),
        [['first', 2], ['second', 3]],
    );
});

test('a comparison and a case name the string, and a site knows its function', () =>
{
    const source = [
        'function react(event) {',
        '  if (event.type === \'hit\') { return 1; }',
        '  switch (event.kind) { case \'miss\': return 2; }',
        '  return event.type !== \'skip\';',
        '}',
    ].join('\n');
    const tokens = Tokenize(source);
    const sites = ComparedStrings(tokens, ['type']);
    assert.deepEqual(sites.map(site => site.name), ['hit', 'miss']);
    assert.equal(EnclosingSymbol(tokens, sites[0].at), 'react');
});

test('a JSON list gives each record id and its line', () =>
{
    const text = JSON.stringify(
        { rows: [{ id: 'a', n: { id: 'inner' } }, { id: 'b' }] },
        null,
        2,
    );
    assert.deepEqual(
        RecordIds(Tokenize(text), 'rows', 'id').map(record => record.name),
        ['a', 'b'],
    );
});

test('a template literal with braces and a regex do not confuse the depth', () =>
{
    const keys = keysOf('const T = {\n a: `${{ x: 1 }.x}`,\n b: /}/g,\n c: 1 / 2,\n};', 'T');
    assert.deepEqual(keys.map(entry => entry.name), ['a', 'b', 'c']);
});

test('docs/score-studio/code-index.json is what the scan writes today', () =>
{
    const output = execFileSync(
        process.execPath,
        ['tools/code-index.mjs', '--check'],
        {
            cwd: ROOT,
            encoding: 'utf8',
        },
    );
    assert.match(output, /is current/);
});

test('every effect op the schema names has a handler or a dispatcher in the index', () =>
{
    const config = JSON.parse(readFileSync(new URL(`../${CONFIG_FILE}`, import.meta.url), 'utf8'));
    const index = JSON.parse(readFileSync(new URL(`../${config.output}`, import.meta.url), 'utf8'));
    const ops = Object.entries(index.indexes.op);
    assert.ok(ops.length > NO_ENTRIES);
    for (const [op, places] of ops)
    {
        assert.ok(
            places.some(place => place.role === 'handler' || place.role === 'dispatcher'),
            `${op} has no handler or dispatcher`,
        );
    }
});

const COPIED = ['src', 'engine', 'content', 'games', 'package.json', 'tools/code-index.config.json'];
const COPIED_EDITORS = 'tools/score-studio/studio/workspace/inspector';
const SHIFTED_FILES = ['src/model/schemas.js', 'src/engine/actions.js', 'src/engine/triggers.js'];
const SHIFT_LINES = 7;
const NEWLINE = String.fromCharCode(10);
const BLANK = NEWLINE.repeat(SHIFT_LINES);

function runIndex(root, ...flags)
{
    return execFileSync(
        process.execPath,
        ['tools/code-index.mjs', '--root', root, ...flags],
        {
            cwd: ROOT,
            encoding: 'utf8',
        },
    );
}

function copyScannedTree(target)
{
    COPIED.forEach(path => cpSync(join(ROOT, path), join(target, path), { recursive: true }));
    cpSync(join(ROOT, COPIED_EDITORS), join(target, COPIED_EDITORS), { recursive: true });
    cpSync(join(ROOT, 'docs'), join(target, 'docs'), { recursive: true });
}

test('lines added above scanned code keep --check passing and the anchors finding their lines', () =>
{
    const copy = mkdtempSync(join(tmpdir(), 'code-index-'));
    try
    {
        copyScannedTree(copy);
        runIndex(copy);
        const index = JSON.parse(readFileSync(join(copy, 'docs/score-studio/code-index.json'), 'utf8'));
        const handler = index.indexes.op.damage.find(place => place.role === 'handler');
        const before = ResolveLine(readFileSync(join(copy, handler.file), 'utf8'), handler.anchor);
        SHIFTED_FILES.forEach((file) =>
        {
            const path = join(copy, file);
            writeFileSync(path, BLANK + readFileSync(path, 'utf8'));
        });
        assert.match(runIndex(copy, '--check'), /is current/);
        const after = ResolveLine(readFileSync(join(copy, handler.file), 'utf8'), handler.anchor);
        assert.equal(after, before + SHIFT_LINES);
    }
    finally
    {
        rmSync(copy, { recursive: true, force: true });
    }
});

const ENGINE_FILE = 'src/engine/actions.js';
const VOCAB_FILES = [
    'games/ashenspire/rules/vocab/actions.json',
    'src/content/generated/ruleVocab.js',
];

// Renames in the engine and its vocabulary (source and compiled), so it still loads.
function renameInCopy(copy, file, from, to)
{
    const path = join(copy, file);
    const text = readFileSync(path, 'utf8');
    assert.ok(text.includes(from), `${file} no longer holds ${from}`);
    writeFileSync(path, text.replace(from, to));
}

test('a renamed op handler still fails --check, since that is real drift', () =>
{
    const copy = mkdtempSync(join(tmpdir(), 'code-index-'));
    try
    {
        copyScannedTree(copy);
        renameInCopy(copy, ENGINE_FILE, '    retain: (ctx', '    retainRenamed: (ctx');
        for (const file of VOCAB_FILES)
        {
            renameInCopy(copy, file, '"id": "retain"', '"id": "retainRenamed"');
            renameInCopy(copy, file, '"handler": "retain"', '"handler": "retainRenamed"');
        }
        assert.throws(
            () => runIndex(copy, '--check'),
            error => String(error.stderr).includes('gone: op:retain '),
        );
    }
    finally
    {
        rmSync(copy, { recursive: true, force: true });
    }
});

const STATUS_FILE = 'games/ashenspire/packs/base-cards/statuses.json';
const NEW_FEATURE_FILE = 'games/ashenspire/content/features/modifiers/fixtureNew.json';
const NEW_FEATURE = {
    id: 'fixtureNew',
    statusId: 'fixtureNewStatus',
    legacyCode: {
        file: 'src/engine/statuses.js',
        symbol: 'applyStatus',
    },
};

test('a status added after the index was written does not fail --check', () =>
{
    const copy = mkdtempSync(join(tmpdir(), 'code-index-'));
    try
    {
        copyScannedTree(copy);
        runIndex(copy);
        writeFileSync(join(copy, NEW_FEATURE_FILE), JSON.stringify(NEW_FEATURE, null, 2));
        assert.match(runIndex(copy, '--check'), /is current/);
    }
    finally
    {
        rmSync(copy, { recursive: true, force: true });
    }
});

test('a status renamed after the index was written fails --check', () =>
{
    const copy = mkdtempSync(join(tmpdir(), 'code-index-'));
    try
    {
        copyScannedTree(copy);
        runIndex(copy);
        const path = join(copy, STATUS_FILE);
        const text = readFileSync(path, 'utf8');
        const [, firstId] = /"id": "([^"]+)"/.exec(text);
        writeFileSync(path, text.replace(`"id": "${firstId}"`, `"id": "${firstId}Renamed"`));
        assert.throws(
            () => runIndex(copy, '--check'),
            error => String(error.stderr).includes(`gone: status:${firstId} `),
        );
    }
    finally
    {
        rmSync(copy, { recursive: true, force: true });
    }
});

test('every anchor in the committed index resolves in the live files', () =>
{
    const config = JSON.parse(readFileSync(new URL(`../${CONFIG_FILE}`, import.meta.url), 'utf8'));
    const index = JSON.parse(readFileSync(new URL(`../${config.output}`, import.meta.url), 'utf8'));
    const texts = new Map();
    for (const places of Object.values(index.indexes).flatMap(Object.values))
    {
        for (const place of places)
        {
            if (!texts.has(place.file))
            {
                texts.set(place.file, readFileSync(join(ROOT, place.file), 'utf8'));
            }
            assert.notEqual(ResolveLine(texts.get(place.file), place.anchor), null, place.file);
        }
    }
});
