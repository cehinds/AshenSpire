// One snap setting serves every handle: it rounds to the grid, Alt or off bypasses it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    OnSnapChange,
    SetSnapSettings,
    SnapSettings,
    SnapToGrid,
} from '../src/model/snapGrid.js';
import FIXTURE from './fixtures/snap-grid.json' with { type: 'json' };

test(FIXTURE.title, () =>
{
    const original = SnapSettings();
    const seen = [];
    const stop = OnSnapChange((settings) => seen.push(settings));
    SetSnapSettings({
        gridCqw: FIXTURE.grid,
        thresholdCqw: FIXTURE.threshold,
    });
    assert.equal(SnapToGrid(FIXTURE.value), FIXTURE.onGrid);
    assert.equal(SnapToGrid(FIXTURE.farValue), FIXTURE.farValue);
    assert.equal(SnapToGrid(FIXTURE.value, [FIXTURE.guide]), FIXTURE.guide);
    assert.equal(SnapToGrid(FIXTURE.value, [], true), FIXTURE.unsnapped);
    SetSnapSettings(FIXTURE.listenerChanges);
    assert.equal(SnapToGrid(FIXTURE.value), FIXTURE.unsnapped);
    assert.equal(seen.at(-1).showGrid, FIXTURE.listenerChanges.showGrid);
    stop();
    SetSnapSettings(original);
});
