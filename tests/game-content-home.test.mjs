// The game's content lives in one folder; old paths resolve through the alias map only.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
    GameContentDir,
    GameContentPath,
    GameIdFromArgs,
    ResolvePathAlias,
    TextAtOldPaths,
} from '../tools/lib/gamePaths.mjs';
import EXPECTED from './fixtures/game-content-home.json' with { type: 'json' };

const ROOT = fileURLToPath(new URL(EXPECTED.repoRoot, import.meta.url));

function trackedFilesNaming(text)
{
    const output = execFileSync(
        EXPECTED.git.command,
        [
            EXPECTED.git.directoryFlag,
            ROOT,
            ...EXPECTED.git.listFilesContaining,
            text,
        ],
        { encoding: EXPECTED.git.encoding },
    );
    return output.split(EXPECTED.git.lineBreak).filter(Boolean);
}

function isHistory(file)
{
    return EXPECTED.historyFiles.some((entry) => file === entry || file.startsWith(entry));
}

test(EXPECTED.testNames.gameFlag, () =>
{
    assert.equal(GameIdFromArgs([]), EXPECTED.defaultGame);
    assert.equal(
        GameIdFromArgs([
            EXPECTED.gameFlag,
            EXPECTED.otherGame,
        ]),
        EXPECTED.otherGame,
    );
    assert.throws(() => GameIdFromArgs([EXPECTED.gameFlag]));
});

test(EXPECTED.testNames.ownFolder, () =>
{
    assert.equal(GameContentPath(), EXPECTED.defaultContentPath);
    assert.equal(GameContentPath(EXPECTED.otherGame), EXPECTED.otherContentPath);
    assert.ok(existsSync(GameContentDir(ROOT)));
    assert.ok(!existsSync(join(ROOT, EXPECTED.retiredFolder)));
});

test(EXPECTED.testNames.alias, () =>
{
    assert.equal(ResolvePathAlias(EXPECTED.oldPath), EXPECTED.newPath);
    assert.equal(ResolvePathAlias(EXPECTED.unaliasedPath), EXPECTED.unaliasedPath);
});

test(EXPECTED.testNames.oldPathText, () =>
{
    assert.equal(TextAtOldPaths(EXPECTED.newPath), EXPECTED.oldPath);
    assert.equal(TextAtOldPaths(EXPECTED.unaliasedPath), EXPECTED.unaliasedPath);
});

test(EXPECTED.testNames.history, () =>
{
    const stale = trackedFilesNaming(EXPECTED.oldPathPattern).filter((file) => !isHistory(file));
    assert.deepEqual(
        stale,
        [],
        EXPECTED.staleMessage,
    );
});
