// The workspace tooltip's placement maths: below by default, above in the lower third or when
// there is no room below, kept inside the viewport, and never over the control or a menu's entries.
import test from 'node:test';
import assert from 'node:assert/strict';
import tooltip from '../tools/score-studio/studio/workspace/config/tooltip.json' with { type: 'json' };
import {
    ChooseSide,
    CoversAnchor,
    IsInLowerThird,
    PlaceBesideMenu,
    PlaceTip,
} from '../tools/score-studio/studio/workspace/kit/tooltipPlace.js';

const VIEWPORT = {
    width: 1280,
    height: 800,
};
const TIP = {
    width: 200,
    height: 40,
};
const CONTROL_WIDTH = 60;
const CONTROL_HEIGHT = 24;

function controlAt(left, top)
{
    return {
        left,
        top,
        right: left + CONTROL_WIDTH,
        bottom: top + CONTROL_HEIGHT,
    };
}

test('a control near the top gets its tip below it, clear of the control', () =>
{
    const anchor = controlAt(500, 20);
    const place = PlaceTip(anchor, TIP, VIEWPORT, tooltip);
    assert.equal(place.side, tooltip.sides.below);
    assert.equal(place.top, anchor.bottom + tooltip.offsetPx);
    assert.equal(CoversAnchor(place, TIP, anchor), false);
});

test('a control in the middle of the viewport still gets its tip below', () =>
{
    const anchor = controlAt(500, 380);
    const place = PlaceTip(anchor, TIP, VIEWPORT, tooltip);
    assert.equal(place.side, tooltip.sides.below);
});

test('a control in the lower third gets its tip above it, clear of the control', () =>
{
    const anchor = controlAt(500, 700);
    const place = PlaceTip(anchor, TIP, VIEWPORT, tooltip);
    assert.equal(place.side, tooltip.sides.above);
    assert.equal(place.top, anchor.top - tooltip.offsetPx - TIP.height);
    assert.equal(CoversAnchor(place, TIP, anchor), false);
});

test('the lower third starts at the configured fraction of the viewport height', () =>
{
    const start = VIEWPORT.height * (1 - tooltip.lowerThirdFraction);
    const justAbove = controlAt(0, start - CONTROL_HEIGHT - 1);
    const justInside = controlAt(0, start);
    assert.equal(IsInLowerThird(justAbove, VIEWPORT, tooltip), false);
    assert.equal(IsInLowerThird(justInside, VIEWPORT, tooltip), true);
});

test('a tip flips above when there is no room below the control', () =>
{
    const nearBottomOfTopTwoThirds = controlAt(500, 500);
    const shortViewport = {
        width: VIEWPORT.width,
        height: 540,
    };
    assert.equal(
        ChooseSide(nearBottomOfTopTwoThirds, TIP, shortViewport, tooltip),
        tooltip.sides.above,
    );
});

test('a tip too tall for either side takes the side with more room', () =>
{
    const tallTip = {
        width: 200,
        height: 300,
    };
    const shortViewport = {
        width: VIEWPORT.width,
        height: 420,
    };
    const anchor = controlAt(500, 290);
    assert.equal(ChooseSide(anchor, tallTip, shortViewport, tooltip), tooltip.sides.above);
});

test('a tip near the left edge is kept inside the left margin', () =>
{
    const place = PlaceTip(controlAt(0, 100), TIP, VIEWPORT, tooltip);
    assert.equal(place.left, tooltip.marginPx);
});

test('a tip near the right edge is kept inside the right margin', () =>
{
    const place = PlaceTip(controlAt(VIEWPORT.width - CONTROL_WIDTH, 100), TIP, VIEWPORT, tooltip);
    assert.equal(place.left, VIEWPORT.width - tooltip.marginPx - TIP.width);
});

test('a tip is centred on a control that has room either side', () =>
{
    const anchor = controlAt(600, 100);
    const place = PlaceTip(anchor, TIP, VIEWPORT, tooltip);
    assert.equal(place.left + TIP.width / 2, anchor.left + CONTROL_WIDTH / 2);
});

test('a menu entry tip goes right of the menu, level with the entry', () =>
{
    const menu = {
        left: 100,
        top: 100,
        right: 310,
        bottom: 400,
    };
    const entry = controlAt(104, 200);
    const place = PlaceBesideMenu(entry, menu, TIP, VIEWPORT, tooltip);
    assert.equal(place.side, tooltip.sides.right);
    assert.equal(place.left, menu.right + tooltip.offsetPx);
    assert.equal(place.top + TIP.height / 2, entry.top + CONTROL_HEIGHT / 2);
});

test('a menu entry tip goes left of a menu at the right edge', () =>
{
    const menu = {
        left: 1000,
        top: 100,
        right: 1270,
        bottom: 400,
    };
    const entry = controlAt(1004, 200);
    const place = PlaceBesideMenu(entry, menu, TIP, VIEWPORT, tooltip);
    assert.equal(place.side, tooltip.sides.left);
    assert.equal(place.left, menu.left - tooltip.offsetPx - TIP.width);
});
