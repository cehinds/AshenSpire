// What a pane is called: a known pane's title, a packed dock's name, a torn-off section's name,
// or the names of what a group, stack or split holds.
import { StudioText } from '../../../studioText.js';
import { PaneConfig } from './panelsShared.js';

const PANE_TITLE_KEY_PREFIX = 'workspacePanels.panes.';
const TITLE_SEPARATOR = ', ';
const KNOWN_PANES = new Set(PaneConfig.panes.map((pane) => pane.id));

/** The title of one pane, or undefined when the id is a group, stack or split. */
export function PaneTitle(panels, id)
{
    if (KNOWN_PANES.has(id))
    {
        return StudioText(`${PANE_TITLE_KEY_PREFIX}${id}`);
    }
    return panels.dockTitles[id] || panels.sectionPanes[id]?.name;
}

/** The title of any entry; a group, stack or split reads as its members' titles. */
export function EntryTitle(panels, id)
{
    const title = PaneTitle(panels, id);
    if (title !== undefined || !panels.tree[id])
    {
        return title ?? id;
    }
    return panels.tree[id].map((member) => EntryTitle(panels, member)).join(TITLE_SEPARATOR);
}
