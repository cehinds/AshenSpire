// Character ids: a new character's id comes from its name, and a project-authored character's id
// can be renamed, moving every project list that names it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import './helpers/studioStorageGlobal.mjs';
import './helpers/locationGlobal.mjs';
import text from '../tools/score-studio/studioText/characterInspector.json' with { type: 'json' };
import fixture from './fixtures/character-rename.json' with { type: 'json' };

const { CreateCustomCharacterRecord } = await import(
    '../tools/score-studio/studio/workspace/character/characterFactory.js'
);
const { MoveCharacterId, RenameProblem } = await import(
    '../tools/score-studio/studio/workspace/character/characterRename.js'
);
const { state } = await import('../tools/score-studio/studio/studioState.js');

test(fixture.names.camel, () =>
{
    for (const [name, id] of fixture.names_to_ids)
    {
        assert.equal(CreateCustomCharacterRecord({ name }, new Set()).id, id);
    }
    const taken = new Set([fixture.takenId]);
    const clash = CreateCustomCharacterRecord({ name: fixture.record.name }, taken);
    assert.equal(clash.id, fixture.takenResult);
});

test(fixture.names.rename, () =>
{
    state.characterOverrides = [structuredClone(fixture.record)];
    state.customDecks = structuredClone(fixture.decks);
    state.loadouts = structuredClone(fixture.loadouts);
    MoveCharacterId(state.characterOverrides[0], fixture.newId);
    assert.equal(state.characterOverrides[0].id, fixture.newId);
    assert.equal(state.characterOverrides[0].presentation.art, fixture.newId);
    assert.equal(state.customDecks[0].assignedClassId, fixture.newId);
    assert.equal(state.loadouts[0].assignedClassId, fixture.loadouts[0].assignedClassId);
});

test(fixture.names.refused, () =>
{
    state.characterOverrides = [structuredClone(fixture.record), structuredClone(fixture.other)];
    assert.ok(RenameProblem(fixture.record.id, fixture.other.id));
    for (const badId of fixture.badIds)
    {
        assert.ok(RenameProblem(fixture.record.id, badId), badId);
    }
    assert.equal(RenameProblem(fixture.record.id, fixture.newId), null);
});

test(fixture.names.locked, () =>
{
    assert.ok(text.identity[fixture.lockedTextKey]);
});
