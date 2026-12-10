import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import fixture from './fixtures/player-source-session.json' with { type: 'json' };
import selection from './fixtures/player-source-selection.json' with { type: 'json' };
import { CreatePlayerSourceSession } from '../src/model/PlayerSourceSession.js';
import { ResolvePlayerSourcePlan } from '../src/model/PlayerSourceSelection.js';
import { ResolvePlayerFrameCalibration } from '../src/model/PlayerFrameCalibration.js';
import { DerivePlayerSourceAvailability } from '../tools/lib/player-source-availability.mjs';

const [candidateA, candidateB] = selection.definition.members;
const [independentPath] = selection.independentDefinition.members;

function sourcePlan(independent = false)
{
    const definitions = independent
        ? [selection.definition, selection.independentDefinition]
        : [selection.definition];
    return ResolvePlayerSourcePlan({
        classId: selection.classId,
        definitions,
        intent: {
            enabled: true,
            classes: { [selection.classId]: definitions.map(definition => definition.id) },
        },
        availability: DerivePlayerSourceAvailability({
            rules: { sourceSets: definitions },
            calibration: selection.calibration,
            release: selection.release,
            manifest: selection.manifest,
            manifestSha256: selection.manifestSha256,
        }),
        calibrationFor: path => ResolvePlayerFrameCalibration(selection.calibration, path),
    });
}

function originalContext()
{
    const frames = {
        held: structuredClone(selection.originalA),
        opening: structuredClone(selection.originalA),
        ready: structuredClone(selection.unchanged),
    };
    return {
        assembly: {
            frames,
            family: { frames },
            heldFrames: { held: frames.held },
        },
        defeatedFrame: structuredClone(selection.originalB),
    };
}

function controlledSession(options = {})
{
    const requests = [];
    const releases = [];
    const commits = [];
    const original = { marker: fixture.decodeMarker };
    const session = CreatePlayerSourceSession({
        originalContext: originalContext(),
        originalResources: { [selection.originalA.path]: original },
        load: (descriptor, signal) => new Promise((resolve, reject) =>
        {
            const resource = { descriptor, marker: fixture.decodeMarker, opaque: () => true };
            requests.push({
                descriptor,
                signal,
                resource,
                succeed: () => resolve({ resource, release: () => releases.push(resource) }),
                fail: () => reject(new Error(fixture.error)),
            });
        }),
        onCommit: context => commits.push(context),
        ...options,
    });
    return { session, requests, releases, commits, original };
}

function finish(requests)
{
    for (const request of requests)
    {
        request.succeed();
    }
}

test(fixture.titles.atomic, async () =>
{
    const state = controlledSession();
    const before = state.session.current;
    const preparing = state.session.refresh({
        plan: sourcePlan(),
        revision: fixture.revisions.first,
    });
    assert.deepEqual(state.requests.map(request => request.descriptor.path), [
        candidateA,
        selection.calibration.frames[candidateA].rasterVariants.lite.path,
        candidateB,
        selection.calibration.frames[candidateB].rasterVariants.lite.path,
    ]);
    assert.equal(state.session.current, before);
    assert.equal(state.session.settle(), false);
    finish(state.requests);
    assert.equal(await preparing, true);
    assert.equal(state.session.current, before);
    const unusedReactionFactory = () => state.session.acquire(fixture.owner);
    assert.equal(typeof unusedReactionFactory, typeof controlledSession);
    assert.equal(state.session.current, before);
    assert.equal(state.session.settle(), true);
    const current = state.session.current;
    assert.equal(current.assembly.frames.held.path, candidateA);
    assert.equal(current.assembly.frames.opening.path, candidateA);
    assert.equal(current.assembly.heldFrames.held.path, candidateA);
    assert.equal(current.defeatedFrame.path, candidateB);
    assert.equal(current.revision, fixture.revisions.first);
    assert.deepEqual(current.assembly.frames.held.size, [
        ...selection.calibration.frames[candidateA].authoredFrame.size,
    ]);
    assert.equal(current.resources[candidateA], state.requests[fixture.firstRequest].resource);
    assert.equal(current.resources[selection.originalA.path], state.original);
    for (const request of state.requests)
    {
        const member = selection.calibration.frames[request.descriptor.canonicalPath];
        const expectedHash = request.descriptor.path === request.descriptor.canonicalPath
            ? member.exportSha256
            : member.rasterVariants.lite.sha256;
        assert.equal(request.descriptor.sha256, expectedHash);
        assert.ok(Object.isFrozen(request.descriptor));
    }
    assert.deepEqual(state.commits, [current]);
    state.session.dispose();
    assert.equal(state.releases.length, state.requests.length);
});

test(fixture.titles.failure, async () =>
{
    const state = controlledSession();
    const preparing = state.session.refresh({ plan: sourcePlan(true) });
    for (const request of state.requests)
    {
        if (request.descriptor.path === selection.calibration.frames[candidateB].authoredFrame.lite)
        {
            request.fail();
        }
        else
        {
            request.succeed();
        }
    }
    await preparing;
    state.session.settle();
    const current = state.session.current;
    assert.equal(current.assembly.frames.held.path, selection.originalA.path);
    assert.equal(current.defeatedFrame.path, selection.originalB.path);
    assert.equal(current.assembly.frames.ready.path, independentPath);
    assert.equal(current.resources[candidateA], undefined);
    assert.deepEqual(current.plan.blockedSets, [selection.setId]);
    for (const request of state.requests.filter(request =>
        request.descriptor.canonicalPath !== independentPath
        && request.descriptor.path !== selection.calibration.frames[candidateB].authoredFrame.lite))
    {
        assert.ok(state.releases.includes(request.resource));
    }
    state.session.dispose();
    assert.equal(new Set(state.releases).size, state.releases.length);
});

test(fixture.titles.mutation, async () =>
{
    const supplied = originalContext();
    const state = controlledSession({ originalContext: supplied });
    const plan = sourcePlan();
    const expectedRoot = [...plan.sets[fixture.firstRequest].replacements[fixture.firstRequest]
        .calibration.root];
    const preparing = state.session.refresh({ plan });
    supplied.assembly.frames.held.path = fixture.mutatedPath;
    const firstReplacement = plan.sets[fixture.firstRequest].replacements[fixture.firstRequest];
    firstReplacement.frame.path = fixture.mutatedPath;
    plan.sets[fixture.firstRequest].replacements[fixture.firstRequest]
        .calibration.root[fixture.firstRequest] = fixture.mutatedCoordinate;
    finish(state.requests);
    await preparing;
    state.session.settle();
    assert.equal(state.session.current.assembly.frames.held.path, candidateA);
    const replacement = state.session.current.plan.byOriginalPath[selection.originalA.path];
    assert.deepEqual(replacement.calibration.root, expectedRoot);
    assert.ok(Object.isFrozen(replacement.calibration.root));
    assert.equal(Object.isFrozen(state.requests[fixture.firstRequest].resource), false);
    state.session.dispose();
});

test(fixture.titles.stale, async () =>
{
    const state = controlledSession();
    const first = state.session.refresh({
        plan: sourcePlan(),
        revision: fixture.revisions.first,
    });
    state.requests[fixture.firstRequest].succeed();
    await Promise.resolve();
    const oldRequests = [...state.requests];
    const second = state.session.refresh({
        plan: sourcePlan(),
        revision: fixture.revisions.second,
    });
    assert.ok(state.releases.includes(oldRequests[fixture.firstRequest].resource));
    assert.ok(oldRequests.every(request => request.signal.aborted));
    finish(state.requests.filter(request => !oldRequests.includes(request)));
    assert.equal(await second, true);
    state.session.settle();
    finish(oldRequests);
    assert.equal(await first, false);
    assert.equal(state.session.current.revision, fixture.revisions.second);
    assert.deepEqual(oldRequests.map(request => state.releases.includes(request.resource)),
        oldRequests.map(() => true));
    state.session.dispose();
    assert.equal(new Set(state.releases).size, state.releases.length);
});

test(fixture.titles.lease, async () =>
{
    const state = controlledSession();
    const initialLease = state.session.acquire(fixture.owner);
    const preparing = state.session.refresh({ plan: sourcePlan() });
    finish(state.requests);
    await preparing;
    assert.equal(state.session.settle(), false);
    assert.equal(initialLease.context.assembly.frames.held.path, selection.originalA.path);
    assert.equal(state.session.release(initialLease), true);
    assert.equal(state.session.release(initialLease), false);
    assert.equal(state.session.settle(), true);
    const active = state.session.acquire(fixture.owner);
    const second = state.session.refresh({
        plan: sourcePlan(),
        revision: fixture.revisions.second,
    });
    finish(state.requests);
    await second;
    const passive = () => state.session.current;
    assert.equal(passive(), active.context);
    assert.equal(state.session.settle(), false);
    state.session.release(active);
    assert.equal(state.session.settle(), true);
    assert.ok(state.releases.length);
    assert.equal(state.session.current.revision, fixture.revisions.second);
    assert.equal(state.session.settle(), false);
    state.session.dispose();
    assert.equal(new Set(state.releases).size, state.releases.length);
});

test(fixture.titles.dispose, async () =>
{
    const state = controlledSession();
    const preparing = state.session.refresh({ plan: sourcePlan() });
    finish(state.requests);
    await preparing;
    state.session.settle();
    const active = state.session.acquire(fixture.owner);
    const loaded = [...state.requests];
    const pending = state.session.refresh({ plan: sourcePlan() });
    state.session.dispose();
    assert.equal(state.session.acquire(fixture.owner), null);
    assert.equal(state.session.settle(), false);
    assert.deepEqual(state.releases, []);
    finish(state.requests.filter(request => !loaded.includes(request)));
    assert.equal(await pending, false);
    for (const request of loaded)
    {
        assert.equal(state.releases.includes(request.resource), false);
    }
    state.session.release(active);
    const requestedResources = state.requests.map(request => request.resource);
    assert.deepEqual(new Set(state.releases), new Set(requestedResources));
    assert.equal(await state.session.refresh({ plan: sourcePlan() }), false);
});

test(fixture.titles.partial, async () =>
{
    const context = originalContext();
    delete context.defeatedFrame;
    const state = controlledSession({ originalContext: context });
    const preparing = state.session.refresh({ plan: sourcePlan(true) });
    assert.equal(state.requests.length, fixture.variantsPerMember);
    finish(state.requests);
    assert.equal(await preparing, true);
    state.session.settle();
    assert.equal(state.session.current.assembly.frames.held.path, selection.originalA.path);
    assert.equal(state.session.current.assembly.frames.ready.path, independentPath);
    state.session.dispose();
});

test(fixture.titles.pending, async () =>
{
    const state = controlledSession();
    const first = state.session.refresh({ plan: sourcePlan() });
    finish(state.requests);
    await first;
    const firstRequests = [...state.requests];
    const second = state.session.refresh({ plan: sourcePlan() });
    const firstResources = firstRequests.map(request => request.resource);
    assert.deepEqual(new Set(state.releases), new Set(firstResources));
    finish(state.requests.filter(request => !firstRequests.includes(request)));
    await second;
    state.session.dispose();
    state.session.dispose();
    assert.equal(new Set(state.releases).size, state.releases.length);
    assert.equal(state.releases.length, state.requests.length);
    assert.deepEqual(state.commits, []);
});

test(fixture.titles.missingResource, async () =>
{
    const releases = [];
    const state = controlledSession({
        load: async descriptor => ({ release: () => releases.push(descriptor.path) }),
    });
    await state.session.refresh({ plan: sourcePlan() });
    state.session.settle();
    assert.equal(state.session.current.assembly.frames.held.path, selection.originalA.path);
    assert.equal(state.session.current.defeatedFrame.path, selection.originalB.path);
    assert.equal(releases.length, selection.definition.members.length * fixture.variantsPerMember);
    state.session.dispose();
});

test(fixture.titles.earlyFailure, async () =>
{
    const state = controlledSession();
    const preparing = state.session.refresh({ plan: sourcePlan(true) });
    state.requests[fixture.firstRequest].succeed();
    state.requests[fixture.secondRequest].fail();
    for (const request of state.requests.filter(request =>
        request.descriptor.canonicalPath === independentPath))
    {
        request.succeed();
    }
    await setImmediate();
    try
    {
        assert.equal(state.session.settle(), true);
        assert.equal(await preparing, true);
        assert.equal(state.session.current.assembly.frames.ready.path, independentPath);
        assert.equal(state.session.current.defeatedFrame.path, selection.originalB.path);
        assert.ok(state.releases.includes(state.requests[fixture.firstRequest].resource));
        const failedRequests = state.requests.filter(request =>
            request.descriptor.canonicalPath !== independentPath);
        const independentRequests = state.requests.filter(request =>
            request.descriptor.canonicalPath === independentPath);
        assert.ok(failedRequests.every(request => request.signal.aborted));
        assert.ok(independentRequests.every(request => !request.signal.aborted));
    }
    finally
    {
        finish(state.requests);
        await preparing;
        state.session.dispose();
    }
    await setImmediate();
    assert.equal(new Set(state.releases).size, state.releases.length);
});
