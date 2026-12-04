// The dock's registry of panes, built from the features that can be panes and the pane families.
// Pure, no DOM. A pane's settings are its family chain merged with this entry (dockConfig.js).
import { PaneFeatures } from '../features/features.js';

const COPIED_FIELDS = Object.freeze(
    [
        'family',
        'titleKey',
        'tab',
        'role',
        'home',
        'ownHeader',
    ],
);

function paneEntry(feature)
{
    const entry = { mount: feature.content?.pane };
    if (!feature.content?.pane && feature.module)
    {
        entry.module = feature.module;
    }
    for (const field of COPIED_FIELDS)
    {
        if (feature[field] !== undefined)
        {
            entry[field] = feature[field];
        }
    }
    return entry;
}

/** { families, panes } for the dock: one pane for each resolved feature that has a pane host. */
export function BuildDockRegistry(families, resolved)
{
    const panes = {};
    for (const feature of PaneFeatures(resolved))
    {
        panes[feature.id] = paneEntry(feature);
    }
    return {
        families,
        panes,
    };
}

/** The id of the pane with this role, or null; a missing registry (the dock is off) has none. */
export function PaneIdWithRole(registry, role)
{
    const found = Object.entries(registry?.panes ?? {}).find(([, entry]) => entry.role === role);
    return found?.[0] ?? null;
}
