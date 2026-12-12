// The overlay route builds a project's overlay, serves its files in place of the repository's while
// it is active, and lets the request fall through once it is switched off or not local.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
} from 'node:path';
import fixture from './fixtures/project-overlay-routes.json' with { type: 'json' };
import {
    OverlayConfig,
    OverlayFolders,
} from '../tools/project-overlay-config.mjs';
import {
    ForgetShadowFingerprints,
    ShadowFingerprint,
    WriteOverlayStamp,
} from '../tools/lib/overlayFingerprint.mjs';
import {
    ActiveOverlayProject,
    HandleProjectOverlayRequest,
    ProjectOverlayEndpoint,
    ServeProjectOverlay,
} from '../tools/studio-project-overlay-routes.mjs';

function stubBuild(root)
{
    return async (options) =>
    {
        const file = join(OverlayFolders(root, options.projectId).out, fixture.moduleRelative);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, fixture.moduleText, fixture.encoding);
        const folders = OverlayFolders(root, options.projectId);
        const copiedFrom = ShadowFingerprint(root, OverlayConfig().shadowPrefixes);
        WriteOverlayStamp(folders.base, copiedFrom);
        return { warnings: [] };
    };
}

function writeGameFile(root, text)
{
    const file = join(root, fixture.gameFileRelative);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text, fixture.encoding);
    ForgetShadowFingerprints();
}

function getOverlay(base)
{
    const headers = { [fixture.headers.origin]: base };
    return fetch(`${base}${ProjectOverlayEndpoint}`, { headers })
        .then((answer) => answer.json());
}

function failingBuild()
{
    return async () =>
    {
        throw new Error(fixture.buildError);
    };
}

function listen(root, build)
{
    const context = {
        root,
        editorWrite: true,
        build,
    };
    const server = createServer(async (req, res) =>
    {
        const urlPath = decodeURIComponent(req.url.split(fixture.queryMarker)[0]);
        if (urlPath === ProjectOverlayEndpoint)
        {
            await HandleProjectOverlayRequest(req, res, context);
            return;
        }
        if (ServeProjectOverlay(req, res, urlPath, context))
        {
            return;
        }
        res.writeHead(fixture.fallthroughStatus);
        res.end();
    });
    return new Promise((resolveStarted) =>
    {
        server.listen(0, fixture.loopback, () => resolveStarted(server));
    });
}

function withServer(build, run)
{
    return async () =>
    {
        const root = mkdtempSync(join(tmpdir(), fixture.tempPrefix));
        const server = await listen(root, build(root));
        const address = [
            fixture.scheme,
            fixture.loopback,
            fixture.portJoiner,
            server.address().port,
        ];
        const base = address.join(fixture.empty);
        try
        {
            await run({
                root,
                base,
            });
        }
        finally
        {
            server.close();
            rmSync(root, {
                recursive: true,
                force: true,
            });
        }
    };
}

function postOverlay(base, origin = base)
{
    return fetch(`${base}${ProjectOverlayEndpoint}`, {
        method: fixture.methods.post,
        headers: {
            [fixture.headers.origin]: origin,
            [fixture.headers.contentType]: fixture.headers.json,
        },
        body: JSON.stringify({
            projectId: fixture.projectId,
            payload: fixture.body.payload,
        }),
    });
}

function deleteOverlay(base)
{
    return fetch(`${base}${ProjectOverlayEndpoint}`, {
        method: fixture.methods.delete,
        headers: { [fixture.headers.origin]: base },
    });
}

test(fixture.names.serves, withServer(stubBuild, async ({ base, root }) =>
{
    const built = await postOverlay(base);
    assert.equal(built.status, fixture.okStatus);
    assert.equal(ActiveOverlayProject(root), fixture.projectId);
    const served = await fetch(`${base}${fixture.modulePath}`);
    assert.equal(served.status, fixture.okStatus);
    assert.equal(await served.text(), fixture.moduleText);
    assert.equal(served.headers.get(fixture.headers.cache), fixture.headers.noStore);
}));

test(fixture.names.off, withServer(stubBuild, async ({ base, root }) =>
{
    await postOverlay(base);
    const cleared = await deleteOverlay(base);
    assert.equal(cleared.status, fixture.okStatus);
    assert.equal(ActiveOverlayProject(root), null);
    const served = await fetch(`${base}${fixture.modulePath}`);
    assert.equal(served.status, fixture.fallthroughStatus);
}));

test(fixture.names.remote, withServer(stubBuild, async ({ base, root }) =>
{
    await postOverlay(base);
    const sent = [];
    const request = {
        method: fixture.methods.get,
        headers: { host: new URL(base).host },
        socket: { remoteAddress: fixture.remoteAddress },
    };
    const response = {
        writeHead: (status) => sent.push(status),
        end: () => sent.push(null),
    };
    const context = {
        root,
        editorWrite: true,
    };
    assert.equal(ServeProjectOverlay(request, response, fixture.modulePath, context), false);
    await HandleProjectOverlayRequest(request, response, context);
    assert.deepEqual(sent.slice(0, 1), [fixture.forbiddenStatus]);
}));

test(fixture.names.origin, withServer(stubBuild, async ({ base, root }) =>
{
    const refused = await postOverlay(base, fixture.otherOrigin);
    assert.equal(refused.status, fixture.forbiddenStatus);
    assert.equal(ActiveOverlayProject(root), null);
}));

test(fixture.names.traversal, withServer(stubBuild, async ({ base }) =>
{
    await postOverlay(base);
    const served = await fetch(`${base}${fixture.traversalPath}`);
    assert.equal(served.status, fixture.fallthroughStatus);
}));

test(fixture.names.failed, withServer(failingBuild, async ({ base, root }) =>
{
    const built = await postOverlay(base);
    assert.equal(built.status, fixture.badStatus);
    assert.equal(ActiveOverlayProject(root), null);
}));

test(fixture.names.studio, withServer(stubBuild, async ({ base }) =>
{
    await postOverlay(base);
    const fromStudio = await fetch(`${base}${fixture.modulePath}`, {
        headers: { [fixture.headers.referer]: fixture.studioReferer },
    });
    assert.equal(fromStudio.status, fixture.fallthroughStatus);
    const fromGame = await fetch(`${base}${fixture.modulePath}`, {
        headers: { [fixture.headers.referer]: fixture.gameReferer },
    });
    assert.equal(fromGame.status, fixture.okStatus);
}));

test(fixture.names.stale, withServer(stubBuild, async ({ base, root }) =>
{
    writeGameFile(root, fixture.gameFileBefore);
    await postOverlay(base);
    writeGameFile(root, fixture.gameFileAfter);
    const served = await fetch(`${base}${fixture.modulePath}`);
    assert.equal(served.status, fixture.fallthroughStatus);
    assert.equal((await getOverlay(base)).stale, true);
}));

test(fixture.names.fresh, withServer(stubBuild, async ({ base, root }) =>
{
    writeGameFile(root, fixture.gameFileBefore);
    await postOverlay(base);
    assert.equal((await getOverlay(base)).stale, false);
    const served = await fetch(`${base}${fixture.modulePath}`);
    assert.equal(served.status, fixture.okStatus);
}));
