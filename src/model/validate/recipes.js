// The recipes of a content bundle: each row's shape, then its triggers and effects through the
// same grammar as any trigger or effect list. Uses of a recipe are checked where they sit, after
// the bundle's recipes have been expanded (validate.js).
import { SCHEMAS } from '../schemas.js';
import { RECIPE_COLLECTION, RecipeRowProblems } from '../recipes.js';
import { effectGrammarConfig } from '../../content/generated/effectGrammarConfig.js';
import { walkSchema } from './schemaWalk.js';

const { nested: NESTED } = effectGrammarConfig;
const NONE = [];

/** Reports a recipe row that is malformed, duplicated, or holds an invalid trigger or effect. */
export function RecipeProblems(bundle, err, vctx)
{
    for (const message of RecipeRowProblems(bundle[RECIPE_COLLECTION]))
    {
        err(RECIPE_COLLECTION, message);
    }
    (bundle[RECIPE_COLLECTION] ?? NONE).forEach((row) =>
    {
        const path = [RECIPE_COLLECTION, row?.id].join(NESTED.pathSeparator);
        walkSchema(row, SCHEMAS.recipe, path, vctx);
    });
}
