// Brings the Deploy & Lists pane into view for the topbar's Configure item and status pill:
// docks it back when hidden or closed, unfolds it and puts the cursor in its search.
import deployConfig from '../config/deploy.json' with { type: 'json' };
import { MovePane, ShowHiddenPane } from '../panels/panelsActions.js';
import { NodeFoldKey } from '../panels/panelsContext.js';
import { HomeTarget } from '../panels/panelsModelMove.js';
import { HiddenZoneOf, PlacedPanel } from '../panels/panelsQueries.js';
import { RenderPanelsNow } from '../panels/panelsSchedule.js';
import { GetPanels, SetFolded } from '../panels/panelsStore.js';

const { paneId, searchSelector } = deployConfig;

function dockPane()
{
    const panels = GetPanels();
    if (HiddenZoneOf(panels, paneId))
    {
        ShowHiddenPane(paneId);
        return;
    }
    if (!PlacedPanel(panels, paneId))
    {
        MovePane(paneId, HomeTarget(panels, paneId));
    }
}

/** Shows pane F, unfolded, and focuses its search. */
export function RevealDeployPaneWindow()
{
    dockPane();
    SetFolded(NodeFoldKey(paneId), false);
    RenderPanelsNow();
    document.querySelector(searchSelector)?.focus();
}
