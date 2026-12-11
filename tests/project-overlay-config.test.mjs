// The project overlay registry reads cleanly: kinds match the start options, paths exist, and the
// registry holds no game name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/project-overlay-config.json' with { type: 'json' };
import {
    ExpandGameTokens,
    OverlayConfig,
    OverlayRegistry,
    RemovalRecordKinds,
} from '../tools/project-overlay-config.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.rootStep);
const config = OverlayConfig();
const tokenPattern = new RegExp(fixture.tokenPattern);

function repoPaths()
{
    const kinds = Object.values(config.removals);
    const removalFiles = kinds.flatMap((kind) => kind.files);
    const referenced = kinds.flatMap((kind) => kind.references.map((reference) => reference.file));
    const minimumFiles = kinds.filter((kind) => kind.minimum).flatMap((kind) => [
        kind.minimum.file,
        kind.minimum.valueFrom.file,
    ]);
    const servedFolders = config.servedPrefixes.map(
        (prefix) => prefix.slice(fixture.leadingSlash.length),
    );
    return [
        ...config.shadowPrefixes,
        ...config.allowedDraftRoots.map((root) => root.prefix),
        ...config.outputPrefixes,
        ...servedFolders,
        ...removalFiles.map((file) => file.path),
        ...referenced,
        ...minimumFiles,
        ...config.buildSteps.map((step) => step.tool),
    ];
}

test(fixture.names.kinds, () =>
{
    const registered = Object.entries(config.removals)
        .filter(([, kind]) => !kind.derived)
        .map(([name]) => name)
        .sort();
    assert.deepEqual(registered, RemovalRecordKinds().sort());
});

test(fixture.names.paths, () =>
{
    for (const path of repoPaths())
    {
        assert.equal(tokenPattern.test(path), false, path);
        assert.ok(existsSync(join(ROOT, path)), path);
    }
});

test(fixture.names.tokens, () =>
{
    const text = JSON.stringify(OverlayRegistry).toLowerCase();
    assert.equal(text.includes(config.gameId), false);
    const other = ExpandGameTokens(OverlayRegistry.shadowPrefixes.value[0], fixture.otherGameId);
    assert.ok(other.includes(fixture.otherGameId));
});

test(fixture.names.guard, () =>
{
    const run = spawnSync(process.execPath, fixture.guardArgs, {
        cwd: ROOT,
        encoding: fixture.encoding,
    });
    assert.equal(run.status, 0, run.stdout + run.stderr);
});
