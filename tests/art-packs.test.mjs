// The Art packs routes: the source config, the arguments each source builds for fetch-art, the
// refusal of an unpinned release, and the HTTP routes with fetch-art stubbed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import {
    join,
    resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/art-packs.json' with { type: 'json' };
import sources from '../tools/score-studio/studio/artSources.json' with { type: 'json' };
import pin from '../art-release.json' with { type: 'json' };
import {
    BuildFetchRuns,
    PackStates,
    PinnedRelease,
} from '../tools/art-packs.mjs';
import {
    ArtPackEndpointPaths,
    HandleArtPacksRequest,
} from '../tools/studio-art-packs-routes.mjs';

const [pinnedKind, folderKind, releaseKind] = fixture.kindIds;
const root = resolve(fileURLToPath(new URL(fixture.parentFolder, import.meta.url)));

async function inTempFolder(run)
{
    const folder = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    try
    {
        return await run(folder);
    }
    finally
    {
        rmSync(folder, {
            recursive: true,
            force: true,
        });
    }
}

function build(request)
{
    return BuildFetchRuns(request, { root });
}

function toolArguments(request)
{
    return build(request)[0].slice(1);
}

function zipNameOf(pack)
{
    return pin.packs[pack].zip;
}

// A folder holding the pinned zip of each named pack.
function folderWith(folder, packs)
{
    packs.forEach((pack) => writeFileSync(join(folder, zipNameOf(pack)), fixture.zipBytes));
    return folder;
}

test(fixture.names.config, () =>
{
    assert.deepEqual(sources.kinds.map((kind) => kind.id), fixture.kindIds);
    assert.deepEqual(sources.packs.map((pack) => pack.id), fixture.packIds);
    assert.deepEqual(Object.keys(sources.states), fixture.stateIds);
    for (const kind of sources.kinds)
    {
        assert.ok(kind.label && kind.hint, kind.id);
        assert.ok(Array.isArray(kind.fields), kind.id);
    }
    assert.ok(PinnedRelease(root).tag);
});

test(fixture.names.uiConfig, () =>
{
    for (const [kindId, flag] of Object.entries(fixture.flags))
    {
        const kind = sources.kinds.find((entry) => entry.id === kindId);
        assert.equal(kind[flag], true, kindId);
        const others = sources.kinds.filter((entry) => entry.id !== kindId);
        assert.ok(others.every((entry) => !entry[flag]), flag);
    }
    const dialogs = JSON.parse(readFileSync(join(root, fixture.dialogsPath), fixture.encoding));
    assert.ok(dialogs.sizes.list.some((size) => size.selector === fixture.dialogClass));
    const banner = JSON.parse(readFileSync(join(root, fixture.bannerPath), fixture.encoding));
    assert.ok(banner.requiredPacks.every((pack) => fixture.packIds.includes(pack)));
});

test(fixture.names.kindsMatchBuilders, () => inTempFolder((folder) =>
{
    const release = PinnedRelease(root);
    const requests = {
        pinned: { packs: fixture.pinnedPacks },
        folder: {
            packs: fixture.pinnedPacks,
            folder: folderWith(folder, fixture.pinnedPacks),
        },
        otherRelease: {
            packs: fixture.pinnedPacks,
            repo: release.repo,
            tag: release.tag,
        },
    };
    for (const id of fixture.kindIds)
    {
        const runs = build({
            source: id,
            ...requests[id],
        });
        for (const args of runs)
        {
            assert.ok(args.every((arg) => typeof arg === fixture.stringType), id);
            assert.ok(args[0].endsWith(sources.fetchTool.split(fixture.pathSeparator).at(-1)), id);
        }
    }
}));

test(fixture.names.pinned, () =>
{
    assert.deepEqual(toolArguments({
        source: pinnedKind,
        packs: fixture.pinnedPacks,
    }), [
        fixture.packFlag,
        fixture.pinnedPacks.join(fixture.packJoin),
    ]);
});

test(fixture.names.folder, () => inTempFolder((folder) =>
{
    folderWith(folder, fixture.pinnedPacks);
    const runs = build({
        source: folderKind,
        packs: fixture.pinnedPacks,
        folder,
    });
    assert.deepEqual(runs.map((args) => args.slice(1)), fixture.pinnedPacks.map((pack) => [
        fixture.fromFlag,
        join(folder, zipNameOf(pack)),
        fixture.packFlag,
        pack,
    ]));
}));

test(fixture.names.folderRefused, () => inTempFolder((folder) =>
{
    const file = join(folder, fixture.textName);
    writeFileSync(file, fixture.zipBytes);
    const folders = [
        join(folder, fixture.missingFolder),
        fixture.relativeFolder,
        file,
        undefined,
    ];
    for (const bad of folders)
    {
        assert.throws(() => build({
            source: folderKind,
            packs: fixture.onePack,
            folder: bad,
        }), { message: sources.messages.folderInvalid });
    }
    folderWith(folder, fixture.onePack);
    assert.throws(() => build({
        source: folderKind,
        packs: fixture.pinnedPacks,
        folder,
    }), (error) => error.message.includes(zipNameOf(fixture.pinnedPacks[1])));
}));

test(fixture.names.folderStates, () => inTempFolder((folder) =>
{
    folderWith(folder, fixture.onePack);
    const { packs } = PackStates(root, folder);
    for (const row of packs)
    {
        assert.equal(row.inFolder, fixture.onePack.includes(row.id), row.id);
        assert.equal(row.zip, zipNameOf(row.id));
    }
    assert.ok(PackStates(root).packs.every((row) => row.inFolder === undefined));
    assert.throws(() => PackStates(root, fixture.relativeFolder), {
        message: sources.messages.folderInvalid,
    });
}));

test(fixture.names.otherPinned, () =>
{
    const pin = PinnedRelease(root);
    assert.deepEqual(toolArguments({
        source: releaseKind,
        packs: fixture.onePack,
        repo: pin.repo,
        tag: pin.tag,
    }), [
        fixture.packFlag,
        fixture.onePack[0],
    ]);
});

test(fixture.names.otherRefused, () =>
{
    assert.throws(() => build({
        source: releaseKind,
        packs: fixture.onePack,
        repo: fixture.otherRepo,
        tag: fixture.otherTag,
    }), (error) => error.message.includes(fixture.explainsPin)
        && error.message.includes(fixture.otherTag));
    assert.throws(() => build({
        source: releaseKind,
        packs: fixture.onePack,
        repo: fixture.badRepo,
        tag: fixture.otherTag,
    }), { message: sources.messages.repoInvalid });
    assert.throws(() => build({
        source: releaseKind,
        packs: fixture.onePack,
        repo: fixture.otherRepo,
        tag: fixture.badTag,
    }), { message: sources.messages.tagInvalid });
});

test(fixture.names.validation, () =>
{
    assert.throws(() => build({
        source: fixture.unknownSource,
        packs: fixture.onePack,
    }), /./);
    assert.throws(() => build({
        source: pinnedKind,
        packs: [fixture.unknownPack],
    }), /./);
    assert.throws(() => build({
        source: pinnedKind,
        packs: [],
    }), { message: sources.messages.noPacks });
});

test(fixture.names.states, () =>
{
    const states = PackStates(root);
    assert.deepEqual(states.packs.map((pack) => pack.id), fixture.packIds);
    for (const pack of states.packs)
    {
        assert.ok(fixture.stateIds.includes(pack.state), pack.id);
        assert.equal(pack.tag, states.tag);
        assert.ok(pack.dir.includes(pack.id));
    }
});

function withServer(run)
{
    return async () =>
    {
        const calls = [];
        const context = {
            root,
            editorWrite: true,
            run: async (args) =>
            {
                calls.push(args);
                return {
                    code: fixture.stubCode,
                    lines: fixture.stubLines,
                };
            },
        };
        const server = createServer((req, res) =>
        {
            const urlPath = req.url.split(fixture.queryMarker)[0];
            HandleArtPacksRequest(req, res, urlPath, context);
        });
        await new Promise((started) => server.listen(0, fixture.loopback, started));
        const base = [
            fixture.scheme,
            fixture.loopback,
            fixture.portJoiner,
            server.address().port,
        ].join('');
        try
        {
            await run({
                base,
                calls,
            });
        }
        finally
        {
            server.close();
        }
    };
}

function post(base, body, origin = base)
{
    return fetch(`${base}${ArtPackEndpointPaths[1]}`, {
        method: fixture.methods.post,
        headers: {
            [fixture.headers.origin]: origin,
            [fixture.headers.contentType]: fixture.jsonType,
        },
        body: JSON.stringify(body),
    });
}

test(fixture.names.statesHttp, withServer(async ({ base }) =>
{
    const response = await fetch(`${base}${ArtPackEndpointPaths[0]}`);
    assert.equal(response.status, fixture.status.ok);
    const body = await response.json();
    assert.deepEqual(body.packs.map((pack) => pack.id), fixture.packIds);
}));

test(fixture.names.fetchRoute, withServer(async ({ base, calls }) =>
{
    const response = await post(base, {
        source: pinnedKind,
        packs: fixture.pinnedPacks,
    });
    assert.equal(response.status, fixture.status.ok);
    const body = await response.json();
    assert.deepEqual(body.lines, fixture.stubLines);
    assert.equal(body.ok, true);
    assert.deepEqual(calls[0].slice(1), [
        fixture.packFlag,
        fixture.pinnedPacks.join(fixture.packJoin),
    ]);
}));

test(fixture.names.folderRoute, withServer(async ({ base, calls }) =>
{
    await inTempFolder(async (folder) =>
    {
        folderWith(folder, fixture.pinnedPacks);
        const response = await post(base, {
            source: folderKind,
            packs: fixture.pinnedPacks,
            folder,
        });
        assert.equal(response.status, fixture.status.ok);
        assert.equal(calls.length, fixture.pinnedPacks.length);
        const asked = await fetch(`${base}${ArtPackEndpointPaths[0]}${fixture.queryMarker}${fixture.folderQuery}${encodeURIComponent(folder)}`);
        const body = await asked.json();
        assert.ok(body.packs.every((row) => row.inFolder === fixture.pinnedPacks.includes(row.id)));
    });
}));

test(fixture.names.refusedRoute, withServer(async ({ base, calls }) =>
{
    const response = await post(base, {
        source: releaseKind,
        packs: fixture.onePack,
        repo: fixture.otherRepo,
        tag: fixture.otherTag,
    });
    assert.equal(response.status, fixture.status.badRequest);
    const body = await response.json();
    assert.ok(body.error.includes(fixture.explainsPin));
    assert.equal(calls.length, 0);
}));

test(fixture.names.foreignOrigin, withServer(async ({ base, calls }) =>
{
    const response = await post(base, {
        source: pinnedKind,
        packs: fixture.onePack,
    }, fixture.foreignOrigin);
    assert.equal(response.status, fixture.status.methodNotAllowed);
    assert.equal(calls.length, 0);
}));
