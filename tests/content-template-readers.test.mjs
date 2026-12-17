// Every tool and test that reads a templated content file sees what the game sees, extends filled in.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { CONTENT_TEMPLATES_PATH } from '../tools/lib/content-templates.mjs';

const TEXT_ENCODING = 'utf8';
const TESTS_FOLDER = dirname(fileURLToPath(import.meta.url));
const ROOT = join(TESTS_FOLDER, '..');
const RULES = readJson(join(TESTS_FOLDER, 'fixtures', 'content-template-readers.json'));
const TEMPLATES = readJson(join(ROOT, CONTENT_TEMPLATES_PATH));
const BACKSLASH = /\\/g;
const FORWARD_SLASH = '/';
const LINE_BREAK = /\r?\n/;
const LINE_SEPARATOR = ':';

function readJson(path)
{
    return JSON.parse(readFileSync(path, TEXT_ENCODING));
}

// File paths from templates.json, plus hints for reads that build the path from a name.
function templatedPaths()
{
    const paths = Object.values(TEMPLATES.kinds).flatMap((kind) =>
    {
        return kind.files ?? [kind.folder];
    });
    return [
        ...paths,
        ...RULES.pathHints,
    ];
}

function sourceFiles(folder)
{
    const entries = readdirSync(join(ROOT, folder), { withFileTypes: true });
    return entries.flatMap((entry) =>
    {
        const path = `${folder}${FORWARD_SLASH}${entry.name}`;
        if (entry.isDirectory())
        {
            return RULES.skipFolders.includes(entry.name)
                ? []
                : sourceFiles(path);
        }
        return RULES.extensions.includes(extname(entry.name))
            ? [path]
            : [];
    });
}

// A line that already calls the resolver reads through it, whatever else it reads.
function rawReadsIn(file, paths, call)
{
    const resolverCall = new RegExp(RULES.resolverCall);
    const lines = readFileSync(join(ROOT, file), TEXT_ENCODING).split(LINE_BREAK);
    return lines.flatMap((line, index) =>
    {
        const namesFile = paths.some((path) => line.includes(path));
        const rawRead = call.test(line) && !resolverCall.test(line);
        return namesFile && rawRead
            ? [`${file}${LINE_SEPARATOR}${index + 1}`]
            : [];
    });
}

test('no tool or test reads a templated content file raw unless it is listed', () =>
{
    const paths = templatedPaths();
    const call = new RegExp(RULES.rawReadCall);
    const self = relative(ROOT, fileURLToPath(import.meta.url)).replace(BACKSLASH, FORWARD_SLASH);
    const files = RULES.roots.flatMap((root) => sourceFiles(root));
    const offenders = files
        .filter((file) => file !== self && !Object.hasOwn(RULES.rawReaders, file))
        .flatMap((file) => rawReadsIn(file, paths, call));
    assert.deepEqual(offenders, []);
});

test('every listed raw reader still exists and still reads raw', () =>
{
    const paths = templatedPaths();
    const call = new RegExp(RULES.rawReadCall);
    for (const file of Object.keys(RULES.rawReaders))
    {
        assert.ok(rawReadsIn(file, paths, call).length > 0, file);
    }
});
