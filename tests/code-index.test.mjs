// The code index (tools/code-index.mjs): the scanner reads tables, lists and call sites out of
// source text, and docs/score-studio/code-index.json matches what the scan writes today.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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
