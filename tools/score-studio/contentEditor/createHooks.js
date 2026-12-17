// What a section's New may run after it makes an entry: the host registers a hook by name, and
// the section lists the names in its `onCreate`, so the editor never names a host feature.
const hooks = new Map();

/** Registers `run(context)` under `name`; context is { id, key, templateId, section, store }. */
export function RegisterCreateHook(name, run)
{
    hooks.set(name, run);
}

/** Runs the named hooks in order; a name nobody registered is skipped. */
export async function RunCreateHooks(names, context)
{
    for (const name of names || [])
    {
        await hooks.get(name)?.(context);
    }
}
