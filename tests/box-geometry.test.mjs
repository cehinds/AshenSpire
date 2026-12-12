import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometryProblems } from '../src/model/boxGeometry.js';
import fixture from './fixtures/box-geometry.json' with { type: 'json' };

const [soundTitle, brokenTitle] = fixture.titles;
const { tolerance, words, sound } = fixture;

test(soundTitle, () =>
{
    assert.deepEqual(BoxGeometryProblems(sound, tolerance, words), []);
});

test(brokenTitle, () =>
{
    const broken = {
        ...sound,
        values: { ...sound.values, ...fixture.brokenValues },
        content: fixture.brokenContent,
    };
    const problems = BoxGeometryProblems(broken, tolerance, words);

    assert.deepEqual(problems.sort(), [...fixture.expected].sort());
});
