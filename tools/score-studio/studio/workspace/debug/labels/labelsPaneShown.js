// True only while a pane can be seen: floating, docked on an open edge, the shown tab of its
// group, or the one an open edge flyout shows. A pane parked on a hidden edge, behind another
// tab or on an auto-hidden dock is not.
import {
    ContainerOf,
    DockZoneOf,
    HiddenEntryOf,
    IsTabGroup,
    ShownEdgeTab,
} from '../../panels/panelsQueries.js';
import { GroupHolding } from '../../panels/panelsModelWell.js';

function shownInContainer(panels, id)
{
    const container = ContainerOf(panels, id);
    if (!container)
    {
        return false;
    }
    const inGroup = IsTabGroup(panels, container.key);
    return !inGroup || panels.tabs[container.key] === id;
}

function shownInDock(panels, id)
{
    const zone = DockZoneOf(panels, id);
    return !(zone && panels.autoHide[zone]) && shownInContainer(panels, id);
}

function shownInFlyout(panels, id, flyout)
{
    return Boolean(flyout?.zone) && ShownEdgeTab(panels, flyout.zone, flyout.tab) === id;
}

/** True when the pane with this id is on screen now; flyout is { zone, tab } or null. */
export function PaneShown(panels, id, flyout = null)
{
    if (shownInFlyout(panels, id, flyout))
    {
        return true;
    }
    if (HiddenEntryOf(panels, id))
    {
        return false;
    }
    if (panels.floats[id])
    {
        return true;
    }
    const group = GroupHolding(panels, id);
    return group
        ? group.active === id
        : shownInDock(panels, id);
}
