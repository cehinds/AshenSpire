// tools/rewards-studio-save.mjs — local repo read/write helpers for Visual Rewards & Loot Table Designer.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const BALANCE_REWARDS_PATH = 'content/source/balanceRewards.json';
const CORE_REWARDS_PATH = 'games/ashenspire/packs/core/rewards.json';
const MODULE_REWARDS_PATH = 'engine/modules/rewards/defaults.json';

function readJson(rootDir, relPath)
{
    const full = resolve(rootDir, relPath);
    return existsSync(full) ? JSON.parse(readFileSync(full, 'utf8')) : null;
}

export function ReadRewardsStudioConfig(rootDir)
{
    return {
        balanceRewards: readJson(rootDir, BALANCE_REWARDS_PATH) || {},
        coreRewards: readJson(rootDir, CORE_REWARDS_PATH) || {},
        moduleRewards: readJson(rootDir, MODULE_REWARDS_PATH) || {},
    };
}

export function SaveRewardsStudioConfig(rootDir, payload = {}, { rebuild = true } = {})
{
    const written = [];
    if (payload.balanceRewards && typeof payload.balanceRewards === 'object')
    {
        writeFileSync(
            resolve(rootDir, BALANCE_REWARDS_PATH),
            `${JSON.stringify(payload.balanceRewards, null, 2)}\n`,
            'utf8',
        );
        written.push(BALANCE_REWARDS_PATH);
    }
    if (payload.coreRewards && typeof payload.coreRewards === 'object')
    {
        writeFileSync(
            resolve(rootDir, CORE_REWARDS_PATH),
            `${JSON.stringify(payload.coreRewards, null, 2)}\n`,
            'utf8',
        );
        written.push(CORE_REWARDS_PATH);
    }
    if (payload.moduleRewards && typeof payload.moduleRewards === 'object')
    {
        writeFileSync(
            resolve(rootDir, MODULE_REWARDS_PATH),
            `${JSON.stringify(payload.moduleRewards, null, 2)}\n`,
            'utf8',
        );
        written.push(MODULE_REWARDS_PATH);
    }

    const rebuilt = [];
    const errors = [];
    if (rebuild)
    {
        for (const args of [['tools/content-build.mjs'], ['tools/game-config.mjs', 'build']])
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
