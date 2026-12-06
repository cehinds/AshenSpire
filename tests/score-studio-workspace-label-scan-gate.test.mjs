// Scanning the frame costs a pass after every change, so none runs while no label user is on.
import test from 'node:test';
import assert from 'node:assert/strict';
import debug from '../tools/score-studio/studio/workspace/config/debug.json' with { type: 'json' };
import { CreateScanGate } from '../tools/score-studio/studio/workspace/debug/labels/labelScanGate.js';

const PANE_USER = 'labelsPane';

function makeGate(users)
{
    const calls = {
        start: 0,
        stop: 0,
    };
    const gate = CreateScanGate({
        wanted: () => users.size > 0,
        start: () =>
        {
            calls.start += 1;
        },
        stop: () =>
        {
            calls.stop += 1;
        },
    });
    return {
        gate,
        calls,
    };
}

test('the label users come from config, and verbose output is one of them', () =>
{
    assert.deepEqual(debug.labelUsers.toggles, ['showLabels', 'pickLabel', 'verboseOutput']);
    assert.ok(debug.toggles.some((toggle) => toggle.id === 'verboseOutput'));
});

test('turning verbose output on starts the scan, off stops it', () =>
{
    const on = new Set();
    const { gate, calls } = makeGate(on);
    const verbose = debug.labelUsers.toggles.find((id) => id === 'verboseOutput');
    on.add(verbose);
    gate.Sync();
    assert.equal(calls.start, 1);
    on.delete(verbose);
    gate.Sync();
    assert.equal(calls.stop, 1);
});

test('no scan starts while every user is off, however often the gate is asked', () =>
{
    const users = new Set();
    const { gate, calls } = makeGate(users);
    gate.Sync();
    gate.Sync();
    assert.equal(gate.Running(), false);
    assert.equal(calls.start, 0);
    assert.equal(calls.stop, 0);
});

test('the scan starts with the first user, runs once, and stops with the last', () =>
{
    const users = new Set();
    const { gate, calls } = makeGate(users);
    users.add(debug.labelUsers.toggles[0]);
    gate.Sync();
    users.add(PANE_USER);
    gate.Sync();
    assert.equal(calls.start, 1);
    users.delete(debug.labelUsers.toggles[0]);
    gate.Sync();
    assert.equal(calls.stop, 0);
    users.delete(PANE_USER);
    gate.Sync();
    assert.equal(calls.stop, 1);
    assert.equal(gate.Running(), false);
    gate.Sync();
    assert.equal(calls.start, 1);
    assert.equal(calls.stop, 1);
});
