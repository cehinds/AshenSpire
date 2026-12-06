#!/usr/bin/env node
// code-index.mjs: writes docs/score-studio/code-index.json, the map from each effect op, trigger
// event, status, schema and kind to the code that handles it, by anchors that survive edits.
// --check fails when the file is stale; --root <dir> scans another copy of the tree.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BuildIndex } from './code-index/buildIndex.js';

const ROOT_FLAG = '--root';
const DEFAULT_ROOT = fileURLToPath(new URL('..', import.meta.url));
const rootAt = process.argv.indexOf(ROOT_FLAG);
const ROOT = rootAt === -1
    ? DEFAULT_ROOT
    : resolve(process.argv[rootAt + 1]);
const CONFIG_FILE = 'tools/code-index.config.json';
const CHECK_FLAG = '--check';
const JSON_INDENT = 2;
const FAIL_EXIT = 1;

function textOf(document)
{
    return `${JSON.stringify(document, null, JSON_INDENT)}\n`;
}

function readExisting(path)
{
    try
    {
        return readFileSync(path, 'utf8');
    }
    catch
    {
        return null;
    }
}

const config = JSON.parse(readFileSync(join(ROOT, CONFIG_FILE), 'utf8'));
const outputPath = join(ROOT, config.output);
const fresh = textOf(await BuildIndex(config, ROOT));

if (process.argv.includes(CHECK_FLAG))
{
    if (readExisting(outputPath) === fresh)
    {
        console.log(`code-index: ${config.output} is current`);
    }
    else
    {
        console.error(`code-index: ${config.output} is stale; run npm run code:index`);
        process.exitCode = FAIL_EXIT;
    }
}
else
{
    writeFileSync(outputPath, fresh);
    console.log(`code-index: wrote ${config.output}`);
}
