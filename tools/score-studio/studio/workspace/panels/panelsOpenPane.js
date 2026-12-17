// Brings a pane that is not placed back to its home, for Studio code that wants a tool shown
// (the Weights notice that opens Game rules). A pane already placed stays where it is.
import { MovePane } from './panelsActions.js';
import { HomeTarget } from './panelsModelMove.js';
import { PlacedPanel } from './panelsQueries.js';
import { GetPanels } from './panelsStore.js';

/** Shows the pane at its home unless it is already placed. */
export function OpenPaneAtHome(id)
{
    const panels = GetPanels();
    if (!panels || PlacedPanel(panels, id))
    {
        return;
    }
    MovePane(id, HomeTarget(panels, id));
}
