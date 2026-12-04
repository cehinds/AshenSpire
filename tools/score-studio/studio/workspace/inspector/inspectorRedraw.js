// Asks for the dock to be drawn again after the inspector's card or state changed; many asks in
// a row draw once.
import { CreateCoalescedRender } from '../../kit/coalescedRender.js';
import { RedrawPanels } from '../panels/panelsRender.js';

const redraw = CreateCoalescedRender(RedrawPanels);

/** Draws the dock again soon, so the header and sections show the card as it is now. */
export function RedrawInspector()
{
    redraw.Request();
}
