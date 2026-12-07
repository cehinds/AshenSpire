// tools/progression-studio-save.mjs — local repo read/write helpers for unified Enemy Progression & CR Editor.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const BALANCE_LEVELS_PATH = 'content/source/balanceLevels.json';
const CHARS_DEFAULTS_PATH = 'engine/modules/characters/defaults.json';
const ENCOUNTER_PATHS = Object.freeze([
    'content/source/wealdEncounters.json',
    'content/source/marchesEncounters.json',
    'content/source/reachEncounters.json',
]);

function readJson(rootDir, relPath)
{
    const full = resolve(rootDir, relPath);
    return existsSync(full) ? JSON.parse(readFileSync(full, 'utf8')) : null;
}

export function ReadProgressionStudioConfig(rootDir)
{
    const encounters = ENCOUNTER_PATHS.flatMap(relPath =>
    {
        const rows = readJson(rootDir, relPath) || [];
        return rows.map(row => ({ ...row, _file: relPath }));
    });
    return {
        balanceLevels: readJson(rootDir, BALANCE_LEVELS_PATH) || {},
        charactersDefaults: readJson(rootDir, CHARS_DEFAULTS_PATH) || {},
        encounters,
    };
}

export function SaveProgressionStudioConfig(rootDir, payload = {}, { rebuild = true } = {})
{
    const written = [];
    if (payload.balanceLevels && typeof payload.balanceLevels === 'object')
    {
        writeFileSync(
            resolve(rootDir, BALANCE_LEVELS_PATH),
            `${JSON.stringify(payload.balanceLevels, null, 2)}\n`,
            'utf8',
        );
        written.push(BALANCE_LEVELS_PATH);
    }
    if (payload.charactersDefaults && typeof payload.charactersDefaults === 'object')
    {
        writeFileSync(
            resolve(rootDir, CHARS_DEFAULTS_PATH),
            `${JSON.stringify(payload.charactersDefaults, null, 2)}\n`,
            'utf8',
        );
        written.push(CHARS_DEFAULTS_PATH);
    }

    const rebuilt = [];
    const errors = [];
    if (rebuild)
    {
        for (const args of [['tools/content-build.mjs'], ['tools/game-config.mjs', 'build'], ['tools/derived-tables.mjs']])
        {
            const run = spawnSync(process.execPath, [resolve(rootDir, args[0]), ...args.slice(1)], {
                cwd: rootDir,
                encoding: 'utf8',
            });
            if (run.status === 0)
            {
                rebuilt.push(args.join(' '));
            }
            else
            {
                errors.push({
                    step: args.join(' '),
                    message: (run.stderr || run.stdout || `Exit ${run.status}`).trim().slice(0, 500),
                });
            }
        }
    }
    return { written, rebuilt, errors };
}
