// content-build takes --source-root and --out-root: an overlay copy builds the same modules as the
// repository, an edit changes only the copy's output, and no write leaves the overlay folders.
import test from 'node:test';
import assert from 'node:assert/strict';
import {

    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    statSync,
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
import fixture from './fixtures/project-overlay-content-build.json' with { type: 'json' };
import {
    ExpandGameTokens,
    OverlayConfig,
} from '../tools/project-overlay-config.mjs';
import { CopyShadowSource } from '../tools/lib/overlaySource.mjs';
import {
    AssertWritable,
    OverlayRootsFromArgs,
    SourcePathFor,
    SourceRootFor,
} from '../tools/lib/overlayRoots.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.rootStep);
const config = OverlayConfig();
const lineBreakPattern = new RegExp(fixture.lineBreaks, fixture.lineBreakFlags);

function textOf(path)
{
    return readFileSync(path, fixture.encoding).replace(lineBreakPattern, fixture.lineBreak);
}

function filesUnder(folder)
{
    return readdirSync(folder, { recursive: true })
        .map(String)
        .filter((name) => statSync(join(folder, name)).isFile());
}

function buildArgs(tempDir)
{
    return [
        fixture.tool,
        fixture.flags.source,
        join(tempDir, fixture.folders.source),
        fixture.flags.out,
        join(tempDir, fixture.folders.out),
    ];
}

function buildCopy(edit)
{
    const tempDir = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    const sourceDir = join(tempDir, fixture.folders.source);
    CopyShadowSource(ROOT, config.shadowPrefixes, sourceDir);
    edit?.(sourceDir);
    const run = spawnSync(process.execPath, buildArgs(tempDir), {
        cwd: ROOT,
        encoding: fixture.encoding,
    });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    return tempDir;
}

function editCopy(sourceDir)
{
    const editPath = join(
        sourceDir,
        ...ExpandGameTokens(fixture.edit.path, config.gameId).split(config.words.pathSeparator),
    );
    const edited = textOf(editPath).replace(fixture.edit.find, fixture.edit.replace);
    writeFileSync(editPath, edited);
}

test(fixture.names.identical, () =>
{
    const tempDir = buildCopy();
    try
    {
        const outDir = join(tempDir, fixture.folders.out);
        const written = filesUnder(outDir);
        assert.ok(written.length > 0);
        for (const name of written)
        {
            assert.equal(textOf(join(outDir, name)), textOf(join(ROOT, name)), name);
        }
    }
    finally
    {
        rmSync(tempDir, { recursive: true, force: true });
    }
});

test(fixture.names.edited, () =>
{
    const tempDir = buildCopy(editCopy);
    try
    {
        const built = textOf(join(tempDir, fixture.folders.out, fixture.edit.module));
        assert.ok(built.includes(fixture.edit.marker));
        assert.equal(textOf(join(ROOT, fixture.edit.module)).includes(fixture.edit.marker), false);
    }
    finally
    {
        rmSync(tempDir, { recursive: true, force: true });
    }
});

test(fixture.names.routing, () =>
{
    const tempDir = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    try
    {
        const args = buildArgs(tempDir).slice(1);
        const roots = OverlayRootsFromArgs(args, ROOT);
        const shadowed = ExpandGameTokens(fixture.edit.path, config.gameId);
        assert.equal(SourceRootFor(roots, shadowed), roots.sourceRoot);
        assert.equal(SourceRootFor(roots, fixture.unrelatedRepoPath), ROOT);
        assert.equal(SourcePathFor(roots, shadowed).startsWith(roots.sourceRoot), true);
    }
    finally
    {
        rmSync(tempDir, { recursive: true, force: true });
    }
});

test(fixture.names.writes, () =>
{
    const tempDir = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    try
    {
        const roots = OverlayRootsFromArgs(buildArgs(tempDir).slice(1), ROOT);
        const inside = join(roots.outRoot, fixture.insideName);
        assert.equal(AssertWritable(roots, inside), inside);
        assert.throws(() => AssertWritable(roots, join(tempDir, fixture.outsideName)));
        assert.throws(() => AssertWritable(roots, join(ROOT, fixture.edit.module)));
        const plain = OverlayRootsFromArgs([], ROOT);
        const repoFile = join(ROOT, fixture.edit.module);
        assert.equal(AssertWritable(plain, repoFile), repoFile);
    }
    finally
    {
        rmSync(tempDir, { recursive: true, force: true });
    }
});

test(fixture.names.needsBoth, () =>
{
    const run = spawnSync(process.execPath, fixture.sourceFlagOnly, {
        cwd: ROOT,
        encoding: fixture.encoding,
    });
    assert.notEqual(run.status, 0);
});

test(fixture.names.plain, () =>
{
    const roots = OverlayRootsFromArgs([], ROOT);
    assert.equal(roots.overlay, false);
    assert.equal(roots.sourceRoot, ROOT);
    assert.equal(roots.outRoot, ROOT);
});
