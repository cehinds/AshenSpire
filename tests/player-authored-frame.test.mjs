import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/player-authored-frame.json' with { type: 'json' };
import { PlacePlayerFrame, PlayerFrameEnvelope, ResolvePlayerFrame } from '../src/ui/models/PlayerFramePlacement.js';

test(fixture.title, () =>
{
    const known = fixture.knownFrame;
    const lookup = path => ResolvePlayerFrame({
        path,
        frames: { known },
        calibration: path === fixture.unknownPath ? null
            : { ...fixture.calibration, authoredFrame: fixture.authoredFrame },
        nativeSize: path === fixture.unknownPath ? fixture.fallbackNativeSize : fixture.nativeSize,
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
