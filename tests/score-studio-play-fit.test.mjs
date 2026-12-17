// The Playtest pane draws the game at its design size and scales it evenly to the pane.
import test from 'node:test';
import assert from 'node:assert/strict';
import fitConfig from '../tools/score-studio/studio/playFit.json' with { type: 'json' };
import {
    FitPlacement,
    PresetSize,
} from '../tools/score-studio/studio/playFit.js';

const DESKTOP = PresetSize('desktop');
const MOBILE = PresetSize('mobile');
const LOOSE = { ...fitConfig, minScale: 0.01, maxScale: 100 };
const CLOSE = 1e-9;

test('a wide short pane scales by its height and centres the game sideways', () =>
{
    const placement = FitPlacement({ width: 1000, height: 400 }, DESKTOP, LOOSE);
    assert.ok(Math.abs(placement.scale - 400 / DESKTOP.height) < CLOSE);
    assert.ok(Math.abs(placement.left - (1000 - DESKTOP.width * placement.scale) / 2) < CLOSE);
    assert.equal(placement.top, 0);
});

test('a narrow tall pane scales by its width and centres the game downwards', () =>
{
    const placement = FitPlacement({ width: 390, height: 900 }, DESKTOP, LOOSE);
    assert.ok(Math.abs(placement.scale - 390 / DESKTOP.width) < CLOSE);
    assert.equal(placement.left, 0);
    assert.ok(placement.top > 0);
});

test('the scaled game always fits inside the pane', () =>
{
    for (const pane of [{ width: 418, height: 400 }, { width: 900, height: 300 }])
    {
        for (const design of [DESKTOP, MOBILE])
        {
            const placement = FitPlacement(pane, design, LOOSE);
            assert.ok(design.width * placement.scale <= pane.width + CLOSE);
            assert.ok(design.height * placement.scale <= pane.height + CLOSE);
        }
    }
});

test('the scale stays inside the config limits', () =>
{
    const huge = FitPlacement({ width: 9000, height: 9000 }, MOBILE);
    const tiny = FitPlacement({ width: 20, height: 20 }, MOBILE);
    assert.equal(huge.scale, fitConfig.maxScale);
    assert.equal(tiny.scale, fitConfig.minScale);
});

test('a pane with no room gives no placement', () =>
{
    assert.equal(FitPlacement({ width: 0, height: 500 }, DESKTOP), null);
    assert.equal(FitPlacement({ width: 500, height: 0 }, DESKTOP), null);
});

test('an unknown preset falls back to the default preset', () =>
{
    assert.deepEqual(PresetSize('nope'), PresetSize(fitConfig.defaultPreset));
});
