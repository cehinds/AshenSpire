// Which classes belong to the open project. Cases are in the fixture.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/score-studio-project-classes.json' with { type: 'json' };
import './helpers/studioStorageGlobal.mjs';
import { state } from '../tools/score-studio/studio/studioState.js';
import { ProjectOwnClasses } from '../tools/score-studio/studio/projectOwnClasses.js';

test(fixture.titles.own, () =>
{
    state.gameContent = { [fixture.path]: fixture.draft };
    state.gameContentBases = { [fixture.path]: fixture.base };
    assert.deepEqual(ProjectOwnClasses().map((row) => row.id), fixture.expected);
});

test(fixture.titles.none, () =>
{
    state.gameContent = { [fixture.path]: fixture.draft };
    state.gameContentBases = {};
    assert.deepEqual(ProjectOwnClasses(), []);
});
