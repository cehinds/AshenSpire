#!/usr/bin/env node
// Compiles the JSON files the game's debugger reads into importable modules, because the bundle
// cannot read JSON. `node tools/debug-config.mjs` writes them; `--check` fails when one is stale.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WriteIfChanged } from './lib/writeIfChanged.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DEBUG_CONFIG_PATH = 'tools/debug-config.json';
const TEXT_ENCODING = 'utf8';
const CARRIAGE_RETURN_PATTERN = /\r/g;
const NO_TEXT = '';
const CHECK_FLAG = '--check';

function readJson(path)
{
    return JSON.parse(readFileSync(path, TEXT_ENCODING));
}

function moduleText(config, entry, root)
{
    const data = readJson(resolve(root, entry.source));
    const header = config.header.replace(config.sourceToken, entry.source);
    return `${header}export const ${entry.export} = ${JSON.stringify(data)};\n`;
}

/** The module file names this build owns, so the content build does not call them stray. */
export function DebugConfigModules(root = ROOT)
{
    return readJson(resolve(root, DEBUG_CONFIG_PATH)).modules.map((entry) => `${entry.module}.js`);
}

/** Writes every module, or in check mode throws when one is stale. */
export function CompileDebugConfig({ check = false, root = ROOT } = {})
{
    const config = readJson(resolve(root, DEBUG_CONFIG_PATH));
    config.modules.forEach((entry) =>
    {
        const text = moduleText(config, entry, root);
        const output = join(root, config.generatedFolder, `${entry.module}.js`);
        if (!check)
        {
            WriteIfChanged(output, text);
            return;
        }
        const current = existsSync(output) ? readFileSync(output, TEXT_ENCODING) : null;
        if (current === null || current.replace(CARRIAGE_RETURN_PATTERN, NO_TEXT) !== text)
        {
            throw new Error(`Stale ${entry.module}.js: run node tools/debug-config.mjs`);
        }
    });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
    CompileDebugConfig({ check: process.argv.slice(2).includes(CHECK_FLAG) });
}
