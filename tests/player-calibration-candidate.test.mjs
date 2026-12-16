import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PlayerSourceExportRecords } from '../tools/lib/player-source-export-records.mjs';
import fixture from './fixtures/player-calibration-candidate.json' with { type: 'json' };
import table from '../games/ashenspire/content/playerFrameCalibration.json' with { type: 'json' };
import config from
    '../tools/score-studio/contentEditor/playerCalibrationCandidateConfig.json' with {
    type: 'json',
};
import {
    PlayerCalibrationCandidate,
} from '../tools/score-studio/contentEditor/playerCalibrationCandidateModel.js';

function fullRecord(calibration)
{
    return {
        runtimeId: fixture.candidate,
        sha256: calibration.exportSha256,
        nativeSize: calibration.nativeReferenceSize,
        logicalSize: calibration.authoredFrame.size,
        source: calibration.sourcePath.split(fixture.slash).at(fixture.lastIndex),
        sourceSha256: calibration.sourceSha256,
        sourceNativeSize: calibration.sourceNativeSize,
    };
}

function liteRecord(calibration)
{
    return {
        runtimeId: fixture.candidate,
        fullSha256: calibration.exportSha256,
        liteRuntimeId: calibration.rasterVariants.lite.path,
        liteSha256: calibration.rasterVariants.lite.sha256,
        fullNativeSize: calibration.nativeReferenceSize,
        liteNativeSize: calibration.rasterVariants.lite.nativeSize,
        logicalSize: calibration.rasterVariants.lite.logicalSize,
    };
}

function input()
{
    const calibration = structuredClone(table.frames[fixture.candidate]);
    const existingFrames = structuredClone(table.frames);
    delete existingFrames[fixture.candidate];

    return {
        candidatePath: fixture.candidate,
        annotation: {
            schemaVersion: fixture.version,
            candidatePath: fixture.candidate,
            reviewEvidence: fixture.reviewEvidence,
            calibration,
        },
        fullManifest: {
            entries: [fullRecord(calibration)],
        },
        liteManifest: {
            entries: [liteRecord(calibration)],
        },
        existingFrames,
    };
}

function resolveParts(options, parts)
{
    return parts.map(part =>
        part === fixture.originalToken
            ? options.annotation.calibration.replacesPath
            : part
    );
}

function valueAt(options, parts)
{
    return resolveParts(options, parts).reduce((value, key) => value[key], options);
}

function crossedOwners(ownerCase)
{
    const options = input();
    const calibration = options.annotation.calibration;
    const decoy = fullRecord(calibration);
    const unrelated = fullRecord(calibration);
    unrelated.runtimeId = fixture.newCandidate;
    decoy.exports = ownerCase.nonmatchingExports
        ? [unrelated]
        : [];
    const actualOwner = {
        source: fixture.wrongOwnerSource,
        sourceSha256: fixture.otherHash,
        sourceNativeSize: fixture.cellDimensions,
        exports: [fullRecord(calibration)],
    };
    options.fullManifest.entries = [decoy, actualOwner];
    return {
        options,
        decoy,
        actualOwner,
    };
}

function change(options, mutation)
{
    const parts = resolveParts(options, mutation.path);
    const key = parts.pop();
    const parent = parts.reduce((value, part) => value[part], options);
    if (mutation.remove)
    {
        delete parent[key];
        return;
    }
    if (mutation.duplicate)
    {
        parent[key].push(structuredClone(parent[key][fixture.zero]));
        return;
    }
    const value = mutation.from
        ? structuredClone(valueAt(options, mutation.from))
        : mutation.value;
    Object.defineProperty(parent, key, {
        value,
        enumerable: true,
        configurable: true,
        writable: true,
    });
}

test(fixture.titles.detached, () =>
{
    const options = input();
    const before = structuredClone(options);
    const result = PlayerCalibrationCandidate.Build(options);

    assert.deepEqual(result.problems, []);
    assert.deepEqual(result.candidate.record, before.annotation.calibration);
    assert.equal(result.candidate.path, fixture.candidate);
    assert.equal(result.physicalVerification, fixture.pendingStatus);
    const reference = before.existingFrames[before.annotation.calibration.replacesPath];
    assert.deepEqual(result.originalCalibrationReference.record, reference);
    assert.notEqual(result.candidate.record, options.annotation.calibration);
    assert.notEqual(result.originalCalibrationReference.record, reference);

    result.candidate.record.root[fixture.zero] += fixture.unit;
    result.originalCalibrationReference.record.root[fixture.zero] += fixture.unit;
    assert.deepEqual(options, before);
    assert.deepEqual(table.frames[fixture.candidate], before.annotation.calibration);
});

test(fixture.titles.nested, () =>
{
    const options = input();
    const original = options.fullManifest.entries[fixture.zero];
    options.fullManifest.entries = [{
        source: original.source,
        sourceSha256: original.sourceSha256,
        sourceNativeSize: original.sourceNativeSize,
        exports: [{
            runtimeId: original.runtimeId,
            sha256: original.sha256,
            nativeDimensions: original.nativeSize,
            logicalDimensions: original.logicalSize,
        }],
    }];
    assert.deepEqual(PlayerCalibrationCandidate.Build(options).problems, []);
});

for (const ownerCase of fixture.crossedOwnerCases)
{
    test(ownerCase.title, () =>
    {
        const {
            options,
            decoy,
            actualOwner,
        } = crossedOwners(ownerCase);
        const calibration = options.annotation.calibration;
        const before = structuredClone(options);
        assert.equal(PlayerSourceExportRecords.Full({
            manifest: options.fullManifest,
            path: options.candidatePath,
            calibration,
        }), true);
        const rejected = PlayerCalibrationCandidate.Build(options);
        assert.equal(rejected.candidate, null);
        assert.ok(rejected.problems.some(problem => problem.code === fixture.sourceCode));
        assert.deepEqual(options, before);

        actualOwner.source = decoy.source;
        actualOwner.sourceSha256 = calibration.sourceSha256;
        actualOwner.sourceNativeSize = calibration.sourceNativeSize;
        decoy.source = fixture.wrongOwnerSource;
        decoy.sourceSha256 = fixture.otherHash;
        decoy.sourceNativeSize = fixture.cellDimensions;
        const validBefore = structuredClone(options);
        const accepted = PlayerCalibrationCandidate.Build(options);
        assert.deepEqual(accepted.problems, []);
        assert.deepEqual(accepted.candidate.record, calibration);
        assert.deepEqual(options, validBefore);
    });
}

test(fixture.titles.newIdentity, () =>
{
    const options = input();
    options.existingFrames = structuredClone(table.frames);
    options.candidatePath = fixture.newCandidate;
    options.annotation.candidatePath = fixture.newCandidate;
    options.fullManifest.entries[fixture.zero].runtimeId = fixture.newCandidate;
    options.liteManifest.entries[fixture.zero].runtimeId = fixture.newCandidate;
    const before = structuredClone(options.existingFrames);
    const result = PlayerCalibrationCandidate.Build(options);

    assert.deepEqual(result.problems, []);
    assert.equal(result.candidate.path, fixture.newCandidate);
    assert.deepEqual(options.existingFrames, before);
    assert.equal(Object.hasOwn(options.existingFrames, fixture.newCandidate), false);
    assert.equal(result.physicalVerification, fixture.pendingStatus);
});

test(fixture.titles.rawReference, () =>
{
    const options = input();
    const calibration = options.annotation.calibration;
    const entry = options.fullManifest.entries[fixture.zero];
    entry.rawSourceNativeSize = calibration.sourceNativeSize;
    entry.sourceNativeSize = fixture.cellDimensions;
    calibration.headSourceSha256 = fixture.otherHash;
    calibration.head.nativeSize = fixture.annotationDimensions;
    const before = structuredClone(options);
    const result = PlayerCalibrationCandidate.Build(options);

    assert.deepEqual(result.problems, []);
    assert.deepEqual(result.candidate.record, before.annotation.calibration);
    assert.deepEqual(options, before);
});

for (const candidateCase of fixture.cases)
{
    test(candidateCase.title, () =>
    {
        const options = input();
        for (const mutation of candidateCase.changes)
        {
            change(options, mutation);
        }
        const before = structuredClone(options);
        const result = PlayerCalibrationCandidate.Build(options);

        assert.equal(result.candidate, null);
        assert.equal(result.originalCalibrationReference, null);
        assert.ok(result.problems.some(problem => problem.code === candidateCase.code));
        assert.deepEqual(options, before);
    });
}

test(fixture.titles.getter, () =>
{
    const options = input();
    let calls = fixture.zero;
    Object.defineProperty(options.annotation, fixture.getterKey, {
        enumerable: true,
        get()
        {
            calls += fixture.unit;
            return fixture.otherHash;
        },
    });
    const result = PlayerCalibrationCandidate.Build(options);

    assert.equal(result.candidate, null);
    assert.equal(result.problems[fixture.zero].code, fixture.unsafeCode);
    assert.equal(calls, fixture.zero);
});

test(fixture.titles.graph, () =>
{
    const cycle = input();
    cycle.annotation.calibration[fixture.cycleKey] = cycle.annotation.calibration;
    const sparse = input();
    delete sparse.annotation.calibration.root[fixture.zero];
    const nonfinite = input();
    nonfinite.annotation.calibration.scale = Number.NaN;
    const inherited = input();
    Object.setPrototypeOf(inherited.annotation.calibration, {});
    const hidden = input();
    Object.defineProperty(hidden.annotation.calibration, fixture.hiddenKey, { value: true });
    for (const options of [cycle, sparse, nonfinite, inherited, hidden])
    {
        const result = PlayerCalibrationCandidate.Build(options);
        assert.equal(result.candidate, null);
        assert.equal(result.problems[fixture.zero].code, fixture.unsafeCode);
    }
    assert.equal(cycle.annotation.calibration[fixture.cycleKey], cycle.annotation.calibration);
    assert.equal(Object.hasOwn(sparse.annotation.calibration.root, fixture.zero), false);
});

test(fixture.titles.limits, () =>
{
    const long = input();
    long.annotation.calibration.reviewReason = fixture.textUnit.repeat(
        config.limits.stringLength + fixture.unit,
    );
    const wide = input();
    wide.annotation.calibration[fixture.extraKey] = new Array(
        config.limits.entries + fixture.unit,
    ).fill(null);
    const deep = input();
    let current = deep.annotation.calibration;
    for (let depth = fixture.zero; depth <= config.limits.depth; depth += fixture.unit)
    {
        current[fixture.extraKey] = {};
        current = current[fixture.extraKey];
    }
    const many = input();
    many.annotation.calibration[fixture.extraKey] = Array.from(
        { length: config.limits.entries },
        () => ({ [fixture.extraKey]: fixture.nodeList }),
    );
    for (const options of [long, wide, deep, many])
    {
        const result = PlayerCalibrationCandidate.Build(options);
        assert.equal(result.candidate, null);
        assert.equal(result.problems[fixture.zero].code, fixture.unsafeCode);
    }
});
