// tests/studio-save-keyed.test.mjs - a Studio save through a keyed registry path updates that key
// only and creates no stray file. Values are data in tests/fixtures/studio-save-keyed.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import cases from './fixtures/studio-save-keyed.json' with { type: 'json' };
import { CopyRepoPath } from './helpers/keyed-repo.mjs';
import { GetRepoPath, REPO_PATH_KEYS } from '../src/model/pathRegistry.js';
import { ReadSettingsValue, ResolveSettingsTarget } from '../tools/lib/gameSettings.mjs';
import { ReadRewardsStudioConfig, SaveRewardsStudioConfig } from '../tools/rewards-studio-save.mjs';
import {
    ReadProgressionStudioConfig,
    SaveProgressionStudioConfig,
} from '../tools/progression-studio-save.mjs';

const { testNames } = cases;
const ROOT = join(import.meta.dirname, cases.repoRootFromTests);

function listFiles(dir)
{
    return readdirSync(dir, { recursive: true }).sort();
}

function checkKeyedSave({
    repoKey,
    key,
    read,
    save,
    payloadField,
})
{
    const path = GetRepoPath(repoKey);
    const temp = mkdtempSync(join(tmpdir(), cases.tempPrefix));
    try
    {
        CopyRepoPath(
            ROOT,
            temp,
            path,
        );
        const target = ResolveSettingsTarget(path, ROOT);
        const before = listFiles(temp);
        const document = { ...read(temp)[payloadField], ...cases.marker };
        save(
            temp,
            { [payloadField]: document },
            { rebuild: false },
        );
        assert.deepEqual(listFiles(temp), before);
        assert.deepEqual(ReadSettingsValue(temp, key), document);
        const moduleText = readFileSync(join(temp, target.file), cases.encoding);
        const others = Object.keys(JSON.parse(moduleText)).filter((name) => name !== key);
        assert.ok(others.length > 0);
        assert.ok(!listFiles(temp).some((name) => name.endsWith(cases.straySuffix + key)));
    }
    finally
    {
        rmSync(temp, { recursive: true, force: true });
    }
}

test(testNames.rewards, () =>
{
    checkKeyedSave({
        repoKey: REPO_PATH_KEYS.balanceRewards,
        key: cases.rewardsKey,
        read: ReadRewardsStudioConfig,
        save: SaveRewardsStudioConfig,
        payloadField: cases.readFields.rewards,
    });
});

test(testNames.progression, () =>
{
    checkKeyedSave({
        repoKey: REPO_PATH_KEYS.balanceLevels,
        key: cases.levelsKey,
        read: ReadProgressionStudioConfig,
        save: SaveProgressionStudioConfig,
        payloadField: cases.readFields.progression,
    });
});
