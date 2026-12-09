// tools/rewards-studio-save.mjs — local repo read/write helpers for Visual Rewards Designer.
import {
    existsSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
    GetPathConfig,
    GetRebuildCommands,
    GetRepoPath,
    PATH_TOKENS,
    REBUILD_DOMAIN_KEYS,
    REPO_PATH_KEYS,
} from '../src/model/pathRegistry.js';

const {
    encoding: FILE_ENCODING,
    numbers: PATH_NUMS,
    flags: PATH_FLAGS,
} = GetPathConfig();

const REWARD_PATHS = Object.freeze({
    balanceRewards: GetRepoPath(REPO_PATH_KEYS.balanceRewards),
    coreRewards: GetRepoPath(REPO_PATH_KEYS.coreRewards),
    moduleRewards: GetRepoPath(REPO_PATH_KEYS.moduleRewardsDefaults),
});
const REBUILD_STEPS = GetRebuildCommands(REBUILD_DOMAIN_KEYS.rewards);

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

export function ReadRewardsStudioConfig(rootDir)
{
    return {
        balanceRewards: readJson(rootDir, REWARD_PATHS.balanceRewards) || {},
        coreRewards: readJson(rootDir, REWARD_PATHS.coreRewards) || {},
        moduleRewards: readJson(rootDir, REWARD_PATHS.moduleRewards) || {},
    };
}

export function SaveRewardsStudioConfig(
    rootDir,
    payload = {},
    { rebuild = PATH_FLAGS.yes } = {},
)
{
    const written = [];
    if (payload.balanceRewards)
    {
        writeJson(rootDir, REWARD_PATHS.balanceRewards, payload.balanceRewards);
        written.push(REWARD_PATHS.balanceRewards);
    }
    if (payload.coreRewards)
    {
        writeJson(rootDir, REWARD_PATHS.coreRewards, payload.coreRewards);
        written.push(REWARD_PATHS.coreRewards);
    }
    if (payload.moduleRewards)
    {
        writeJson(rootDir, REWARD_PATHS.moduleRewards, payload.moduleRewards);
        written.push(REWARD_PATHS.moduleRewards);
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
