// Asks for the inspector to be drawn again after the card or its state changed; many asks in a
// row draw once. Only the inspector's own nodes are drawn, so docked panes such as Playtest keep
// their page (a detached game frame would reload).
import inspector from '../config/inspector.json' with { type: 'json' };
import render from '../config/panelsRender.json' with { type: 'json' };
import { CreateCoalescedRender } from '../../kit/coalescedRender.js';
import { RedrawNode, RedrawPanels } from '../panels/panelsRender.js';
import { GetPanels } from '../panels/panelsStore.js';

const NOTE_PREFIX = '$';
const SectionIds = Object.entries(inspector.ids)
    .filter(([key, id]) => !key.startsWith(NOTE_PREFIX) && id !== render.propsId)
    .map(([, id]) => id);

function drawnNode(id)
{
    return [...document.querySelectorAll(render.selectors.anyNode)]
        .find((node) => node.dataset[render.dataKeys.node] === id) ?? null;
}

// A section floated or docked away from Properties is not inside its node, so it is drawn on
// its own; otherwise it would keep showing (and editing) the card it was drawn with.
function placedOutside(propsNode)
{
    return SectionIds.filter((id) =>
    {
        const node = drawnNode(id);
        return node !== null && !propsNode?.contains(node);
    });
}

// A section torn out of Properties has a pane of its own that shows the card it was drawn with.
function tornOffPanes()
{
    const { sectionPanes } = GetPanels();
    return Object.keys(sectionPanes)
        .filter((id) => sectionPanes[id].host === render.propsId && drawnNode(id) !== null);
}

function drawInspector()
{
    if (!RedrawNode(render.propsId))
    {
        RedrawPanels();
        return;
    }
    const outside = [...new Set([
        ...placedOutside(drawnNode(render.propsId)),
        ...tornOffPanes(),
    ])];
    if (!outside.every((id) => RedrawNode(id)))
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
