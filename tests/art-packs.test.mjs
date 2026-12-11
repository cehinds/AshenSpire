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
import {
    BuildFetchArgs,
    PackStates,
    PinnedRelease,
} from '../tools/art-packs.mjs';
import {
    ArtPackEndpointPaths,
    HandleArtPacksRequest,
} from '../tools/studio-art-packs-routes.mjs';

const [pinnedKind, zipKind, releaseKind] = fixture.kindIds;
const root = resolve(fileURLToPath(new URL(fixture.parentFolder, import.meta.url)));

function inTempFolder(run)
{
    const folder = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
    try
    {
        return run(folder);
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
    return BuildFetchArgs(request, { root });
}

function toolArguments(request)
{
    return build(request).slice(1);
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
    const zip = join(folder, fixture.zipName);
    writeFileSync(zip, fixture.zipBytes);
    const pin = PinnedRelease(root);
    const requests = {
        pinned: { packs: fixture.pinnedPacks },
        localZip: {
            packs: fixture.onePack,
            zipPath: zip,
        },
        otherRelease: {
            packs: fixture.pinnedPacks,
            repo: pin.repo,
            tag: pin.tag,
        },
    };
    for (const id of fixture.kindIds)
    {
        const args = build({
            source: id,
            ...requests[id],
        });
        assert.ok(args.every((arg) => typeof arg === fixture.stringType), id);
        assert.ok(args[0].endsWith(sources.fetchTool.split(fixture.pathSeparator).at(-1)), id);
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

test(fixture.names.localZip, () => inTempFolder((folder) =>
{
    const zip = join(folder, fixture.zipName);
    writeFileSync(zip, fixture.zipBytes);
    assert.deepEqual(toolArguments({
        source: zipKind,
        packs: fixture.onePack,
        zipPath: zip,
    }), [
        fixture.fromFlag,
        zip,
        fixture.packFlag,
        fixture.onePack[0],
    ]);
}));

test(fixture.names.zipRefused, () => inTempFolder((folder) =>
{
    const text = join(folder, fixture.textName);
    writeFileSync(text, fixture.zipBytes);
    const paths = [
        join(folder, fixture.missingZip),
        fixture.relativeZip,
        text,
        undefined,
    ];
    for (const zipPath of paths)
    {
        assert.throws(() => build({
            source: zipKind,
            packs: fixture.onePack,
            zipPath,
        }), { message: sources.messages.zipPathInvalid });
    }
    assert.throws(() => build({
        source: zipKind,
        packs: fixture.pinnedPacks,
        zipPath: text,
    }), { message: sources.messages.zipNeedsOnePack });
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
