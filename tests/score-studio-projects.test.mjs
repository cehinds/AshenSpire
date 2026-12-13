// Studio projects: ids, the store round trip, the project files and their endpoint.
// Every file case runs in a throwaway folder, never the checkout.
import { scoring as shippedScoring } from '../src/content/generated/scoring.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    existsSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from '../tools/serve.mjs';
import {
    ListStudioProjects,
    ReadStudioProject,
    SaveStudioProject,
} from '../tools/score-studio-projects.mjs';
import {
    BuildProjectRecord,
    DefaultProjectId,
    DefaultProjectName,
    DefaultProjectRecord,
    ParseProjectRecord,
    ProjectDirectory,
    ProjectEndpoint,
    ProjectIdFromName,
    ProjectKind,
    SnapshotSignature,
} from '../tools/score-studio/projects/projectFormat.js';
import {
    CreateFileBackend,
    CreateMemoryBackend,
} from '../tools/score-studio/projects/projectBackends.js';
import { ProjectStore } from '../tools/score-studio/projects/projectStore.js';

const fixture = JSON.parse(
    readFileSync(new URL('./fixtures/score-studio-projects.json', import.meta.url), 'utf8'),
);
fixture.snapshot.scoring = structuredClone(shippedScoring);
const tempPrefix = 'ashen-studio-projects-';
const loopback = '127.0.0.1';
const postMethod = 'POST';
const jsonType = 'application/json';
const forbidden = 403;
const fixedTime = '2026-11-30T12:00:00.000Z';
const secondSuffix = 2;
const lineBreakPattern = /\r?\n/;

function withTempRoot(run)
{
    const root = mkdtempSync(join(tmpdir(), tempPrefix));
    try
    {
        return run(root);
    }
    finally
    {
        rmSync(root, {
            recursive: true,
            force: true,
        });
    }
}

function memoryStore()
{
    return new ProjectStore({
        backend: CreateMemoryBackend(),
        now: () => fixedTime,
    });
}

async function withServer(options, run)
{
    const root = mkdtempSync(join(tmpdir(), tempPrefix));
    const { server, port } = await serve({
        root,
        port: 0,
        open: false,
        quiet: true,
        host: loopback,
        ...options,
    });
    try
    {
        return await run({
            root,
            port,
        });
    }
    finally
    {
        server.closeAllConnections();
        await new Promise((resume) => server.close(resume));
        rmSync(root, {
            recursive: true,
            force: true,
        });
    }
}

function fetchJsonFor(port)
{
    const base = `http://${loopback}:${port}`;
    return async (path, init = {}) =>
    {
        const response = await fetch(`${base}${path}`, {
            ...init,
            headers: {
                Origin: base,
                ...init.headers,
            },
        });
        return {
            status: response.status,
            json: await response.json().catch(() => null),
        };
    };
}

test('project ids come from names, never collide and stay path-safe', () =>
{
    for (const idCase of fixture.idCases)
    {
        assert.equal(
            ProjectIdFromName(idCase.name, idCase.taken),
            idCase.expected,
            idCase.name,
        );
    }
});

test('a snapshot signature ignores save times, revisions and key order', () =>
{
    const base = fixture.snapshot;
    const reordered = {
        removedCardIds: base.removedCardIds,
        customDecks: base.customDecks,
        customCards: base.customCards,
        scoring: base.scoring,
        savedAt: 'later',
    };
    assert.equal(SnapshotSignature(base), SnapshotSignature(reordered));
    const edited = {
        ...base,
        removedCardIds: [],
    };
    assert.notEqual(SnapshotSignature(base), SnapshotSignature(edited));
    assert.equal(SnapshotSignature(null), null);
});

test('the store creates, lists, saves, reads and keeps the default project first', async () =>
{
    const store = memoryStore();
    const first = await store.Create({
        name: 'Winter Deck',
        snapshot: fixture.snapshot,
    });
    const second = await store.Create({ name: 'Winter Deck' });
    assert.equal(first.id, 'winter-deck');
    assert.equal(second.id, 'winter-deck-2');
    const listed = await store.List();
    assert.deepEqual(listed.map((summary) => summary.id), [
        DefaultProjectId,
        'winter-deck',
        'winter-deck-2',
    ]);
    assert.equal(listed[0].name, DefaultProjectName);
    const winter = listed.find((summary) => summary.id === 'winter-deck');
    assert.deepEqual(
        [winter.edited, winter.removed, winter.decks],
        [2, 1, 3],
    );
    const read = await store.Read('winter-deck');
    assert.equal(read.savedAt, fixedTime);
    assert.equal(read.signature, SnapshotSignature(fixture.snapshot));
    assert.equal(await store.Read('missing'), null);
    const virtual = await store.Read(DefaultProjectId);
    assert.equal(virtual.snapshot, null);
    assert.equal(virtual.name, DefaultProjectName);
});

test('export then import round-trips a project and renames it on a clash', async () =>
{
    const source = memoryStore();
    const original = await source.Create({
        name: 'Winter Deck',
        snapshot: fixture.snapshot,
        workingContext: { gallery: 'cards' },
    });
    const exported = JSON.parse(JSON.stringify(original));
    assert.equal(exported.kind, ProjectKind);
    const target = memoryStore();
    const imported = await target.Import(JSON.stringify(exported));
    assert.equal(imported.id, original.id);
    assert.deepEqual(imported.snapshot, original.snapshot);
    assert.deepEqual(imported.workingContext, original.workingContext);
    const clashing = await target.Import(exported);
    assert.equal(clashing.id, `${original.id}-${secondSuffix}`);
    const asDefault = await target.Import({
        ...exported,
        id: DefaultProjectId,
        name: 'Another',
    });
    assert.notEqual(asDefault.id, DefaultProjectId);
});

test('a file that is not a project is refused with a readable message', () =>
{
    assert.throws(() => ParseProjectRecord('[]'), /not a Studio project/);
    assert.throws(() => ParseProjectRecord({ kind: 'other' }), /not a Studio project file/);
    assert.throws(
        () => ParseProjectRecord({
            kind: ProjectKind,
            formatVersion: 99,
        }),
        /newer Studio/,
    );
    assert.throws(
        () => ParseProjectRecord({
            kind: ProjectKind,
            formatVersion: 1,
            snapshot: { notScoring: true },
        }),
        /missing or damaged/,
    );
});

test('project files: save, list and read in a temp repo, refusing unsafe ids', () =>
{
    withTempRoot((root) =>
    {
        assert.deepEqual(ReadStudioProject(root, DefaultProjectId), DefaultProjectRecord());
        assert.deepEqual(ListStudioProjects(root), []);
        const record = BuildProjectRecord({
            id: 'winter-deck',
            name: 'Winter Deck',
            snapshot: fixture.snapshot,
            savedAt: fixedTime,
        });
        const saved = SaveStudioProject(root, { project: record });
        assert.equal(saved.id, 'winter-deck');
        const directory = join(root, ProjectDirectory);
        assert.deepEqual(readdirSync(directory), ['winter-deck.json']);
        assert.equal(ReadStudioProject(root, 'winter-deck').name, 'Winter Deck');
        assert.equal(ListStudioProjects(root)[0].decks, 3);
        for (const badId of fixture.badIds)
        {
            assert.throws(() => ReadStudioProject(root, badId), undefined, badId);
            assert.throws(
                () => SaveStudioProject(root, {
                    project: {
                        ...record,
                        id: badId,
                    },
                }),
                undefined,
                badId,
            );
        }
        assert.throws(() => ReadStudioProject(root, 'nothing-here'), /No project named/);
        assert.deepEqual(readdirSync(directory), ['winter-deck.json']);
    });
});

test('the endpoint refuses writes without --editor-write and reports it read-only', async () =>
{
    await withServer({ editorWrite: false }, async ({ root, port }) =>
    {
        const fetchJson = fetchJsonFor(port);
        const listed = await fetchJson(ProjectEndpoint);
        assert.equal(listed.json.ok, true);
        assert.equal(listed.json.writable, false);
        const body = JSON.stringify({
            project: BuildProjectRecord({
                id: 'winter-deck',
                name: 'Winter Deck',
            }),
        });
        const refused = await fetchJson(ProjectEndpoint, {
            method: postMethod,
            headers: { 'Content-Type': jsonType },
            body,
        });
        assert.equal(refused.status, forbidden);
        assert.equal(existsSync(join(root, ProjectDirectory)), false);
        assert.equal(await CreateFileBackend(fetchJson), null);
    });
});

test('with --editor-write the file backend saves, lists and reads a project', async () =>
{
    await withServer({ editorWrite: true }, async ({ root, port }) =>
    {
        const fetchJson = fetchJsonFor(port);
        const backend = await CreateFileBackend(fetchJson);
        assert.ok(backend);
        const store = new ProjectStore({
            backend,
            now: () => fixedTime,
        });
        const created = await store.Create({
            name: 'Winter Deck',
            snapshot: fixture.snapshot,
        });
        assert.equal(existsSync(join(root, ProjectDirectory, `${created.id}.json`)), true);
        const listed = await store.List();
        assert.deepEqual(listed.map((summary) => summary.id), [
            DefaultProjectId,
            created.id,
        ]);
        const read = await store.Read(created.id);
        assert.deepEqual(read.snapshot, fixture.snapshot);
        assert.equal(await store.Read('absent-project'), null);
        assert.deepEqual(await backend.read(DefaultProjectId), DefaultProjectRecord());
        const wrongOrigin = await fetchJson(ProjectEndpoint, {
            method: postMethod,
            headers: {
                'Content-Type': jsonType,
                Origin: 'http://example.test',
            },
            body: JSON.stringify({ project: created }),
        });
        assert.equal(wrongOrigin.status, forbidden);
        const escaped = await fetchJson(ProjectEndpoint, {
            method: postMethod,
            headers: { 'Content-Type': jsonType },
            body: JSON.stringify({
                project: {
                    ...created,
                    id: '../escape',
                },
            }),
        });
        assert.equal(escaped.json.ok, false);
        assert.deepEqual(readdirSync(join(root, ProjectDirectory)), [`${created.id}.json`]);
        const named = await store.Save({ ...created, id: DefaultProjectId });
        assert.deepEqual(await backend.read(DefaultProjectId), named);
    });
});

test('the endpoint takes a project over 1 MiB, up to the project cap', async () =>
{
    await withServer({ editorWrite: true }, async ({ port }) =>
    {
        const fetchJson = fetchJsonFor(port);
        const record = BuildProjectRecord({
            id: 'large',
            name: 'Large',
            snapshot: {
                ...fixture.snapshot,
                padding: 'x'.repeat(fixture.largeBytes),
            },
        });
        const reply = await fetchJson(ProjectEndpoint, {
            method: postMethod,
            headers: { 'Content-Type': jsonType },
            body: JSON.stringify({ project: record }),
        });
        assert.equal(reply.json.ok, true);
    });
});

test('projects live outside games/ashenspire/content, in a git-ignored folder', () =>
{
    assert.equal(ProjectDirectory.startsWith('content/'), false);
    const ignored = readFileSync(new URL('../.gitignore', import.meta.url), 'utf8');
    const lines = ignored.split(lineBreakPattern);
    assert.ok(lines.includes(`${ProjectDirectory}/`));
    const desktop = JSON.parse(
        readFileSync(new URL('../desktop/studio/studioDesktop.json', import.meta.url), 'utf8'),
    );
    assert.ok(desktop.workspace.ignore.includes(`${ProjectDirectory}/`));
});

test('a project whose scoring would not restore is refused at import', async () =>
{
    const store = memoryStore();
    const bad = BuildProjectRecord({
        id: 'bad-scoring',
        name: 'Bad scoring',
        snapshot: {
            ...fixture.snapshot,
            scoring: {},
        },
    });
    await assert.rejects(store.Import(JSON.stringify(bad)), /missing or damaged/);
    assert.equal((await store.List()).some((summary) => summary.id === 'bad-scoring'), false);
});
