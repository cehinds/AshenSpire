import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import fixture from './fixtures/player-source-context.json' with { type: 'json' };
import png from './fixtures/player-source-raster-loader.json' with { type: 'json' };
import protocol from '../src/model/playerSourceContextProtocol.json' with { type: 'json' };
import { playerPlacementRules } from '../src/content/generated/playerPlacementRules.js';
import { playerFrameCalibration } from '../src/content/generated/playerFrameCalibration.js';
import { CreateOriginalPlayerSourceContext } from '../src/ui/models/OriginalPlayerSourceContext.js';
import { CreatePlayerSourceController } from '../src/ui/services/PlayerSourceController.js';
import { ReadPlayerSourceInputs } from '../src/ui/services/PlayerSourceInputs.js';
import { CreatePlayerSourceRasterLoader } from '../src/ui/services/PlayerSourceRasterLoader.js';
import { KnownPlayerFrames } from '../src/ui/models/PlayerFrameCatalog.js';

function sourceInputs(terminal = false)
{
    const calibration = structuredClone(playerFrameCalibration);
    const definitions = [{
        id: fixture.sourceSet,
        classId: fixture.classId,
        members: [fixture.candidate],
    }];
    if (terminal)
    {
        definitions.push({
            id: fixture.terminalSet,
            classId: fixture.classId,
            members: [fixture.terminalCandidate],
        });
    }
    const sets = Object.fromEntries(definitions.map(definition => [
        definition.id,
        {
            classId: fixture.classId,
            verified: true,
            members: Object.fromEntries(definition.members.map(path => [
                path,
                {
                    full: { path, sha256: calibration.frames[path].exportSha256 },
                    lite: {
                        path: calibration.frames[path].rasterVariants.lite.path,
                        sha256: calibration.frames[path].rasterVariants.lite.sha256,
                    },
                },
            ])),
        },
    ]));
    return {
        mode: protocol.modes.authoring,
        rules: {
            ...structuredClone(playerPlacementRules),
            sourceSets: definitions,
            sourceSelections: {
                enabled: true,
                classes: { [fixture.classId]: definitions.map(definition => definition.id) },
            },
        },
        calibration,
        availability: { sets },
        revision: fixture.revisionA,
    };
}

function controllerHarness({
    terminal = false,
    missing = null,
    candidateLoaderFactory,
    originalHook,
} = {})
{
    let inputs = sourceInputs(terminal);
    const released = [];
    const candidates = [];
    const initial = CreateOriginalPlayerSourceContext({ classId: fixture.classId });
    const borrowedImage = { native: fixture.initialNative };
    const controller = CreatePlayerSourceController({
        originalContext: initial,
        originalResources: {
            [fixture.terminalOriginal]: { image: borrowedImage },
        },
        readInputs: async () => inputs,
        loadOriginal: async descriptor =>
        {
            if (descriptor.path === missing)
            {
                throw new Error(fixture.revisionB);
            }
            if (originalHook)
            {
                await originalHook(descriptor);
            }
            const resource = { image: { path: descriptor.path }, descriptor };
            return { resource, release: () => released.push(resource) };
        },
        createCandidateLoader: candidateLoaderFactory || (() => async descriptor =>
        {
            const resource = { image: { path: descriptor.path }, descriptor };
            candidates.push(resource);
            return { resource, release: () => released.push(resource) };
        }),
        resolveUrl: path => path,
    });
    return {
        controller,
        initial,
        borrowedImage,
        released,
        candidates,
        get inputs() { return inputs; },
        set inputs(next) { inputs = next; },
    };
}

test(fixture.titles.selected, async () =>
{
    const state = controllerHarness();
    const before = state.controller.current;
    assert.equal(before.assembly.heldFrames[fixture.heldStance].path, fixture.original);
    assert.equal(await state.controller.refresh({ rasterTier: fixture.tier }), true);
    assert.equal(state.controller.current, before);
    assert.equal(state.controller.settle(), true);
    const after = state.controller.current;
    assert.equal(after.assembly.heldFrames[fixture.heldStance].path, fixture.candidate);
    assert.equal(after.assembly.frames[fixture.rawReady]?.path, undefined);
    assert.equal(after.rawReady.frame.path, fixture.rawReady);
    assert.deepEqual(after.rawReady, before.rawReady);
    assert.deepEqual(after.calibration.frames[fixture.candidate].root, fixture.contextRootExpected);
    const litePath = state.inputs.calibration.frames[fixture.candidate].rasterVariants.lite.path;
    assert.deepEqual(state.candidates.map(entry => entry.descriptor.path),
        [fixture.candidate, litePath]);
    assert.equal(after.resources[fixture.candidate], state.candidates.at(0));
    assert.equal(after.resources[litePath], state.candidates.at(1));
    state.controller.dispose();
    assert.equal(new Set(state.released).size, state.released.length);
});

test(fixture.titles.down, async () =>
{
    const state = controllerHarness({ terminal: true, missing: fixture.terminalOriginal });
    await state.controller.refresh();
    state.controller.settle();
    const current = state.controller.current;
    assert.equal(current.assembly.heldFrames[fixture.heldStance].path, fixture.candidate);
    assert.equal(current.defeatedFrame.path, fixture.terminalOriginal);
    assert.deepEqual(current.plan.blockedSets, [fixture.terminalSet]);
    assert.equal(current.resources[fixture.terminalOriginal].image, state.borrowedImage);
    state.controller.dispose();
});

test(fixture.titles.lease, async () =>
{
    const state = controllerHarness();
    await state.controller.refresh();
    state.controller.settle();
    const active = state.controller.acquire(fixture.owner);
    const previous = active.context;
    const previousRoot = [...previous.calibration.frames[fixture.candidate].root];
    state.inputs = structuredClone(state.inputs);
    state.inputs.revision = fixture.revisionB;
    state.inputs.calibration.frames[fixture.candidate].scale = fixture.changedScale;
    state.inputs.calibration.frames[fixture.candidate].root = fixture.changedRoot;
    state.inputs.calibration.frames[fixture.candidate].headYLogical = fixture.changedHeadY;
    await state.controller.refresh();
    assert.equal(state.controller.settle(), false);
    assert.equal(state.controller.current, previous);
    assert.deepEqual(previous.calibration.frames[fixture.candidate].root, previousRoot);
    state.controller.release(active);
    assert.equal(state.controller.settle(), true);
    assert.equal(state.controller.current.calibration.frames[fixture.candidate].scale,
        fixture.changedScale);
    assert.deepEqual(state.controller.current.rawReady, previous.rawReady);
    state.controller.dispose();
});

test(fixture.titles.reader, async () =>
{
    const malformed = {
        mode: protocol.modes.authoring,
        revision: fixture.revisionA,
        rules: {},
        calibration: {},
        availability: {},
    };
    const fallback = await ReadPlayerSourceInputs({
        fetchImpl: async () => ({ ok: true, json: async () => malformed }),
    });
    assert.equal(fallback.rules.sourceSelections.enabled, false);
    assert.ok(fallback.calibration.frames[fixture.candidate]);
    const actual = sourceInputs();
    const authoring = await ReadPlayerSourceInputs({
        fetchImpl: async () => ({ ok: true, json: async () => actual }),
    });
    assert.equal(authoring.rules.sourceSelections.enabled, true);
    assert.deepEqual(authoring.rules.sourceSets, actual.rules.sourceSets);
});

test(fixture.titles.policy, () =>
{
    const before = CreateOriginalPlayerSourceContext({ classId: fixture.classId });
    const rules = structuredClone(playerPlacementRules);
    rules.heldPoseSelections[fixture.classId][fixture.policyStance] = fixture.policyPose;
    const contextual = CreateOriginalPlayerSourceContext({ classId: fixture.classId, rules });
    assert.equal(contextual.assembly.heldFrames[fixture.policyStance].path, fixture.policyFile);
    assert.notEqual(before.assembly.heldFrames[fixture.policyStance].path, fixture.policyFile);
    assert.ok(KnownPlayerFrames()[fixture.original]);
    assert.ok(contextual.sourceContext.originalPaths.includes(fixture.terminalOriginal));
});

test(fixture.titles.pipeline, async () =>
{
    const decoded = [];
    const releases = [];
    let litePath;
    const state = controllerHarness({
        candidateLoaderFactory: options => CreatePlayerSourceRasterLoader({
            ...options,
            fetchImpl: async path => ({
                ok: true,
                arrayBuffer: async () => new Uint8Array(png.bytes[path === litePath
                    ? png.lite.path : png.full.path]).buffer,
            }),
            decode: async bytes =>
            {
                const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
                const image = {
                    naturalWidth: view.getUint32(png.widthOffset),
                    naturalHeight: view.getUint32(png.heightOffset),
                };
                decoded.push(image);
                return { image, release: () => releases.push(image) };
            },
        }),
    });
    const frame = state.inputs.calibration.frames[fixture.candidate];
    frame.exportSha256 = png.full.sha256;
    frame.nativeReferenceSize = png.calibration.nativeReferenceSize;
    frame.rasterVariants.lite.sha256 = png.lite.sha256;
    frame.rasterVariants.lite.nativeSize = png.calibration.rasterVariants.lite.nativeSize;
    litePath = frame.rasterVariants.lite.path;
    const available = state.inputs.availability.sets[fixture.sourceSet].members[fixture.candidate];
    available.full.sha256 = png.full.sha256;
    available.lite.sha256 = png.lite.sha256;
    await state.controller.refresh();
    state.controller.settle();
    const current = state.controller.current;
    assert.equal(current.assembly.heldFrames[fixture.heldStance].path, fixture.candidate);
    const dimensions = decoded.map(image => [image.naturalWidth, image.naturalHeight]);
    const expectedDimensions = [
        png.calibration.nativeReferenceSize,
        png.calibration.rasterVariants.lite.nativeSize,
    ];
    const byWidth = (first, second) => first.at(fixture.firstIndex) - second.at(fixture.firstIndex);
    assert.deepEqual(dimensions.sort(byWidth), expectedDimensions.sort(byWidth));
    assert.equal(current.resources[fixture.candidate].receipt.verified.sha256, png.full.sha256);
    assert.equal(current.resources[litePath].receipt.verified.sha256, png.lite.sha256);
    state.controller.dispose();
    assert.deepEqual(releases, decoded);
});


function deferred()
{
    let resolve;
    const promise = new Promise(accept =>
    {
        resolve = accept;
    });
    return { promise, resolve };
}

test(fixture.titles.pendingDown, async () =>
{
    for (const terminal of [false, true])
    {
        const down = deferred();
        const state = controllerHarness({
            terminal,
            originalHook: descriptor => descriptor.path === fixture.terminalOriginal
                ? down.promise : undefined,
        });
        let ready = false;
        const refreshing = state.controller.refresh().then(result =>
        {
            ready = result;
        });
        try
        {
            await setImmediate();
            assert.equal(ready, true);
            assert.equal(state.controller.settle(), true);
            assert.equal(state.controller.current.assembly.heldFrames[fixture.heldStance].path,
                fixture.candidate);
            assert.equal(state.controller.current.defeatedFrame.path, fixture.terminalOriginal);
            assert.equal(state.controller.current.resources[fixture.terminalOriginal].image,
                state.borrowedImage);
            const lease = state.controller.acquire(fixture.owner);
            const before = state.controller.current;
            down.resolve();
            await setImmediate();
            assert.equal(state.controller.current, before);
            assert.equal(state.controller.settle(), false);
            state.controller.release(lease);
            assert.equal(state.controller.settle(), true);
            assert.equal(state.controller.current.defeatedFrame.path,
                terminal ? fixture.terminalCandidate : fixture.terminalOriginal);
            assert.notEqual(state.controller.current.resources[fixture.terminalOriginal].image,
                state.borrowedImage);
        }
        finally
        {
            down.resolve();
            await refreshing;
            state.controller.dispose();
        }
        assert.equal(new Set(state.released).size, state.released.length);
    }
});

test(fixture.titles.disposeExtra, async () =>
{
    const down = deferred();
    const state = controllerHarness({
        terminal: true,
        originalHook: descriptor => descriptor.path === fixture.terminalOriginal
            ? down.promise : undefined,
    });
    const refreshing = state.controller.refresh();
    await setImmediate();
    state.controller.dispose();
    down.resolve();
    await refreshing;
    await setImmediate();
    assert.equal(new Set(state.released).size, state.released.length);
    assert.equal(state.released.filter(resource =>
        resource.descriptor.path === fixture.terminalOriginal).length,
    fixture.singleReleaseCount);
});


test(fixture.titles.staleExtra, async () =>
{
    const staleDown = deferred();
    let pending = true;
    const state = controllerHarness({
        terminal: true,
        originalHook: descriptor => descriptor.path === fixture.terminalOriginal && pending
            ? staleDown.promise : undefined,
    });
    await state.controller.refresh();
    state.controller.settle();
    const lease = state.controller.acquire(fixture.owner);
    pending = false;
    state.inputs = structuredClone(state.inputs);
    state.inputs.revision = fixture.revisionB;
    await state.controller.refresh();
    assert.equal(state.controller.settle(), false);
    state.controller.release(lease);
    assert.equal(state.controller.settle(), true);
    const fresh = state.controller.current;
    assert.equal(fresh.defeatedFrame.path, fixture.terminalCandidate);
    staleDown.resolve();
    await setImmediate();
    assert.equal(state.controller.current, fresh);
    assert.equal(state.controller.settle(), false);
    state.controller.dispose();
    assert.equal(new Set(state.released).size, state.released.length);
});


test(fixture.titles.ownedCarry, async () =>
{
    const down = deferred();
    let pending = false;
    const state = controllerHarness({
        originalHook: descriptor => descriptor.path === fixture.terminalOriginal && pending
            ? down.promise : undefined,
    });
    await state.controller.refresh();
    state.controller.settle();
    const original = state.controller.current.resources[fixture.terminalOriginal];
    pending = true;
    await state.controller.refresh();
    state.controller.settle();
    assert.equal(state.controller.current.resources[fixture.terminalOriginal], original);
    assert.equal(state.released.includes(original), false);
    const lease = state.controller.acquire(fixture.owner);
    down.resolve();
    await setImmediate();
    assert.equal(state.controller.settle(), false);
    assert.equal(state.released.includes(original), false);
    state.controller.release(lease);
    state.controller.settle();
    assert.notEqual(state.controller.current.resources[fixture.terminalOriginal], original);
    assert.equal(state.released.includes(original), true);
    state.controller.dispose();
    assert.equal(state.released.includes(original), true);
    assert.equal(new Set(state.released).size, state.released.length);
});

test(fixture.titles.failedExtra, async () =>
{
    const down = deferred();
    const state = controllerHarness({
        missing: fixture.rawReady,
        originalHook: descriptor => descriptor.path === fixture.terminalOriginal
            ? down.promise : undefined,
    });
    assert.equal(await state.controller.refresh(), false);
    down.resolve();
    await setImmediate();
    assert.equal(state.controller.settle(), false);
    assert.equal(state.controller.current.assembly.heldFrames[fixture.heldStance].path,
        fixture.original);
    assert.equal(state.released.filter(resource =>
        resource.descriptor.path === fixture.terminalOriginal).length, fixture.singleReleaseCount);
    state.controller.dispose();
    assert.equal(new Set(state.released).size, state.released.length);
});
