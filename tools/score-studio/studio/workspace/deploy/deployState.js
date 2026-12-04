// What the Deploy & Lists pane remembers while it is open: the search, the Filter, which rows are
// unfolded and the server's route table. One redraw request, coalesced, for every change.
import { CreateCoalescedRender } from '../../kit/coalescedRender.js';
import { MakeDeployFilter } from './deployRowsModel.js';

const paneState = {
    query: '',
    filter: MakeDeployFilter(),
    openIds: new Set(),
    routeTable: null,
};
let redrawRequest = null;

/** The pane's state: query, filter, openIds and routeTable. */
export function DeployPaneState()
{
    return paneState;
}

/** Sets the function that draws the pane's rows, summary and header again. */
export function SetDeployDraw(draw)
{
    redrawRequest = CreateCoalescedRender(draw);
}

/** Asks for one redraw soon, however many changes asked. */
export function RequestDeployRedraw()
{
    redrawRequest?.Request();
}

/** Draws now, for the first paint and for tests. */
export function RedrawDeployNow()
{
    redrawRequest?.Run();
}

/** True while the row's items are shown. */
export function IsRowOpen(id)
{
    return paneState.openIds.has(id);
}

/** Shows the row's items, or hides them. */
export function ToggleRowOpen(id)
{
    if (paneState.openIds.has(id))
    {
        paneState.openIds.delete(id);
    }
    else
    {
        paneState.openIds.add(id);
    }
    RequestDeployRedraw();
}
