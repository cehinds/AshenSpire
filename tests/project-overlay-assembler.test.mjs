// BuildProjectOverlay copies the shadowed folders, applies a project's edits to the copy, runs the
// build steps and swaps the result in; the repository's own game files are never touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
    resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/project-overlay-assembler.json' with { type: 'json' };
import {
    ExpandGameTokens,
    OverlayConfig,
    OverlayFolders,
} from '../tools/project-overlay-config.mjs';
import { CopyShadowSource } from '../tools/lib/overlaySource.mjs';
import { BuildProjectOverlay } from '../tools/project-overlay.mjs';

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

function read(path)
{
    return readFileSync(path, fixture.encoding);
}

function treeHash(folder)
{
    const hash = createHash(fixture.hashName);
    const names = readdirSync(folder, { recursive: true }).map(String).sort();
    for (const name of names)
    {
        const file = join(folder, name);
        if (statSync(file).isFile())
        {
            hash.update(name).update(readFileSync(file));
        }
    }
    return hash.digest(fixture.hashEncoding);
}

function withTempRoot(run)
{
    return async () =>
    {
        const tempRoot = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
        CopyShadowSource(ROOT, config.shadowPrefixes, tempRoot);
        const repoHash = treeHash(pathIn(ROOT, config.shadowPrefixes[0]));
        try
        {
            await run(tempRoot);
            assert.equal(treeHash(pathIn(ROOT, config.shadowPrefixes[0])), repoHash);
        }
        finally
        {
            rmSync(tempRoot, { recursive: true, force: true });
        }
    };
}

function quietStep(root, step, folders)
{
    writeFileSync(join(folders.out, fixture.marker), step.tool);
    return Promise.resolve(null);
}

function stepWithOut(root, step, folders)
{
    mkdirSync(folders.out, { recursive: true });
    return quietStep(root, step, folders);
}

function failingStep()
{
    return Promise.resolve(fixture.stepFailure);
}

function editedStances()
{
    const text = read(pathIn(ROOT, fixture.stanceDraft.path));
    return text.replace(fixture.stanceDraft.find, fixture.stanceDraft.replace);
}

function build(tempRoot, payload, runStep = stepWithOut)
{
    return BuildProjectOverlay({
        root: tempRoot,
        projectId: fixture.projectId,
        payload,
        runStep,
    });
}

test(fixture.names.applied, withTempRoot(async (tempRoot) =>
{
    const cards = JSON.parse(read(pathIn(ROOT, fixture.cardPath)));
    const edited = {
        ...cards[0],
        name: cards[0].name + fixture.cardNameSuffix,
    };
    const result = await build(tempRoot, {
        gameContent: {
            [expanded(fixture.stanceDraft.path)]: editedStances(),
            [expanded(fixture.newFileDraft)]: fixture.emptyJson,
        },
        gameContentBases: {
            [expanded(fixture.stanceDraft.path)]: read(pathIn(ROOT, fixture.stanceDraft.path)),
        },
        customCards: [edited],
    });
    const sourceDir = OverlayFolders(tempRoot, fixture.projectId).source;
    assert.deepEqual(result.warnings, []);
    assert.equal(read(pathIn(sourceDir, fixture.stanceDraft.path)), editedStances());
    assert.ok(existsSync(pathIn(sourceDir, fixture.newFileDraft)));
    const copiedCards = JSON.parse(read(pathIn(sourceDir, fixture.cardPath)));
    assert.equal(copiedCards[0].name, edited.name);
    assert.equal(copiedCards.length, cards.length);
}));

test(fixture.names.failed, withTempRoot(async (tempRoot) =>
{
    await build(tempRoot, {});
    const folders = OverlayFolders(tempRoot, fixture.projectId);
    await assert.rejects(build(tempRoot, {}, failingStep));
    assert.ok(existsSync(join(folders.out, fixture.marker)));
    assert.equal(existsSync(folders.next), false);
}));

test(fixture.names.swapped, withTempRoot(async (tempRoot) =>
{
    await build(tempRoot, {});
    const folders = OverlayFolders(tempRoot, fixture.projectId);
    const stalePath = join(folders.base, fixture.marker);
    writeFileSync(stalePath, fixture.marker);
    await build(tempRoot, {});
    assert.equal(existsSync(stalePath), false);
    assert.ok(existsSync(join(folders.out, fixture.marker)));
    assert.equal(existsSync(folders.old), false);
}));

test(fixture.names.refused, withTempRoot(async (tempRoot) =>
{
    for (const path of fixture.draftsRefused)
    {
        const payload = { gameContent: { [expanded(path)]: fixture.emptyJson } };
        await assert.rejects(build(tempRoot, payload), path);
    }
    for (const projectId of fixture.badIds)
    {
        await assert.rejects(BuildProjectOverlay({ root: tempRoot, projectId, payload: {} }));
    }
    for (const payload of fixture.badPayloads)
    {
        await assert.rejects(build(tempRoot, payload));
    }
    const noAppliers = BuildProjectOverlay({
        root: tempRoot,
        projectId: fixture.projectId,
        payload: { gameContent: {} },
        appliers: {},
        runStep: stepWithOut,
    });
    await assert.rejects(noAppliers);
}));

test(fixture.names.lists, withTempRoot(async (tempRoot) =>
{
    await build(tempRoot, fixture.lists);
    const sourceDir = OverlayFolders(tempRoot, fixture.projectId).source;
    const decks = JSON.parse(read(pathIn(sourceDir, fixture.listFiles.customDecks)));
    assert.deepEqual(decks.customDecks, fixture.lists.customDecks);
    const loadouts = JSON.parse(read(pathIn(sourceDir, fixture.listFiles.loadouts)));
    assert.deepEqual(loadouts.loadouts, fixture.lists.loadouts);
}));

function toolsRun(tempRoot, payload)
{
    const tools = [];
    const record = async (root, step, folders) =>
    {
        tools.push(step.tool);
        return stepWithOut(root, step, folders);
    };
    return build(tempRoot, payload, record).then(() => tools);
}

test(fixture.names.sheets, withTempRoot(async (tempRoot) =>
{
    const without = await toolsRun(tempRoot, { gameContent: {} });
    assert.equal(without.includes(fixture.sheetsTool), false);
    const classText = read(pathIn(ROOT, fixture.classDraft));
    const withClass = await toolsRun(tempRoot, {
        gameContent: { [expanded(fixture.classDraft)]: classText },
    });
    assert.equal(withClass[0], fixture.sheetsTool);
}));

test(fixture.names.studioDrafts, withTempRoot(async (tempRoot) =>
{
    const { bundle, keyed } = fixture.studioDrafts;
    const bundleDraft = { ...JSON.parse(read(pathIn(ROOT, bundle.path))), [bundle.marker]: true };
    const gameContent = {
        [expanded(bundle.path)]: JSON.stringify(bundleDraft),
    };
    for (const key of keyed.keys)
    {
        gameContent[expanded(keyed.file) + fixture.keySeparator + key] = JSON.stringify(keyed.value);
    }
    await build(tempRoot, { gameContent });
    const sourceDir = OverlayFolders(tempRoot, fixture.projectId).source;
    assert.equal(JSON.parse(read(pathIn(sourceDir, bundle.path)))[bundle.marker], true);
    const settings = JSON.parse(read(pathIn(sourceDir, keyed.file)));
    for (const key of keyed.keys)
    {
        assert.deepEqual(settings[key], keyed.value);
    }
}));

test(fixture.names.concurrent, withTempRoot(async (tempRoot) =>
{
    let running = 0;
    let mostRunning = 0;
    const slowStep = async (root, step, folders) =>
    {
        running += 1;
        mostRunning = Math.max(mostRunning, running);
        await new Promise((done) => setTimeout(done, fixture.overlapDelayMs));
        running -= 1;
        return stepWithOut(root, step, folders);
    };
    const builds = Array.from(
        { length: fixture.concurrentBuilds },
        () => build(tempRoot, {}, slowStep),
    );
    await Promise.all(builds);
    assert.equal(mostRunning, 1);
}));
