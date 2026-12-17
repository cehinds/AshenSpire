// Loads the card inspector's parts once, for the fields that draw their rows with them.
import config from './inspectorParts.json' with { type: 'json' };

let partsPromise = null;

function loadAll()
{
    const names = Object.keys(config.modules);
    return Promise.all(names.map((name) => import(config.modules[name])))
        .then((loaded) => Object.fromEntries(names.map((name, index) => [name, loaded[index]])));
}

/** Resolves to { choiceChip, conditionTree, stepper, ui }: each the module's exports. */
export function LoadInspectorParts()
{
    if (!partsPromise)
    {
        partsPromise = loadAll().catch((error) =>
        {
            partsPromise = null;
            throw error;
        });
    }
    return partsPromise;
}
