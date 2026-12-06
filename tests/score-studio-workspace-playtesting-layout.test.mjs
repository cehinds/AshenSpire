// The Playtesting layout gives the game the middle: panes placed by the recipe, docks sized by it.
import test from 'node:test';
import assert from 'node:assert/strict';
import layoutConfig from '../tools/score-studio/studio/workspace/config/layouts.json' with { type: 'json' };
import {
    ApplyRecipe,
    DefaultPanels,
} from '../tools/score-studio/studio/workspace/panels/panelsLayoutsModel.js';
import { DockZoneOf } from '../tools/score-studio/studio/workspace/panels/panelsQueries.js';

const RECIPE_ID = 'playtesting';
const recipe = layoutConfig.layouts.list.find((entry) => entry.id === RECIPE_ID);

test('the recipe places the panes it names in the zones it gives', () =>
{
    const panels = DefaultPanels();
    ApplyRecipe(panels, recipe);
    for (const [paneId, zone] of Object.entries(recipe.place))
    {
        assert.equal(DockZoneOf(panels, paneId), zone);
    }
});

test('the recipe sets the dock sizes and folds the right dock', () =>
{
    const panels = DefaultPanels();
    ApplyRecipe(panels, recipe);
    for (const [zone, size] of Object.entries(recipe.sizes))
    {
        assert.equal(panels.sizes[zone], size);
    }
    assert.equal(panels.autoHide.right, recipe.autoHide.right);
});
