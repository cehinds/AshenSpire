// The inspector's Unsaved chip clears once the draft holds the character. Cases are in the fixture.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fixture from './fixtures/score-studio-character-saved.json' with { type: 'json' };
import {
    CharacterChangedSinceSave,
    MarkCharacterSaved,
    MarkCharactersSaved,
} from '../tools/score-studio/studio/workspace/character/characterSavedShapes.js';

test(fixture.titles.saved, () =>
{
    MarkCharactersSaved([]);
    assert.equal(CharacterChangedSinceSave(fixture.override), true);
    MarkCharacterSaved(fixture.override);
    assert.equal(CharacterChangedSinceSave(fixture.override), false);
    assert.equal(CharacterChangedSinceSave(fixture.edit), true);
    MarkCharactersSaved([fixture.edit]);
    assert.equal(CharacterChangedSinceSave(fixture.edit), false);
});
