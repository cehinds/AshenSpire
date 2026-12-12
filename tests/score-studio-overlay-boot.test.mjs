// The real project's overlay content must never stop Studio from booting its card model.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
    cpSync,
    existsSync,
    mkdtempSync,
    readFileSync,
    rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
    resolve,
} from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/score-studio-overlay-boot.json' with { type: 'json' };
import { BuildProjectOverlay } from '../tools/project-overlay.mjs';
import { OverlayFolders } from '../tools/project-overlay-config.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.rootStep);

function copyInto(from, to)
{
    cpSync(from, to, {
        recursive: true,
        force: true,
    });
}

function assembleTree(folders)
{
    const tree = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    for (const folder of fixture.copyFolders)
    {
        copyInto(join(ROOT, folder), join(tree, folder));
    }
    for (const file of fixture.copyFiles)
    {
        copyInto(join(ROOT, file), join(tree, file));
    }
    const [engineFrom, engineTo] = fixture.overlayEngine;
    if (existsSync(join(folders.base, engineFrom)))
    {
        copyInto(join(folders.base, engineFrom), join(tree, engineTo));
    }
    for (const [from, to] of fixture.overlayCopies)
    {
        if (existsSync(join(folders.base, from)))
        {
            copyInto(join(folders.base, from), join(tree, to));
        }
    }
    return tree;
}

function probe(tree, extraEnv)
{
    const run = spawnSync(process.execPath, [join(tree, fixture.probe)], {
        cwd: tree,
        encoding: fixture.encoding,
        env: {
            ...process.env,
            PROBE_PATHNAME: fixture.pathname,
            PROBE_HREF: fixture.href,
            ...extraEnv,
        },
        maxBuffer: Number.MAX_SAFE_INTEGER,
    });
    assert.equal(run.status, 0, run.stderr);
    return JSON.parse(run.stdout.trim().split(fixture.lineBreak).at(-1));
}

async function withBuiltTree(context, check)
{
    const path = join(ROOT, fixture.snapshotFile);
    if (!existsSync(path))
    {
        context.skip(fixture.snapshotSkip);
        return;
    }
    const { snapshot } = JSON.parse(readFileSync(path, fixture.encoding));
    const payload = {};
    for (const field of fixture.overlayFields.filter((name) => name in snapshot))
    {
        payload[field] = snapshot[field];
    }
    const folders = OverlayFolders(ROOT, fixture.projectId);
    await BuildProjectOverlay({
        root: ROOT,
        projectId: fixture.projectId,
        payload,
    });
    const tree = assembleTree(folders);
    try
    {
        check(tree);
    }
    finally
    {
        rmSync(tree, {
            recursive: true,
            force: true,
        });
        rmSync(folders.base, {
            recursive: true,
            force: true,
        });
    }
}

test(fixture.names.boots, { timeout: fixture.timeout }, async (context) =>
{
    await withBuiltTree(context, (tree) =>
    {
        const result = probe(tree, {});
        assert.ok(result.classIds.includes(fixture.projectClass));
        assert.ok(result.scored > 0);
        assert.equal(result.unavailable, false);
    });
});

test(fixture.names.noKit, { timeout: fixture.timeout }, async (context) =>
{
    await withBuiltTree(context, (tree) =>
    {
        const result = probe(tree, { [fixture.dropKitsFlag]: fixture.flagOn });
        assert.ok(result.scored > 0);
        assert.equal(result.unavailable, true);
    });
});
