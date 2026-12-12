// game-config takes --source-root and --out-root: an overlay copy builds the repository's lock,
// a switched module changes only the copy's lock, and the repository is left as it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
    resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/project-overlay-game-config.json' with { type: 'json' };
import {
    ExpandGameTokens,
    OverlayConfig,
} from '../tools/project-overlay-config.mjs';
import { CopyShadowSource } from '../tools/lib/overlaySource.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.rootStep);
const config = OverlayConfig();
const lineBreakPattern = new RegExp(fixture.lineBreaks, fixture.lineBreakFlags);
const separator = config.words.pathSeparator;

function pathIn(folder, repoPath)
{
    const expanded = ExpandGameTokens(repoPath, config.gameId);
    return join(folder, ...expanded.split(separator));
}

function textOf(path)
{
    return readFileSync(path, fixture.encoding).replace(lineBreakPattern, fixture.lineBreak);
}

function buildCopy(edit)
{
    const tempDir = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    const sourceDir = join(tempDir, fixture.folders.source);
    CopyShadowSource(ROOT, config.shadowPrefixes, sourceDir);
    edit?.(sourceDir);
    const run = spawnSync(process.execPath, [
        fixture.tool,
        fixture.command,
        fixture.flags.source,
        sourceDir,
        fixture.flags.out,
        join(tempDir, fixture.folders.out),
    ], {
        cwd: ROOT,
        encoding: fixture.encoding,
    });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    return tempDir;
}

function switchModule(sourceDir)
{
    const editPath = pathIn(sourceDir, fixture.edit.path);
    writeFileSync(editPath, textOf(editPath).replace(fixture.edit.find, fixture.edit.replace));
}

test(fixture.names.same, () =>
{
    const tempDir = buildCopy();
    try
    {
        for (const output of fixture.outputs)
        {
            const built = textOf(pathIn(join(tempDir, fixture.folders.out), output));
            assert.equal(built, textOf(pathIn(ROOT, output)), output);
        }
    }
    finally
    {
        rmSync(tempDir, { recursive: true, force: true });
    }
});

test(fixture.names.switched, () =>
{
    const repoLock = textOf(pathIn(ROOT, fixture.lockPath));
    const tempDir = buildCopy(switchModule);
    try
    {
        const built = textOf(pathIn(join(tempDir, fixture.folders.out), fixture.lockPath));
        assert.notEqual(built, repoLock);
        assert.equal(textOf(pathIn(ROOT, fixture.lockPath)), repoLock);
    }
    finally
    {
        rmSync(tempDir, { recursive: true, force: true });
    }
});

test(fixture.names.clean, () =>
{
    const run = spawnSync(fixture.gitCommand, fixture.gitArgs, { cwd: ROOT });
    assert.equal(run.status, 0);
});
