// The character Loadout pickers also list gear the open project drafted. Cases are in the fixture.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/score-studio-project-gear.json' with { type: 'json' };
import './helpers/studioStorageGlobal.mjs';
import { state } from '../tools/score-studio/studio/studioState.js';
import {
    ProjectArmaments,
    ProjectArmour,
    ProjectRelics,
    WithProjectPieces,
} from '../tools/score-studio/studio/workspace/character/projectGearChoices.js';

test(fixture.titles.drafted, () =>
{
    state.gameContent = fixture.content;
    assert.deepEqual(ProjectArmaments(), fixture.armaments);
    assert.deepEqual(ProjectArmour(), fixture.armour);
    assert.deepEqual(ProjectRelics(), fixture.relics);
});

test(fixture.titles.merge, () =>
{
    const merged = WithProjectPieces(fixture.built, fixture.armaments);
    assert.deepEqual(merged.map((piece) => piece.id), fixture.mergedIds);
});
