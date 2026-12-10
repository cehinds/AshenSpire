import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import fixture from './fixtures/player-authored-frame.json' with { type: 'json' };
import { PlacePlayerFrame, PlayerFrameEnvelope } from '../src/ui/models/PlayerFramePlacement.js';
import { playerPlacementRules as placementRules } from '../src/content/generated/playerPlacementRules.js';

test(fixture.title, () =>
{
    const source = readFileSync(new URL(fixture.sourceFile, import.meta.url), fixture.encoding);
    const start = source.indexOf(fixture.start), end = source.indexOf(fixture.end, start);
    assert.ok(start >= fixture.zero && end > start);
    const known = fixture.knownFrame;
    const lookup = runInNewContext(source.slice(start, end) + fixture.returnBinding, {
        frames: { known }, placementRules,
        overrideImages: new Map([
            [fixture.path, { naturalWidth: fixture.nativeSize[0], naturalHeight: fixture.nativeSize[1] }],
            [fixture.unknownPath, { naturalWidth: fixture.fallbackNativeSize[0], naturalHeight: fixture.fallbackNativeSize[1] }],
        ]),
        playerFrameCalibration: path => path === fixture.unknownPath ? null
            : { ...fixture.calibration, authoredFrame: fixture.authoredFrame },
    });
    const frame = lookup(fixture.path);
    assert.deepEqual(Array.from(frame.size), fixture.authoredFrame.size);
    assert.deepEqual(Array.from(frame.bounds), fixture.authoredFrame.bounds);
    const draw = PlacePlayerFrame({ frame, calibration: fixture.calibration,
        nativeSize: fixture.nativeSize, floor: fixture.floor,
        referenceBodyHeight: fixture.referenceBodyHeight });
    assert.deepEqual(draw.receipt.draw, fixture.expectedDraw);
    assert.deepEqual(PlayerFrameEnvelope(frame, draw), fixture.expectedEnvelope);
    const fullFrame = { ...frame, bounds: fixture.wholeBounds };
    const fullDraw = PlacePlayerFrame({ frame: fullFrame, calibration: fixture.calibration,
        nativeSize: fixture.nativeSize, floor: fixture.floor,
        referenceBodyHeight: fixture.referenceBodyHeight });
    assert.deepEqual(fullDraw.receipt.draw, draw.receipt.draw);
    assert.equal(lookup(fixture.knownPath), known);
    const fallback = lookup(fixture.unknownPath);
    assert.deepEqual(Array.from(fallback.size), fixture.fallbackSize);
    assert.deepEqual(Array.from(fallback.drawOffset), fixture.fallbackOffset);
});
