// The line under a card section: drag it to size the section, double-click to fit its content.
import sections from '../config/sections.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { El, Pixels } from '../kit/el.js';
import { KitZoom } from '../kit/kitHost.js';
import { SectionsChanged } from './panelsSectionsHost.js';
import {
    ClearSectionHeight,
    GetSectionHeight,
    SetSectionHeight,
    SizeSection,
} from './panelsSectionsModel.js';
import { GetPanels } from './panelsStore.js';
import { PaneTitle } from './panelsTitles.js';
import { DomEvent, DomTag } from '../../kit/dom.js';

const { classes, textPrefix, textKeys } = sections;
const NO_HEIGHT = '';

function measure(node)
{
    const zoom = KitZoom();
    const start = node.getBoundingClientRect().height / zoom;
    node.style.height = 'auto';
    const natural = node.getBoundingClientRect().height / zoom;
    node.style.height = Pixels(start);
    node.classList.add(classes.sized);
    return { start, natural };
}

function dragMove(context)
{
    const { id, node, handle, startY, start, natural } = context;
    return (pointer) =>
    {
        const dragged = start + (pointer.clientY - startY) / KitZoom();
        const sized = SizeSection(dragged, natural);
        node.style.height = Pixels(sized.height);
        handle.classList.toggle(classes.snapped, sized.fits);
        if (sized.fits)
        {
            ClearSectionHeight(id);
            return;
        }
        SetSectionHeight(id, sized.stored);
    };
}

function dragEnd(context, move)
{
    const { id, node, handle } = context;
    return () =>
    {
        document.removeEventListener(DomEvent.PointerMove, move);
        document.body.classList.remove(classes.dragActive);
        handle.classList.remove(classes.snapped);
        SectionsChanged();
        if (GetSectionHeight(id) === undefined)
        {
            node.style.height = NO_HEIGHT;
            node.classList.remove(classes.sized);
        }
    };
}

function startResize(event, handle, id, node)
{
    event.preventDefault();
    const context = {
        id,
        node,
        handle,
        startY: event.clientY,
        ...measure(node),
    };
    const move = dragMove(context);
    document.body.classList.add(classes.dragActive);
    document.addEventListener(DomEvent.PointerMove, move);
    document.addEventListener(DomEvent.PointerUp, dragEnd(context, move), { once: true });
}

/** The sizing line for a card section's node; options.onFit runs after a double-click fit. */
export function SectionSplitter(id, node, options = {})
{
    const handle = El(DomTag.Div, classes.splitter);
    const pane = PaneTitle(GetPanels(), id);
    handle.title = StudioText(textPrefix + textKeys.sizeTip, { pane });
    handle.addEventListener(DomEvent.DoubleClick, () =>
    {
        ClearSectionHeight(id);
        SectionsChanged();
        options.onFit?.();
    });
    handle.addEventListener(DomEvent.PointerDown, (event) => startResize(event, handle, id, node));
    return handle;
}
