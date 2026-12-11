// Recipes: a named trigger or effect list authored once (content/recipes.json) and used by name
// from cards, relics, curses, class cards, stances, statuses and gear. This is the one resolver:
// it replaces a trigger row {recipe} or an effect {op: recipe} by the recipe's own rows, so the
// engine, the validator and Studio all read the same expanded lists. Names, carrier fields and
// messages live in content/recipeRules.json.
import { recipeRules as rules } from '../content/generated/recipeRules.js';
import { effectGrammarConfig } from '../content/generated/effectGrammarConfig.js';

const { fields: FIELDS, kinds: KINDS } = rules;
const { nested: NESTED } = effectGrammarConfig;
const NONE = [];

function fill(key, path, id)
{
    return rules.messages[key]
        .split(rules.pathToken).join(path)
        .split(rules.idToken).join(id);
}

function joinPath(...parts)
{
    return parts.join(NESTED.pathSeparator);
}

function problem(context, key, id)
{
    context.problems.push(fill(key, context.path, id));
}

/** The recipes by id, from the rows of recipes.json. */
export function RecipeIndex(rows)
{
    return new Map((rows ?? NONE).map(row => [row[FIELDS.id], row]));
}

function lookup(index, id, kind, context)
{
    const row = index.get(id);
    if (!row)
    {
        problem(context, rules.keys.unknown, id);
        return null;
    }
    if (row[FIELDS.kind] !== kind)
    {
        problem(context, rules.keys.wrongKind, id);
        return null;
    }
    if (context.trail.length >= rules.maxDepth || context.trail.includes(id))
    {
        problem(context, rules.keys.tooDeep, id);
        return null;
    }
    return row;
}

function inside(context, id)
{
    return {
        ...context,
        trail: [...context.trail, id],
    };
}

function mapNested(index, effect, context)
{
    let changed = false;
    const next = { ...effect };
    for (const field of NESTED.effectLists)
    {
        if (Array.isArray(effect[field]))
        {
            next[field] = ExpandEffects(index, effect[field], {
                ...context,
                path: joinPath(context.path, field),
            });
            changed = true;
        }
    }
    const options = effect[NESTED.optionsField];
    if (Array.isArray(options))
    {
        next[NESTED.optionsField] = options.map(option => (
            {
                ...option,
                [NESTED.optionEffectsField]: ExpandEffects(
                    index,
                    option[NESTED.optionEffectsField],
                    context,
                ),
            }
        ));
        changed = true;
    }
    return changed
        ? next
        : effect;
}

/** The effects with each {op: recipe} replaced by the recipe's effects, nested lists included. */
export function ExpandEffects(index, effects, context)
{
    if (!Array.isArray(effects))
    {
        return effects;
    }
    return effects.flatMap((effect, position) =>
    {
        const here = {
            ...context,
            path: joinPath(context.path, position),
        };
        if (effect?.op !== rules.fields.effectOp)
        {
            return [mapNested(index, effect, here)];
        }
        const row = lookup(index, effect[FIELDS.id], KINDS.effects, here);
        return row
            ? ExpandEffects(index, row[FIELDS.effects], inside(here, row[FIELDS.id]))
            : NONE;
    });
}

function expandOwn(index, trigger, context)
{
    return trigger && Array.isArray(trigger.do)
        ? {
            ...trigger,
            do: ExpandEffects(index, trigger.do, context),
        }
        : trigger;
}

// A trigger row gives back the triggers it stands for: itself, or the triggers of its recipe.
function expandTrigger(index, trigger, context)
{
    if (!trigger || !trigger[FIELDS.ref])
    {
        return [expandOwn(index, trigger, context)];
    }
    const id = trigger[FIELDS.ref];
    const row = lookup(index, id, KINDS.trigger, context);
    if (!row)
    {
        return NONE;
    }
    const overrides = { ...trigger };
    delete overrides[FIELDS.ref];
    const own = inside(context, id);
    return row[FIELDS.trigger].flatMap(body => expandTrigger(index, {
        ...body,
        ...overrides,
    }, own));
}

/** The triggers with each {recipe} row replaced by the recipe's triggers, effects expanded. */
export function ExpandTriggers(index, triggers, context)
{
    if (!Array.isArray(triggers))
    {
        return triggers;
    }
    return triggers.flatMap((trigger, position) => expandTrigger(index, trigger, {
        ...context,
        path: joinPath(context.path, position),
    }));
}

function expandField(index, row, field, expand, context)
{
    if (!Array.isArray(row[field]))
    {
        return row;
    }
    const next = expand(index, row[field], {
        ...context,
        path: joinPath(context.path, field),
    });
    return {
        ...row,
        [field]: next,
    };
}

function expandRow(index, row, carrier, context)
{
    const withTriggers = (carrier.triggers ?? NONE).reduce(
        (current, field) => expandField(index, current, field, ExpandTriggers, context),
        row,
    );
    return (carrier.effects ?? NONE).reduce(
        (current, field) => expandField(index, current, field, ExpandEffects, context),
        withTriggers,
    );
}

function mentionsRecipe(row)
{
    const text = JSON.stringify(row);
    return text.includes(rules.fields.ref) || text.includes(rules.fields.effectOp);
}

/**
 * The bundle with every recipe use expanded, and the problems found ({ bundle, problems }).
 * Only the rows that mention a recipe are copied; the rest keep their identity.
 */
export function ExpandBundleRecipes(bundle)
{
    const index = RecipeIndex(bundle?.recipes);
    const problems = [];
    const expanded = { ...bundle };
    for (const carrier of rules.carriers)
    {
        const rows = bundle?.[carrier.collection];
        if (!Array.isArray(rows))
        {
            continue;
        }
        expanded[carrier.collection] = rows.map((row, position) =>
        {
            if (!mentionsRecipe(row))
            {
                return row;
            }
            const context = {
                problems,
                trail: NONE,
                path: joinPath(carrier.collection, position, row?.id),
            };
            return expandRow(index, row, carrier, context);
        });
    }
    return {
        bundle: expanded,
        problems,
    };
}

/** The recipe-row problems of one recipes list (shape, duplicates), as messages. */
export const RECIPE_COLLECTION = rules.collection;

export function RecipeRowProblems(rows)
{
    const seen = new Set();
    const problems = [];
    for (const row of rows ?? NONE)
    {
        const id = row?.[FIELDS.id];
        const body = row?.[FIELDS.kind] === KINDS.trigger
            ? row[FIELDS.trigger]
            : row?.[FIELDS.effects];
        const valid = typeof id === typeof rules.idToken
            && typeof row[FIELDS.name] === typeof rules.idToken
            && Object.values(KINDS).includes(row[FIELDS.kind])
            && body;
        if (!valid)
        {
            problems.push(fill(rules.keys.badRow, String(), String(id)));
        }
        else if (seen.has(id))
        {
            problems.push(fill(rules.keys.duplicate, String(), id));
        }
        seen.add(id);
    }
    return problems;
}

/** Throws when expanding recipes found problems; a bundle with a dangling recipe does not load. */
export function ThrowRecipeProblems(problems)
{
    if (problems.length)
    {
        throw new Error(problems.join(rules.joiner));
    }
}

/** Expands triggers read from a source that is not in the bundle (gear and character rows). */
export function ExpandLoose(index, triggers)
{
    const context = {
        problems: [],
        trail: NONE,
        path: String(),
    };
    return ExpandTriggers(index ?? new Map(), triggers, context);
}

export const RECIPE_KINDS = Object.freeze({ ...KINDS });
/** The field names a recipe row, a trigger reference and an effect reference use. */
export const RECIPE_FIELDS = Object.freeze({ ...FIELDS });

/** Expands effects read outside the bundle, as ExpandLoose does for triggers. */
export function ExpandLooseEffects(index, effects)
{
    const context = {
        problems: [],
        trail: NONE,
        path: String(),
    };
    return ExpandEffects(index ?? new Map(), effects, context);
}
