// The number stepper's pure helpers: clamping to a range and stepping one way or the other.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/number-stepper.json' with { type: 'json' };
import {
    ClampToRange,
    StepValue,
} from '../tools/score-studio/studio/kit/components/numberStepper.js';

for (const clampCase of fixture.clampCases)
{
    test(clampCase.name, () =>
    {
        const { name, expected, ...input } = clampCase;
        assert.equal(ClampToRange(input), expected);
    });
}

for (const stepCase of fixture.stepCases)
{
    test(stepCase.name, () =>
    {
        const { name, expected, ...input } = stepCase;
        assert.equal(StepValue(input), expected);
    });
}
