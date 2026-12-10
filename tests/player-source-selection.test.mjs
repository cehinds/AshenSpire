import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/player-source-selection.json' with { type: 'json' };
import {
    ResolvePlayerSourcePlan,
    ApplyPlayerSourcePlan,
} from '../src/model/PlayerSourceSelection.js';
import { DerivePlayerSourceAvailability } from '../tools/lib/player-source-availability.mjs';
import { SetFieldValue } from '../tools/score-studio/contentEditor/fieldPaths.js';
import { ResolvePlayerFrameCalibration } from '../src/model/PlayerFrameCalibration.js';

const [firstPath, secondPath] = fixture.definition.members;

function availability(
    manifest = fixture.manifest,
    calibration = fixture.calibration,
    definitions = [fixture.definition],
)
{
    return DerivePlayerSourceAvailability({
        rules: { sourceSets: definitions },
        calibration,
        release: fixture.release,
        manifest,
        manifestSha256: fixture.manifestSha256,
    });
}

function plan(overrides = {})
{
    return ResolvePlayerSourcePlan({
        classId: fixture.classId,
        definitions: [fixture.definition],
        intent: { enabled: true, classes: { [fixture.classId]: [fixture.setId] } },
        availability: availability(),
        calibrationFor: path => ResolvePlayerFrameCalibration(fixture.calibration, path),
        ...overrides,
    });
}

test(fixture.titles.availability, () =>
{
    assert.ok(availability().sets[fixture.setId]?.verified);
    for (const invalid of fixture.invalidVariants)
    {
        const manifest = structuredClone(fixture.manifest);
        manifest.assets[invalid.path] = invalid.value;
        assert.deepEqual(availability(manifest).sets, {});
    }
    const calibration = structuredClone(fixture.calibration);
    delete calibration.frames[firstPath].authoredFrame;
    assert.deepEqual(availability(fixture.manifest, calibration).sets, {});
    delete calibration.frames[firstPath].root;
    assert.deepEqual(availability(fixture.manifest, calibration).sets, {});
});

test(fixture.titles.typedIntent, () =>
{
    for (const flag of fixture.invalidEnableFlags)
    {
        const intent = { enabled: flag, classes: { [fixture.classId]: [fixture.setId] } };
        assert.deepEqual(plan({ intent }).byOriginalPath, {});
        const injected = availability();
        injected.sets[fixture.setId].verified = flag;
        assert.deepEqual(plan({ availability: injected }).byOriginalPath, {});
    }
    for (const definitions of fixture.invalidSourceSets)
    {
        assert.deepEqual(plan({ definitions }).byOriginalPath, {});
        assert.deepEqual(availability(fixture.manifest, fixture.calibration, definitions).sets, {});
    }
});

test(fixture.titles.partialContext, () =>
{
    const definitions = [fixture.definition, fixture.independentDefinition];
    const selected = plan({
        definitions,
        intent: {
            enabled: true,
            classes: { [fixture.classId]: definitions.map(definition => definition.id) },
        },
        availability: availability(fixture.manifest, fixture.calibration, definitions),
    });
    const frames = { held: fixture.originalA, ready: fixture.unchanged };
    const assembly = { frames, family: { frames }, heldFrames: { held: fixture.originalA } };
    const partial = ApplyPlayerSourcePlan({ assembly, plan: selected });
    const [independentPath] = fixture.independentDefinition.members;
    assert.equal(partial.assembly.frames.held.path, fixture.originalA.path);
    assert.equal(partial.assembly.frames.ready.path, independentPath);
    assert.deepEqual(partial.plan.blockedSets, [fixture.setId]);
    const complete = ApplyPlayerSourcePlan({
        assembly,
        plan: selected,
        sourceContext: { originalPaths: [fixture.originalB.path] },
    });
    assert.equal(complete.assembly.frames.held.path, firstPath);
    assert.equal(complete.assembly.family.frames.held.path, firstPath);
    assert.equal(complete.assembly.frames.ready.path, independentPath);
    assert.deepEqual(complete.plan.blockedSets, []);
    const withDefeated = ApplyPlayerSourcePlan({
        assembly,
        plan: selected,
        defeatedFrame: fixture.originalB,
    });
    assert.equal(withDefeated.defeatedFrame.path, secondPath);
});

test(fixture.titles.mapper, () =>
{
    const originals = {
        held: fixture.originalA,
        opening: fixture.originalA,
        impact: fixture.originalB,
    };
    const assembly = {
        family: { frames: originals },
        frames: { ...originals, ready: fixture.unchanged },
        heldFrames: { held: fixture.originalA },
        pilotFrames: { sharedAlias: fixture.originalA },
    };
    const before = structuredClone(assembly);
    const mapped = ApplyPlayerSourcePlan({
        assembly,
        defeatedFrame: fixture.originalB,
        plan: plan(),
    });
    const expected = {
        ...fixture.calibration.frames[firstPath].authoredFrame,
        path: firstPath,
    };
    assert.deepEqual(mapped.assembly.frames.held, expected);
    assert.deepEqual(mapped.assembly.frames.opening, expected);
    assert.deepEqual(mapped.assembly.pilotFrames.sharedAlias, expected);
    assert.equal(mapped.assembly.frames.ready, fixture.unchanged);
    assert.equal(mapped.defeatedFrame.path, secondPath);
    assert.deepEqual(assembly, before);
    assert.equal(fixture.originalA, assembly.frames.held);
});

test(fixture.titles.negative, () =>
{
    const disabled = plan({ intent: { enabled: false } });
    assert.deepEqual(disabled.byOriginalPath, {});
    assert.deepEqual(plan({ classId: fixture.otherClass }).byOriginalPath, {});
    assert.deepEqual(plan({ calibrationFor: () => null }).blockedSets, [fixture.setId]);
    const tampered = availability();
    delete tampered.sets[fixture.setId].members[secondPath];
    assert.deepEqual(plan({ availability: tampered }).byOriginalPath, {});
    const invalid = plan({
        intent: { enabled: true, classes: { [fixture.classId]: [fixture.missingSet] } },
    });
    assert.deepEqual(invalid.blockedSets, [fixture.missingSet]);
    const duplicate = plan({ definitions: [fixture.definition, fixture.definition] });
    assert.deepEqual(duplicate.blockedSets, [fixture.setId]);
    const wrongClass = { ...fixture.definition, classId: fixture.otherClass };
    assert.deepEqual(plan({ definitions: [wrongClass] }).blockedSets, [fixture.setId]);
    const wrongHash = availability();
    wrongHash.sets[fixture.setId].members[firstPath].full.sha256 = fixture.manifestSha256;
    assert.deepEqual(plan({ availability: wrongHash }).byOriginalPath, {});
    const conflictDefinition = { ...fixture.definition, id: fixture.missingSet };
    const conflictingAvailability = availability();
    conflictingAvailability.sets[fixture.missingSet] = conflictingAvailability.sets[fixture.setId];
    const conflict = plan({
        definitions: [fixture.definition, conflictDefinition],
        availability: conflictingAvailability,
        intent: {
            enabled: true,
            classes: { [fixture.classId]: [fixture.setId, fixture.missingSet] },
        },
    });
    assert.deepEqual(conflict.byOriginalPath, {});
    assert.deepEqual(conflict.blockedSets, [fixture.setId, fixture.missingSet]);
});

test(fixture.titles.metadata, () =>
{
    for (const invalid of fixture.invalidMetadata)
    {
        const calibration = structuredClone(fixture.calibration);
        const frame = calibration.frames[firstPath];
        for (const edit of invalid.edits || [invalid])
        {
            SetFieldValue(frame, edit.path, edit.remove ? undefined : edit.value);
        }
        const injected = availability();
        const injectedMember = injected.sets[fixture.setId].members[firstPath];
        injectedMember.full.sha256 = frame.exportSha256;
        injectedMember.lite.sha256 = frame.rasterVariants.lite.sha256;
        const resolved = plan({
            availability: injected,
            calibrationFor: path => ResolvePlayerFrameCalibration(calibration, path),
        });
        assert.deepEqual(resolved.byOriginalPath, {}, invalid.label || invalid.path);
        assert.deepEqual(availability(fixture.manifest, calibration).sets, {},
            invalid.label || invalid.path);
    }
    const rectangular = structuredClone(fixture.calibration);
    const frame = rectangular.frames[firstPath];
    const metadata = fixture.rectangularMetadata;
    frame.nativeReferenceSize = metadata.nativeReferenceSize;
    frame.authoredFrame.size = metadata.size;
    frame.authoredFrame.bounds = metadata.bounds;
    frame.rasterVariants.lite.logicalSize = metadata.size;
    frame.rasterVariants.lite.nativeSize = metadata.liteNativeSize;
    assert.ok(availability(fixture.manifest, rectangular).sets[fixture.setId]?.verified);
});

test(fixture.titles.calibrationPrecedence, () =>
{
    const calibration = structuredClone(fixture.calibration);
    const frame = calibration.frames[firstPath];
    frame.family = fixture.familyId;
    const explicit = ResolvePlayerFrameCalibration(calibration, firstPath);
    assert.equal(explicit.scale, fixture.calibration.frames[firstPath].scale);
    assert.deepEqual(explicit.root, fixture.calibration.frames[firstPath].root);
    delete frame.scale;
    delete frame.root;
    const inherited = ResolvePlayerFrameCalibration(calibration, firstPath);
    assert.equal(inherited.scale, fixture.calibration.families[fixture.familyId].scale);
    assert.deepEqual(inherited.root, fixture.calibration.families[fixture.familyId].root);
    assert.ok(availability(fixture.manifest, calibration).sets[fixture.setId]?.verified);
    delete frame.family;
    const defaults = ResolvePlayerFrameCalibration(calibration, firstPath);
    assert.equal(defaults.scale, fixture.calibration.defaults.scale);
    assert.deepEqual(defaults.root, fixture.calibration.defaults.root);
    assert.ok(availability(fixture.manifest, calibration).sets[fixture.setId]?.verified);
});
