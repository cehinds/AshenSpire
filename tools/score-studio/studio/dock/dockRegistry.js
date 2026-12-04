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
    if (feature.content?.paneFactory)
    {
        entry.factory = feature.content.paneFactory;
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
