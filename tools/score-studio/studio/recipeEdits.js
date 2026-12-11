// Studio's recipe edits over the one shared resolver (src/model/recipes.js): save a built list as
// a recipe, attach a recipe to a carrier, and detach a copy. Editing a recipe's row updates every
// carrier that names it, because carriers hold only the reference.
import {
    ExpandLoose,
    ExpandLooseEffects,
    RECIPE_FIELDS,
    RECIPE_KINDS,
    RecipeIndex,
} from '../../../src/model/recipes.js';

const BODY_FIELD = {
    [RECIPE_KINDS.trigger]: RECIPE_FIELDS.trigger,
    [RECIPE_KINDS.effects]: RECIPE_FIELDS.effects,
};

/** The recipe rows with this recipe added, or replaced when its id is already there. */
export function SaveAsRecipe(rows, recipe)
{
    const { id, name, kind, list } = recipe;
    const row = {
        [RECIPE_FIELDS.id]: id,
        [RECIPE_FIELDS.name]: name,
        [RECIPE_FIELDS.kind]: kind,
        [BODY_FIELD[kind]]: structuredClone(list),
    };
    const kept = (rows ?? []).filter((existing) => existing[RECIPE_FIELDS.id] !== id);
    return [...kept, row];
}

/** The reference a carrier holds for a recipe, by the recipe's kind. */
export function RecipeReference(kind, id)
{
    return kind === RECIPE_KINDS.trigger
        ? { [RECIPE_FIELDS.ref]: id }
        : {
            op: RECIPE_FIELDS.effectOp,
            [RECIPE_FIELDS.id]: id,
        };
}

/** The carrier's list with the recipe's reference added. */
export function AttachRecipe(list, kind, id)
{
    return [...(list ?? []), RecipeReference(kind, id)];
}

/** The carrier's list with every recipe reference replaced by its own rows (a detached copy). */
export function DetachCopy(rows, list, kind)
{
    const index = RecipeIndex(rows);
    return kind === RECIPE_KINDS.trigger
        ? ExpandLoose(index, list)
        : ExpandLooseEffects(index, list);
}
