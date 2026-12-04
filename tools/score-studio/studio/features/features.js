// The Studio's features as data: which are on, which are panes and which are Properties views.
// Pure, no DOM: the dock, the Properties pane, the menus and Settings all read the same list.
const PANE_HOST = 'pane';
const VIEW_HOST = 'view';
const FIRST = 0;

/** The id a feature has as a Properties view: its viewId, else its own id. */
export function ViewId(entry)
{
    return entry.viewId ?? entry.id;
}

function isDisabledByModule(entry, modules)
{
    const module = modules.find((candidate) => candidate.id === entry.module);
    return Boolean(entry.module) && module?.enabled === false;
}

/**
 * The features that are on, in the order given. A feature is on unless its `enabled` is false,
 * it is in `disabled` (switched off in Settings), its module is disabled, or a feature it
 * `requires` is off. `modules` is [{ id, enabled }] from studioModules.json.
 */
export function ResolveFeatures({
    features,
    modules = [],
    disabled = [],
})
{
    const unique = features.filter((entry, index) =>
    {
        return features.findIndex((other) => other.id === entry.id) === index;
    });
    let on = unique.filter((entry) =>
    {
        return entry.enabled !== false
            && !disabled.includes(entry.id)
            && !isDisabledByModule(entry, modules);
    });
    let changed = true;
    while (changed)
    {
        const ids = new Set(on.map((entry) => entry.id));
        const kept = on.filter((entry) => (entry.requires ?? []).every((id) => ids.has(id)));
        changed = kept.length !== on.length;
        on = kept;
    }
    return on;
}

/** The features that can be dock panes, in order. */
export function PaneFeatures(resolved)
{
    return resolved.filter((entry) => entry.hosts?.includes(PANE_HOST));
}

/** The features that can be Properties views, by viewOrder. */
export function ViewFeatures(resolved)
{
    return resolved
        .filter((entry) => entry.hosts?.includes(VIEW_HOST))
        .sort((first, second) => (first.viewOrder ?? FIRST) - (second.viewOrder ?? FIRST));
}

/**
 * The Properties views to show: every view feature, except one that also has a pane and whose
 * pane is shown, because a feature lives in one place. `isPaneShown(id)` says whether it is.
 */
export function AvailableViews(resolved, isPaneShown = () => false)
{
    return ViewFeatures(resolved).filter((entry) =>
    {
        const hasPane = entry.hosts.includes(PANE_HOST);
        return !(hasPane && isPaneShown(entry.id));
    });
}
