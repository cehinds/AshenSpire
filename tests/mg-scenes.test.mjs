// tests/mg-scenes.test.mjs - scene commands and graph checks (engine/core/scenes).
// Every case is data in tests/fixtures/mg-scenes.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/mg-scenes.json' with { type: 'json' };
import { SceneCommands } from '../engine/core/scenes/sceneCommands.js';
import { SceneGraphErrors } from '../engine/core/scenes/sceneGraph.js';

function caseName(template, name)
{
    return template.replaceAll(
        cases.nameToken,
        name,
    );
}

function logDispatch(
    state,
    command,
    params,
)
{
    assert.equal(command, cases.logCommand);

    return {
        ...state,
        [cases.logField]: [
            ...state[cases.logField],
            params[cases.entryParam],
        ],
    };
}

function runSteps(runner, steps)
{
    return steps.reduce((state, step) =>
    {
        return step.command === cases.startStep
            ? runner.Start(state)
            : runner.Run(
                state,
                step.command,
                step.with,
            );
    }, structuredClone(cases.startState));
}

function runnerFor(runCase)
{
    return runCase.withoutDispatch
        ? SceneCommands(cases.game)
        : SceneCommands(cases.game, logDispatch);
}

cases.runCases.forEach((runCase) =>
{
    test(caseName(cases.testName.run, runCase.name), () =>
    {
        const runner = runnerFor(runCase);

        if (runCase.error)
        {
            assert.throws(() =>
            {
                runSteps(runner, runCase.steps);
            }, (error) =>
            {
                return error.message.includes(runCase.error);
            });
            return;
        }

        const state = runSteps(runner, runCase.steps);

        assert.deepEqual(state.scene, runCase.scene);
        assert.deepEqual(state[cases.logField], runCase.log);
    });
});

cases.graphCases.forEach((graphCase) =>
{
    test(caseName(cases.testName.graph, graphCase.name), () =>
    {
        const game = graphCase.useCaseGame
            ? cases.game
            : graphCase.game;

        assert.deepEqual(SceneGraphErrors(game), graphCase.errors);
    });
});

test(cases.testName.pure, () =>
{
    const runner = SceneCommands(cases.game, logDispatch);
    const given = structuredClone(cases.startState);
    const before = structuredClone(given);

    runner.Start(given);

    assert.deepEqual(given, before);
});
