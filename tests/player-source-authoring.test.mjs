import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import fixture from './fixtures/player-source-authoring.json' with { type: 'json' };
import png from './fixtures/player-source-raster-loader.json' with { type: 'json' };
import protocol from '../src/model/playerSourceContextProtocol.json' with { type: 'json' };
import { playerFrameCalibration } from '../src/content/generated/playerFrameCalibration.js';
import { playerPlacementRules } from '../src/content/generated/playerPlacementRules.js';
import { authoringPath } from '../tools/art-authoring.mjs';
import {
    ReadPlayerSourceContextInputs,
    HandlePlayerSourceContextRequest,
} from '../tools/lib/player-source-authoring-context.mjs';

function store(path, value)
{
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(value));
}

function setup(nested = false)
{
    const directory = mkdtempSync(join(tmpdir(), fixture.prefix));
    const root = join(directory, fixture.gameDirectory);
    const assetRoot = join(directory, fixture.artDirectory);
    mkdirSync(root);
    mkdirSync(assetRoot);
    const options = { root, assetRoot };
    const rules = structuredClone(playerPlacementRules);
    const table = structuredClone(playerFrameCalibration);
    const calibration = table.frames[fixture.candidate];
    calibration.exportSha256 = png.full.sha256;
    calibration.nativeReferenceSize = png.calibration.nativeReferenceSize;
    calibration.rasterVariants.lite.sha256 = png.lite.sha256;
    calibration.rasterVariants.lite.nativeSize = png.calibration.rasterVariants.lite.nativeSize;
    const lite = calibration.rasterVariants.lite;
    rules.sourceSets = [{
        id: fixture.sourceSet,
        classId: fixture.classId,
        members: [fixture.candidate],
    }];
    rules.sourceSelections = {
        enabled: true,
        classes: { [fixture.classId]: [fixture.sourceSet] },
    };
    store(join(root, protocol.rulesFile), rules);
    store(join(root, protocol.calibrationFile), table);
    const fullRecord = {
        runtimeId: fixture.candidate,
        sha256: png.full.sha256,
        nativeSize: calibration.nativeReferenceSize,
        logicalSize: calibration.authoredFrame.size,
    };
    const fullManifest = nested
        ? {
            entries: [{
                sourceSha256: fixture.sourceHash,
                exports: [{
                    runtimeId: fullRecord.runtimeId,
                    sha256: fullRecord.sha256,
                    nativeDimensions: fullRecord.nativeSize,
                    logicalDimensions: fullRecord.logicalSize,
                }],
            }],
        }
        : { entries: [fullRecord] };
    const liteManifest = {
        entries: [{
            runtimeId: fixture.candidate,
            fullSha256: png.full.sha256,
            liteRuntimeId: lite.path,
            liteSha256: png.lite.sha256,
            fullNativeSize: calibration.nativeReferenceSize,
            liteNativeSize: lite.nativeSize,
            logicalSize: lite.logicalSize,
        }],
    };
    const fullPath = authoringPath(fixture.candidate, options);
    const litePath = authoringPath(lite.path, options);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, new Uint8Array(png.bytes[png.full.path]));
    writeFileSync(litePath, new Uint8Array(png.bytes[png.lite.path]));
    const fullManifestPath = authoringPath(calibration.exportManifest, options);
    store(fullManifestPath, fullManifest);
    store(authoringPath(lite.manifest, options), liteManifest);
    return { options, root, litePath, fullManifestPath, fullManifest };
}

for (const [nested, title] of [[false, fixture.titles.flat], [true, fixture.titles.nested]])
{
    test(title, () =>
    {
        const state = setup(nested);
        const inputs = ReadPlayerSourceContextInputs(state.options);
        const selected = inputs.availability.sets[fixture.sourceSet];
        assert.equal(inputs.mode, protocol.modes.authoring);
        assert.equal(selected.verified, true);
        assert.equal(selected.members[fixture.candidate].full.sha256, png.full.sha256);
        assert.equal(selected.members[fixture.candidate].lite.sha256, png.lite.sha256);
        assert.equal(inputs.rules.sourceSelections.enabled, true);
    });
}

test(fixture.titles.missing, () =>
{
    const state = setup();
    state.fullManifest.entries[fixture.zero].nativeSize = fixture.wrongNative;
    store(state.fullManifestPath, state.fullManifest);
    assert.deepEqual(ReadPlayerSourceContextInputs(state.options).availability.sets, {});
    const wrongBytes = setup();
    writeFileSync(wrongBytes.litePath, new Uint8Array(png.bytes[png.full.path]));
    assert.deepEqual(ReadPlayerSourceContextInputs(wrongBytes.options).availability.sets, {});
});

test(fixture.titles.route, () =>
{
    const state = setup();
    const rulesBefore = readFileSync(join(state.root, protocol.rulesFile));
    const calibrationBefore = readFileSync(join(state.root, protocol.calibrationFile));
    const replies = [];
    const response = {
        writeHead(status)
        {
            replies.push(status);
        },
        end(body)
        {
            replies.push(JSON.parse(body));
        },
    };
    assert.equal(
        HandlePlayerSourceContextRequest({
            ...state.options,
            urlPath: protocol.endpoint,
            method: fixture.post,
            response,
        }),
        true,
    );
    assert.equal(replies[fixture.zero], protocol.http.methodNotAllowed);
    assert.equal(
        HandlePlayerSourceContextRequest({
            ...state.options,
            urlPath: protocol.endpoint,
            method: protocol.method,
            response,
        }),
        true,
    );
    assert.equal(replies.at(-fixture.one).mode, protocol.modes.authoring);
    assert.deepEqual(readFileSync(join(state.root, protocol.rulesFile)), rulesBefore);
    assert.deepEqual(readFileSync(join(state.root, protocol.calibrationFile)), calibrationBefore);
});
