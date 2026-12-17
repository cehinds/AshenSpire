// tests/score-studio-desktop-update.test.mjs — the update modal's state machine: phases,
// stages, bytes and percent, the finish and the errors (tools/score-studio/desktopUpdateModel.js).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
    DownloadDetail,
    InitialUpdateState,
    OverallPercent,
    ReduceUpdate,
    StageRows,
    UpdateView,
} from '../tools/score-studio/desktopUpdateModel.js';

function ReadJson(relative)
{
    return JSON.parse(readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8'));
}

const fixture = ReadJson('./fixtures/desktop-update-flow.json');
const uiConfig = ReadJson('../tools/score-studio/desktopUi.json');

function Check(step, state, where)
{
    const view = UpdateView(state, fixture.info);
    const checks = {
        phase: () => assert.equal(state.phase, step.phase, where),
        kind: () => assert.equal(state.kind, step.kind, where),
        percent: () => assert.equal(OverallPercent(state), step.percent, where),
        stages: () => assert.deepEqual(
            StageRows(state).map((row) => row.status),
            step.stages,
            where,
        ),
        actions: () => assert.deepEqual(view.actions, step.actions, where),
        detail: () => assert.equal(DownloadDetail(state), step.detail, where),
        line: () => assert.ok(view.lines.includes(step.line), where),
        lastLine: () => assert.equal(view.lines.at(-1), step.lastLine, where),
    };
    Object.entries(checks)
        .filter(([key]) => step[key] !== undefined)
        .forEach(([, run]) => run());
}

for (const flow of fixture.flows)
{
    test(`update flow: ${flow.name}`, () =>
    {
        let state = InitialUpdateState();
        flow.steps.forEach((step, index) =>
        {
            state = ReduceUpdate(state, step.event);
            Check(step, state, `step ${index + 1} (${step.event.type})`);
        });
    });
}

test('the stage weights of each flow add up to the full bar', () =>
{
    for (const stages of Object.values(uiConfig.update.flows))
    {
        const total = stages.reduce((sum, stage) => sum + stage.weight, 0);
        assert.equal(total, uiConfig.update.maxPercent);
    }
});

test('stage labels come from the Studio text', () =>
{
    const state = ReduceUpdate(InitialUpdateState(), { type: 'start', kind: 'snapshot' });
    assert.deepEqual(
        StageRows(state).map((row) => row.label),
        ['Downloading', 'Verifying', 'Installing'],
    );
});
