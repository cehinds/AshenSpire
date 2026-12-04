// Asks for the inspector to be drawn again after the card or its state changed; many asks in a
// row draw once. Only the inspector's own node is drawn, so docked panes such as Playtest keep
// their page (a detached game frame would reload).
import render from '../config/panelsRender.json' with { type: 'json' };
import { CreateCoalescedRender } from '../../kit/coalescedRender.js';
import { RedrawNode, RedrawPanels } from '../panels/panelsRender.js';

function drawInspector()
{
    if (!RedrawNode(render.propsId))
    {
        RedrawPanels();
    }
}

const redraw = CreateCoalescedRender(drawInspector);

/** Draws the inspector again soon, so the header and sections show the card as it is now. */
export function RedrawInspector()
{
    redraw.Request();
}
