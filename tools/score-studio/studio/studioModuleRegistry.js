// The Studio modules by manifest id, as the loader imports them. A feature names its module, and
// the module's Create(context) builds the feature's content (a pane, a chrome element, a status
// item). No Studio imports, so tests register fakes.
const CREATE_EXPORT = 'Create';
const modules = new Map();

/** Records an imported module under its manifest id. */
export function RegisterStudioModule(id, studioModule)
{
    modules.set(id, studioModule);
}

/** The module imported under this manifest id, or undefined. */
export function StudioModuleById(id)
{
    return modules.get(id);
}

/** What the module's Create(context) builds, or null when the module or its Create is missing. */
export function CreateFromModule(id, context)
{
    return modules.get(id)?.[CREATE_EXPORT]?.(context) ?? null;
}
