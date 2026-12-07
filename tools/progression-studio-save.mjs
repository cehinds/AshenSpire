// tools/progression-studio-save.mjs — local repo read/write helpers for Enemy Progression & CR.
import {
    existsSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
    GetPathConfig,
    GetPathGroup,
    GetRebuildCommands,
    GetRepoPath,
    PATH_GROUP_KEYS,
    PATH_TOKENS,
    REBUILD_DOMAIN_KEYS,
    REPO_PATH_KEYS,
} from '../src/model/pathRegistry.js';

const {
    encoding: FILE_ENCODING,
    numbers: PATH_NUMS,
    flags: PATH_FLAGS,
} = GetPathConfig();

const PROG_PATHS = Object.freeze({
    balanceLevels: GetRepoPath(REPO_PATH_KEYS.balanceLevels),
    charactersDefaults: GetRepoPath(REPO_PATH_KEYS.moduleCharactersDefaults),
    encounterFiles: GetPathGroup(PATH_GROUP_KEYS.encounterFiles),
});
const REBUILD_STEPS = GetRebuildCommands(REBUILD_DOMAIN_KEYS.progression);

function readJson(rootDir, relPath)
{
    const full = resolve(rootDir, relPath);
    return existsSync(full)
        ? JSON.parse(readFileSync(full, FILE_ENCODING))
        : null;
}

function writeJson(rootDir, relPath, doc)
{
    writeFileSync(
        resolve(rootDir, relPath),
        `${JSON.stringify(doc, null, PATH_NUMS.jsonIndent)}\n`,
        FILE_ENCODING,
    );
}

export function ReadProgressionStudioConfig(rootDir)
{
    const encounters = [];
    for (const rel of PROG_PATHS.encounterFiles)
    {
        const rows = readJson(rootDir, rel);
        if (Array.isArray(rows))
        {
            encounters.push(...rows);
        }
    }
    return {
        balanceLevels: readJson(rootDir, PROG_PATHS.balanceLevels) || {},
        charactersDefaults: readJson(rootDir, PROG_PATHS.charactersDefaults) || {},
        encounters,
    };
}

export function SaveProgressionStudioConfig(
    rootDir,
    payload = {},
    { rebuild = PATH_FLAGS.yes } = {},
)
{
    const written = [];
    if (payload.balanceLevels)
    {
        writeJson(rootDir, PROG_PATHS.balanceLevels, payload.balanceLevels);
        written.push(PROG_PATHS.balanceLevels);
    }
    if (payload.charactersDefaults)
    {
        writeJson(rootDir, PROG_PATHS.charactersDefaults, payload.charactersDefaults);
        written.push(PROG_PATHS.charactersDefaults);
    }
    const rebuilt = [];
    const errors = [];
    if (rebuild)
    {
        for (const args of REBUILD_STEPS)
        {
            const cmdArgs = [resolve(rootDir, args[PATH_NUMS.zero]), ...args.slice(PATH_NUMS.one)];
            const run = spawnSync(process.execPath, cmdArgs, {
                cwd: rootDir,
                encoding: FILE_ENCODING,
            });
            const stepName = args.join(PATH_TOKENS.space);
            if (run.status === PATH_NUMS.zero)
            {
                rebuilt.push(stepName);
            }
            else
            {
                const rawMsg = run.stderr || run.stdout || `Exit ${run.status}`;
                errors.push({
                    step: stepName,
                    message: rawMsg.trim().slice(PATH_NUMS.zero, PATH_NUMS.errorPreviewChars),
                });
            }
        }
    }
    return { written, rebuilt, errors };
}
