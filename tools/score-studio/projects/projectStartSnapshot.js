// Builds the snapshot a new project starts from, out of a start option's recipe: a base, then each
// name in its clear list applied once. Headless; the page supplies the game's snapshot and ids.
import parent from './startOptions/startOptions.json' with { type: 'json' };

// Each clear mode, once: how a snapshot drops one kind of content.
const clearModes = {
    removedCardIds(snapshot, rule, context)
    {
        snapshot[rule.field] = context.builtinIds(rule.recordKind);
    },
    emptyList(snapshot, rule)
    {
        snapshot[rule.field] = [];
    },
    removedRecords(snapshot, rule, context)
    {
        const removed = snapshot[parent.removedRecordsField] ?? {};
        removed[rule.recordKind] = context.builtinIds(rule.recordKind);
        snapshot[parent.removedRecordsField] = removed;
    },
};

// Each base, once. null means: use the workspace as it is.
const bases = {
    game(recipe, context)
    {
        return recipe.clear.length
            ? context.freshGame()
            : null;
    },
    snapshot(recipe)
    {
        return structuredClone(recipe.snapshot);
    },
};

/**
 * The snapshot for a recipe { base, clear }, or null to start from the current workspace.
 * context: { freshGame(), builtinIds(recordKind) }.
 */
export function BuildStartSnapshot(recipe, context)
{
    const snapshot = bases[recipe.base](recipe, context);
    if (!snapshot)
    {
        return null;
    }
    for (const name of recipe.clear)
    {
        const rule = parent.clears[name];
        clearModes[rule.mode](snapshot, rule, context);
        for (const field of rule.emptyFields ?? [])
        {
            snapshot[field] = [];
        }
    }
    return snapshot;
}
