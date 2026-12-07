// tools/progression-studio-save.mjs — local repo read/write helpers for Enemy Progression & CR.
import {
    existsSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import pathsConfig from './systems-studio-paths.json' with { type: 'json' };

const {
    encoding,
    jsonIndent,
    errorPreviewChars,
    numbers: PATH_NUMS,
    flags: PATH_FLAGS,
    progression: progPaths,
} = pathsConfig;

function readJson(rootDir, relPath)
{
    const full = resolve(rootDir, relPath);
    return existsSync(full)
        ? JSON.parse(readFileSync(full, encoding))
        : null;
}

function writeJson(rootDir, relPath, doc)
{
    writeFileSync(
        resolve(rootDir, relPath),
        `${JSON.stringify(doc, null, jsonIndent)}\n`,
        encoding,
    );
}

export function ReadProgressionStudioConfig(rootDir)
{
    const encounters = progPaths.encounterFiles.flatMap(relPath =>
    {
        const rows = readJson(rootDir, relPath) || [];
        return rows.map(row => ({
            ...row,
            _file: relPath,
        }));
    });
    return {
        balanceLevels: readJson(rootDir, progPaths.balanceLevels) || {},
        charactersDefaults: readJson(rootDir, progPaths.charactersDefaults) || {},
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
    const targets = [
        [payload.balanceLevels, progPaths.balanceLevels],
        [payload.charactersDefaults, progPaths.charactersDefaults],
    ];
    for (const [doc, relPath] of targets)
    {
        if (doc && typeof doc === 'object')
        {
            writeJson(rootDir, relPath, doc);
            written.push(relPath);
        }
    }

    const rebuilt = [];
    const errors = [];
    if (rebuild)
    {
        for (const args of progPaths.rebuildSteps)
        {
            const cmdArgs = [resolve(rootDir, args[PATH_NUMS.zero]), ...args.slice(PATH_NUMS.one)];
            const run = spawnSync(process.execPath, cmdArgs, {
                cwd: rootDir,
                encoding,
            });
            const stepName = args.join(' ');
            if (run.status === PATH_NUMS.zero)
            {
                rebuilt.push(stepName);
            }
            else
            {
                const rawMsg = run.stderr || run.stdout || `Exit ${run.status}`;
                errors.push({
                    step: stepName,
                    message: rawMsg.trim().slice(PATH_NUMS.zero, errorPreviewChars),
                });
            }
        }
    }
    return {
        written,
        rebuilt,
        errors,
    };
}
