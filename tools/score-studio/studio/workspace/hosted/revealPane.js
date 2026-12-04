// Shows a pane the person asked for: places it where it lives when it is closed, or opens its edge
// tab when its dock is folded.
import { OpenEdgeTab, MovePane } from '../panels/panelsActions.js';
import { HomeTarget } from '../panels/panelsModelMove.js';
import {
    DockZoneOf,
    HiddenZoneOf,
    PlacedPanel,
} from '../panels/panelsQueries.js';
import { GetPanels } from '../panels/panelsStore.js';

function isFolded(panels, id, zone)
{
    return Boolean(HiddenZoneOf(panels, id) || (zone && panels.autoHide[zone]));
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
    const zone = DockZoneOf(panels, id);
    if (zone && isFolded(panels, id, zone))
    {
        OpenEdgeTab(zone, id);
    }
}
