// A new record is added to the game lists that must name it (a class to the initial unlocks).
// Each section lists them in `listRows`; the id is written once, so a repeat changes nothing.
import config from './listRows.json' with { type: 'json' };
import { FillTemplate } from '../../../engine/foundation/textTemplate.js';
import { RegisterCreateHook } from './createHooks.js';

function listAt(root, path)
{
    return path.split(config.pathSeparator).reduce((node, key) => node?.[key], root);
}

/** Adds the section's `listRows` values for the new record to each list; Save keeps them. */
export async function WriteListRows({
    section,
    store,
    tokens,
})
{
    for (const spec of section.listRows ?? [])
    {
        const root = await store.Load(spec.file);
        const list = listAt(root, spec.path);
        const value = FillTemplate(
            spec.value,
            tokens,
        );
        if (!Array.isArray(list) || list.includes(value))
        {
            continue;
        }
        list.push(value);
        store.MarkChanged(spec.file);
    }
}

RegisterCreateHook(
    config.hookName,
    ({
        section,
        store,
        id,
        fields,
        values,
    }) => WriteListRows({
        section,
        store,
        tokens: {
            ...values,
            ...fields,
            id: fields?.id ?? id,
        },
    }),
);
