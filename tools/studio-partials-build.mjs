#!/usr/bin/env node
// tools/studio-partials-build.mjs — compiles standalone `.html` MVC partial views under
// `tools/score-studio/studio/kit/partials/` into `partials.generated.json` for synchronous
// zero-fetch consumption in both Score Studio browser views and headless Node unit tests.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    EXT_KEYS,
    GetPathConfig,
    GetRepoFolder,
    GetRepoPath,
    PATH_TOKENS,
    PathHasExtension,
    REPO_FOLDER_KEYS,
    REPO_PATH_KEYS,
} from '../src/model/pathRegistry.js';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), PATH_TOKENS.parentDir);
const PATH_CFG = GetPathConfig();
const {
    encoding: FILE_ENCODING,
    numbers: PATH_NUMS,
    extensions: PATH_EXTS,
    prefixes: PATH_PREFIXES,
} = PATH_CFG;

const PARTIALS_DIR = resolve(ROOT_DIR, GetRepoFolder(REPO_FOLDER_KEYS.studioPartialsDir));
const OUT_FILE = resolve(ROOT_DIR, GetRepoPath(REPO_PATH_KEYS.studioPartialsRegistry));

function toPartialKey(fileName)
{
    const stem = fileName.slice(PATH_NUMS.zero, -PATH_EXTS.html.length);
    const cleaned = stem.startsWith(PATH_PREFIXES.ignoredFile)
        ? stem.slice(PATH_NUMS.one)
        : stem;
    return cleaned[PATH_NUMS.zero].toLowerCase() + cleaned.slice(PATH_NUMS.one);
}

export function BuildStudioPartials()
{
    const files = readdirSync(PARTIALS_DIR)
        .filter(name => PathHasExtension(name, EXT_KEYS.html))
        .sort();
    const templates = {};
    for (const fileName of files)
    {
        const key = toPartialKey(fileName);
        templates[key] = readFileSync(resolve(PARTIALS_DIR, fileName), FILE_ENCODING).trim();
    }
    writeFileSync(
        OUT_FILE,
        `${JSON.stringify(templates, null, PATH_NUMS.jsonIndent)}\n`,
        FILE_ENCODING,
    );
    return {
        count: files.length,
        keys: Object.keys(templates),
        outFile: OUT_FILE,
    };
}

const isCli = process.argv[PATH_NUMS.one]
    && resolve(process.argv[PATH_NUMS.one]) === fileURLToPath(import.meta.url);
if (isCli)
{
    const result = BuildStudioPartials();
    console.log(
        `studio-partials-build: compiled ${result.count} partial views -> ${result.outFile}`,
    );
}
