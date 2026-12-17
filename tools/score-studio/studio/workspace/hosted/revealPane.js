// Shows a pane the person asked for: places it where it lives when it is closed, makes it the
// shown tab of its well or dock group, or opens its edge tab when its dock is folded.
import { OpenEdgeTab, MovePane } from '../panels/panelsActions.js';
import { HomeTarget } from '../panels/panelsModelMove.js';
import { GroupHolding } from '../panels/panelsModelWell.js';
import {
    DockZoneOf,
    GroupOf,
    HiddenZoneOf,
    PlacedPanel,
} from '../panels/panelsQueries.js';
import { GetPanels } from '../panels/panelsStore.js';
import { SelectGroupTab, SelectWellTab } from '../panels/panelsWellActions.js';

function isFolded(panels, id, zone)
{
    return Boolean(HiddenZoneOf(panels, id) || (zone && panels.autoHide[zone]));
}

// A tab behind another tab of its group is not on screen, so it becomes the group's shown tab.
function showTab(panels, id)
{
    const wellGroup = GroupHolding(panels, id);
    if (wellGroup)
    {
        if (wellGroup.active !== id)
        {
            SelectWellTab(wellGroup.id, id);
        }
        return;
    }
    const group = GroupOf(panels, id);
    if (group && panels.tabs[group] !== id)
    {
        SelectGroupTab(group, id);
    }
}

/** Brings the pane into view. */
export function RevealPane(id)
{
    const panels = GetPanels();
    if (!PlacedPanel(panels, id))
    {
        MovePane(id, HomeTarget(panels, id));
        return;
    }
    showTab(panels, id);
    const zone = DockZoneOf(panels, id);
    if (zone && isFolded(panels, id, zone))
    {
        OpenEdgeTab(zone, id);
    }
}
