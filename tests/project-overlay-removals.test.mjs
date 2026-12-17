// A project's removed records leave the overlay copy and the build still passes with one player and
// one enemy kept; removing every player is refused and the repository's files are never touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
    copyFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
    resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/project-overlay-removals.json' with { type: 'json' };
import {
    ExpandGameTokens,
    OverlayConfig,
    OverlayFolders,
} from '../tools/project-overlay-config.mjs';
import { CopyShadowSource } from '../tools/lib/overlaySource.mjs';
import { BuildProjectOverlay } from '../tools/project-overlay.mjs';
import { RemovalScrubbers } from '../tools/project-overlay-removals.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), fixture.rootStep);
const config = OverlayConfig();
const separator = config.words.pathSeparator;

function expanded(path)
{
    return ExpandGameTokens(path, config.gameId);
}

function pathIn(folder, repoPath)
{
    return join(folder, ...expanded(repoPath).split(separator));
}

function readJson(folder, repoPath)
{
    return JSON.parse(readFileSync(pathIn(folder, repoPath), fixture.encoding));
}

function treeHash(folder)
{
    const hash = createHash(fixture.hashName);
    for (const name of readdirSync(folder, { recursive: true }).map(String).sort())
    {
        const file = join(folder, name);
        if (statSync(file).isFile())
        {
            hash.update(name).update(readFileSync(file));
        }
    }
    return hash.digest(fixture.hashEncoding);
}

function idsOf(rows)
{
    return rows.map((row) => row.id);
}

function blankRemovals(keep)
{
    const removedRecords = {};
    for (const kind of Object.keys(fixture.keep))
    {
        const kept = keep?.[kind] ?? fixture.keep[kind];
        removedRecords[kind] = idsOf(readJson(ROOT, fixture.files[kind]))
            .filter((id) => !kept.includes(id));
    }
    return { removedRecords };
}

function stubStep(root, step, folders)
{
    mkdirSync(folders.out, { recursive: true });
    return Promise.resolve(null);
}

// The tool files the removals read from the repository root.
function copyExtras(tempRoot)
{
    for (const file of fixture.extraCopies)
    {
        const target = join(tempRoot, ...file.split(separator));
        mkdirSync(dirname(target), { recursive: true });
        copyFileSync(join(ROOT, ...file.split(separator)), target);
    }
}

function withTempRoot(run)
{
    return async () =>
    {
        const tempRoot = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
        CopyShadowSource(ROOT, config.shadowPrefixes, tempRoot);
        copyExtras(tempRoot);
        try
        {
            await run(tempRoot);
        }
        finally
        {
            rmSync(tempRoot, { recursive: true, force: true });
        }
    };
}

test(fixture.names.built, async () =>
{
    const gameFolder = pathIn(ROOT, config.shadowPrefixes[0]);
    const before = treeHash(gameFolder);
    const folders = OverlayFolders(ROOT, fixture.projectId);
    try
    {
        await BuildProjectOverlay({
            root: ROOT,
            projectId: fixture.projectId,
            payload: blankRemovals(),
        });
        const built = readFileSync(join(folders.out, fixture.builtModule), fixture.encoding);
        assert.ok(built.includes(fixture.keptEnemyProbe));
        assert.equal(built.includes(fixture.removedEnemyProbe), false);
        assert.equal(treeHash(gameFolder), before);
    }
    finally
    {
        rmSync(folders.base, { recursive: true, force: true });
    }
});

test(fixture.names.copy, withTempRoot(async (tempRoot) =>
{
    await BuildProjectOverlay({
        root: tempRoot,
        projectId: fixture.projectId,
        payload: blankRemovals(),
        runStep: stubStep,
    });
    const sourceDir = OverlayFolders(tempRoot, fixture.projectId).source;
    for (const kind of Object.keys(fixture.keep))
    {
        const kept = idsOf(readJson(sourceDir, fixture.files[kind]));
        assert.deepEqual(kept, fixture.keep[kind], kind);
    }
    const enemies = idsOf(readJson(sourceDir, fixture.files.enemies));
    assert.deepEqual(enemies, [fixture.keptEnemyProbe]);
    const sheet = fixture.files.sheet.replace(fixture.idToken, fixture.removedEnemyProbe);
    assert.equal(existsSync(pathIn(sourceDir, sheet)), false);
}));

test(fixture.names.players, withTempRoot(async (tempRoot) =>
{
    const payload = blankRemovals({ character: [] });
    await assert.rejects(BuildProjectOverlay({
        root: tempRoot,
        projectId: fixture.projectId,
        payload,
        runStep: stubStep,
    }));
    assert.equal(existsSync(OverlayFolders(tempRoot, fixture.projectId).base), false);
}));

test(fixture.names.unknown, withTempRoot(async (tempRoot) =>
{
    const payload = { removedRecords: { [fixture.unknownKind]: [fixture.playerId] } };
    await assert.rejects(BuildProjectOverlay({
        root: tempRoot,
        projectId: fixture.projectId,
        payload,
        runStep: stubStep,
    }));
}));

test(fixture.names.scrubbers, () =>
{
    for (const row of fixture.scrubCases)
    {
        const document = structuredClone(row.document);
        RemovalScrubbers[row.action](document, new Set(row.ids), row);
        assert.deepEqual(document, row.expected, row.action);
    }
});
