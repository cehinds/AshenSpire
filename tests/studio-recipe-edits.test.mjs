// Saving, attaching and detaching recipes in Studio, over the same resolver the game reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/studio-recipe-edits.json' with { type: 'json' };
import {
    AttachRecipe,
    DetachCopy,
    SaveAsRecipe,
} from '../tools/score-studio/studio/recipeEdits.js';

const { recipe } = fixture;

test(fixture.names.save, () =>
{
    const rows = SaveAsRecipe([], recipe);
    assert.equal(rows.length, 1);
    const again = SaveAsRecipe(rows, { ...recipe, list: fixture.editedList });
    assert.equal(again.length, 1);
    assert.deepEqual(again[0].triggers, fixture.editedList);
});

test(fixture.names.attach, () =>
{
    const rows = SaveAsRecipe([], recipe);
    const card = AttachRecipe([], recipe.kind, recipe.id);
    assert.deepEqual(card, [{ recipe: recipe.id }]);
    const edited = SaveAsRecipe(rows, { ...recipe, list: fixture.editedList });
    assert.deepEqual(DetachCopy(edited, card, recipe.kind), fixture.editedList);
});

test(fixture.names.detach, () =>
{
    const rows = SaveAsRecipe([], recipe);
    const card = AttachRecipe([], recipe.kind, recipe.id);
    assert.deepEqual(DetachCopy(rows, card, recipe.kind), recipe.list);
});
