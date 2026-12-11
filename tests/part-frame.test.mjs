import test from 'node:test';
import assert from 'node:assert/strict';
import {
    FrameFromFit,
    MigrateFrames,
    MoveEdge,
    MovePart,
    ResolveFrameRect,
} from '../src/model/partFrame.js';
import fixture from './fixtures/part-frame.json' with { type: 'json' };

const [deltaTitle, freeTitle, pinnedTitle, fitTitle, moveTitle, migrateTitle] = fixture.titles;
const { card, tolerance } = fixture;
const context = {
    card,
    current: fixture.currentPercent,
};
const near = (actual, wanted) => assert.ok(Math.abs(actual - wanted) < tolerance, actual);

test(deltaTitle, () =>
{
    const left = MoveEdge(fixture.pinnedPart, fixture.edges.left, fixture.pinnedDeltaX, context);
    const bottom = MoveEdge(fixture.pinnedPart, fixture.edges.bottom, fixture.pinnedDeltaY, context);
    const top = MoveEdge(fixture.pinnedPart, fixture.edges.top, fixture.pinnedDeltaY, context);

    near(left.pin.edges.left, fixture.expectedLeftOffset);
    near(bottom.pin.edges.bottom, fixture.expectedBottomOffset);
    near(top.pin.edges.top, fixture.expectedTopOffset);
    assert.deepEqual(left.frame, fixture.pinnedPart.frame);
});

test(freeTitle, () =>
{
    const moved = MoveEdge(fixture.freePart, fixture.edges.left, fixture.freeEdgeDelta, context);

    assert.deepEqual(moved.frame, fixture.expectedFrame);
    assert.deepEqual(moved.pin, fixture.freePart.pin);
});

test(pinnedTitle, () =>
{
    const rect = ResolveFrameRect({
        layer: fixture.layer,
        frame: fixture.pinnedPart.frame,
        pin: fixture.pinnedPart.pin,
        target: fixture.target,
        card,
    });

    for (const key of Object.keys(fixture.expectedRect))
    {
        near(rect[key], fixture.expectedRect[key]);
    }
});

test(fitTitle, () =>
{
    const part = FrameFromFit(fixture.oldFit, { card });
    const rect = ResolveFrameRect({
        layer: fixture.layer,
        frame: part.frame,
        pin: part.pin,
        target: fixture.target,
        card,
    });
    const unit = card.w / fixture.percent;
    const wanted = {
        x: fixture.target.x + fixture.oldFit.inset.all * unit,
        y: fixture.target.y + fixture.oldFit.inset.top * unit,
        w: fixture.target.w - fixture.bothSides * fixture.oldFit.inset.all * unit,
        h: fixture.target.h - (fixture.oldFit.inset.top + fixture.oldFit.inset.all) * unit,
    };

    for (const key of Object.keys(wanted))
    {
        near(rect[key], wanted[key]);
    }
});

test(moveTitle, () =>
{
    const moved = MovePart(fixture.freePart, fixture.moveDelta, context);

    near(moved.frame.w, fixture.freePart.frame.w);
    near(moved.frame.h, fixture.freePart.frame.h);
    near(moved.frame.x, fixture.freePart.frame.x + fixture.moveDelta.x);
    near(moved.frame.y, fixture.freePart.frame.y + fixture.moveDelta.y);
});

test(migrateTitle, () =>
{
    const { art, log } = MigrateFrames(fixture.art, fixture.migrateUnits);
    const layer = art.rules.textBox.layerFit.layers.rules;
    const rect = ResolveFrameRect({
        layer: fixture.layer,
        frame: layer.frame,
        pin: layer.pin,
        target: fixture.target,
        card,
    });
    const unit = card.w / fixture.percent;

    near(rect.x, fixture.target.x + fixture.art.rules.textBox.layerFit.layers.rules.inset.all * unit);
    assert.equal(layer.fitTo, fixture.blank);
    assert.deepEqual(log, fixture.expectedLog);
    assert.equal(art.textRules.rules[0].offsetYCqw, fixture.blank);
});
