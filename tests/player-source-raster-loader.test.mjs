import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import fixture from './fixtures/player-source-raster-loader.json' with { type: 'json' };
import { sha256Hex } from '../src/model/sha256.js';
import { CreatePlayerSourceRasterLoader } from '../src/ui/services/PlayerSourceRasterLoader.js';

function deferred()
{
    let resolve;
    let reject;
    const promise = new Promise((accept, refuse) =>
    {
        resolve = accept;
        reject = refuse;
    });
    return { promise, resolve, reject };
}

function response(path = fixture.full.path)
{
    return { ok: true, arrayBuffer: async () => new Uint8Array(fixture.bytes[path]).buffer };
}

function decoded(bytes, releases)
{
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const image = {
        naturalWidth: view.getUint32(fixture.widthOffset),
        naturalHeight: view.getUint32(fixture.heightOffset),
    };
    return { image, release: () => releases.push(image) };
}

function harness(overrides = {})
{
    const calibration = structuredClone(fixture.calibration);
    const urls = { ...fixture.urls };
    const revision = structuredClone(fixture.contextRevision);
    const fetches = [];
    const decodes = [];
    const releases = [];
    const loader = CreatePlayerSourceRasterLoader({
        calibrationFor: path => path === fixture.full.canonicalPath ? calibration : null,
        resolveUrl: path => urls[path],
        contextRevision: revision,
        hashBytes: bytes => sha256Hex(bytes, null),
        fetchImpl: async (url, options) =>
        {
            fetches.push({ url, options });
            const [path] = Object.entries(urls).find(([, value]) => value === url);
            return response(path);
        },
        decode: async (bytes, signal) =>
        {
            decodes.push({ bytes, signal });
            return decoded(bytes, releases);
        },
        ...overrides,
    });
    return { loader, calibration, urls, revision, fetches, decodes, releases };
}

test(fixture.titles.variants, async () =>
{
    const state = harness();
    for (const descriptor of [fixture.full, fixture.lite])
    {
        const handle = await state.loader(descriptor);
        const expectedNative = descriptor === fixture.full
            ? fixture.calibration.nativeReferenceSize
            : fixture.calibration.rasterVariants.lite.nativeSize;
        const receipt = handle.resource.receipt;
        assert.deepEqual(receipt.expected.nativeSize, expectedNative);
        assert.deepEqual(receipt.verified.nativeSize, expectedNative);
        assert.equal(receipt.verified.sha256, descriptor.sha256);
        assert.equal(receipt.expected.sha256, await sha256Hex(new Uint8Array(
            fixture.bytes[descriptor.path])));
        assert.equal(receipt.identity.path, descriptor.path);
        assert.equal(receipt.identity.canonicalPath, fixture.full.canonicalPath);
        assert.deepEqual(receipt.contextRevision, fixture.contextRevision);
        assert.ok(Object.isFrozen(receipt.expected.nativeSize));
        assert.equal(Object.isFrozen(handle.resource.image), false);
        handle.release();
        handle.release();
    }
    assert.equal(state.decodes.length, state.releases.length);
    assert.equal(new Set(state.releases).size, state.releases.length);
});

test(fixture.titles.hash, async () =>
{
    const state = harness({ fetchImpl: async () => response(fixture.lite.path) });
    await assert.rejects(state.loader(fixture.full));
    assert.deepEqual(state.decodes, []);
    assert.deepEqual(state.releases, []);
});

test(fixture.titles.identity, async () =>
{
    const invalid = [
        { ...fixture.full, variant: fixture.wrongVariant },
        { ...fixture.full, path: fixture.lite.path },
        { ...fixture.full, sha256: fixture.lite.sha256 },
        { ...fixture.lite, canonicalPath: fixture.changedPath },
    ];
    for (const descriptor of invalid)
    {
        const state = harness();
        await assert.rejects(state.loader(descriptor));
        assert.deepEqual(state.fetches, []);
        assert.deepEqual(state.decodes, []);
    }
});

test(fixture.titles.responses, async () =>
{
    for (const value of fixture.unreadableResponses)
    {
        const state = harness({ fetchImpl: async () => value });
        await assert.rejects(state.loader(fixture.full));
        assert.deepEqual(state.decodes, []);
    }
});

test(fixture.titles.native, async () =>
{
    const releases = [];
    const image = {
        naturalWidth: fixture.wrongNative.at(0),
        naturalHeight: fixture.wrongNative.at(1),
    };
    const state = harness({ decode: async () => ({ image, release: () => releases.push(image) }) });
    await assert.rejects(state.loader(fixture.full));
    assert.deepEqual(releases, [image]);
});

test(fixture.titles.abortBefore, async () =>
{
    const state = harness();
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(state.loader(fixture.full, controller.signal),
        { name: fixture.abortError });
    assert.deepEqual(state.fetches, []);
    assert.deepEqual(state.decodes, []);
});

test(fixture.titles.abortFetch, async () =>
{
    const fetch = deferred();
    const cancelled = [];
    const state = harness({ fetchImpl: () => fetch.promise });
    const controller = new AbortController();
    const loading = state.loader(fixture.full, controller.signal);
    await setImmediate();
    controller.abort();
    await assert.rejects(loading, { name: fixture.abortError });
    fetch.resolve({ ...response(), body: { cancel: () => cancelled.push(true) } });
    await setImmediate();
    assert.deepEqual(cancelled, [true]);
    assert.deepEqual(state.decodes, []);
});

test(fixture.titles.abortBytes, async () =>
{
    const bytes = deferred();
    const hashes = [];
    const state = harness({
        fetchImpl: async () => ({ ok: true, arrayBuffer: () => bytes.promise }),
        hashBytes: value => hashes.push(value),
    });
    const controller = new AbortController();
    const loading = state.loader(fixture.full, controller.signal);
    await setImmediate();
    controller.abort();
    await assert.rejects(loading, { name: fixture.abortError });
    bytes.resolve(new Uint8Array(fixture.bytes[fixture.full.path]).buffer);
    await setImmediate();
    assert.deepEqual(hashes, []);
    assert.deepEqual(state.decodes, []);
});

test(fixture.titles.abortHash, async () =>
{
    const digest = deferred();
    const state = harness({ hashBytes: () => digest.promise });
    const controller = new AbortController();
    const loading = state.loader(fixture.full, controller.signal);
    await setImmediate();
    controller.abort();
    await assert.rejects(loading, { name: fixture.abortError });
    digest.resolve(fixture.full.sha256);
    await setImmediate();
    assert.deepEqual(state.decodes, []);
});

test(fixture.titles.abortDecode, async () =>
{
    const decode = deferred();
    const releases = [];
    const state = harness({ decode: () => decode.promise });
    const controller = new AbortController();
    const loading = state.loader(fixture.full, controller.signal);
    await setImmediate();
    controller.abort();
    await assert.rejects(loading, { name: fixture.abortError });
    const handle = decoded(new Uint8Array(fixture.bytes[fixture.full.path]), releases);
    decode.resolve(handle);
    await setImmediate();
    assert.deepEqual(releases, [handle.image]);
});

test(fixture.titles.capture, async () =>
{
    const fetch = deferred();
    const requests = [];
    const state = harness({
        fetchImpl: url =>
        {
            requests.push(url);
            return fetch.promise;
        },
    });
    const descriptor = structuredClone(fixture.full);
    const loading = state.loader(descriptor);
    descriptor.path = fixture.changedPath;
    state.urls[fixture.full.path] = fixture.changedUrl;
    state.calibration.nativeReferenceSize = fixture.wrongNative;
    state.revision.source = fixture.changedRevision;
    fetch.resolve(response());
    const handle = await loading;
    assert.deepEqual(requests, [fixture.urls[fixture.full.path]]);
    assert.equal(handle.resource.receipt.identity.path, fixture.full.path);
    assert.deepEqual(handle.resource.receipt.expected.nativeSize,
        fixture.calibration.nativeReferenceSize);
    assert.deepEqual(handle.resource.receipt.contextRevision, fixture.contextRevision);
    handle.release();
});

function browserImages({
    fail = false,
    pending = false,
    native = fixture.calibration.nativeReferenceSize,
})
{
    const previous = {
        Image: globalThis.Image,
        create: URL.createObjectURL,
        revoke: URL.revokeObjectURL,
    };
    const images = [];
    const blobs = [];
    const revoked = [];
    globalThis.Image = class
    {
        constructor()
        {
            this.naturalWidth = native.at(0);
            this.naturalHeight = native.at(1);
            images.push(this);
        }
        set src(value)
        {
            this.url = value;
            if (value && !pending)
            {
                queueMicrotask(() => fail ? this.onerror?.() : this.onload?.());
            }
        }
        get src()
        {
            return this.url;
        }
    };
    URL.createObjectURL = blob =>
    {
        blobs.push(blob);
        return fixture.ownedUrl;
    };
    URL.revokeObjectURL = url => revoked.push(url);
    return {
        images,
        blobs,
        revoked,
        restore()
        {
            if (previous.Image === undefined)
            {
                delete globalThis.Image;
            }
            else
            {
                globalThis.Image = previous.Image;
            }
            URL.createObjectURL = previous.create;
            URL.revokeObjectURL = previous.revoke;
        },
    };
}

test(fixture.titles.defaultOwned, async () =>
{
    const browser = browserImages({});
    try
    {
        const state = harness({ decode: undefined, hashBytes: undefined });
        const controller = new AbortController();
        const handle = await state.loader(fixture.full, controller.signal);
        assert.equal(browser.images.at(0).src, fixture.ownedUrl);
        const bytes = new Uint8Array(await browser.blobs.at(0).arrayBuffer());
        assert.deepEqual([...bytes], fixture.bytes[fixture.full.path]);
        controller.abort();
        assert.deepEqual(browser.revoked, []);
        handle.release();
        handle.release();
        assert.deepEqual(browser.revoked, [fixture.ownedUrl]);
        assert.equal(browser.images.at(0).src, fixture.emptySource);
        assert.deepEqual(state.fetches.map(entry => entry.url), [fixture.urls[fixture.full.path]]);
    }
    finally
    {
        browser.restore();
    }
});

test(fixture.titles.defaultFailure, async () =>
{
    for (const mode of [{ fail: true }, { native: fixture.wrongNative }, { pending: true }])
    {
        const browser = browserImages(mode);
        try
        {
            const state = harness({ decode: undefined });
            const controller = new AbortController();
            const loading = state.loader(fixture.full, controller.signal);
            if (mode.pending)
            {
                await setImmediate();
                controller.abort();
            }
            await assert.rejects(loading);
            await setImmediate();
            assert.deepEqual(browser.revoked, [fixture.ownedUrl]);
            assert.equal(browser.images.at(0).src, fixture.emptySource);
        }
        finally
        {
            browser.restore();
        }
    }
});

test(fixture.titles.file, async () =>
{
    const state = harness({
        resolveUrl: () => fixture.fileUrl,
        fetchImpl: async () =>
        {
            throw new Error(fixture.fileFailure);
        },
    });
    await assert.rejects(state.loader(fixture.full));
    assert.deepEqual(state.decodes, []);
});
