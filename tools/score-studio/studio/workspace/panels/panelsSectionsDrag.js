// Dragging a section by its label: inside its pane a line shows where it lands; out of the pane
// it becomes a drag of a pane of its own.
import sections from '../config/sections.json' with { type: 'json' };
import { DragStartPx } from '../kit/components.js';
import { El } from '../kit/el.js';
import {
    DropSection,
    NameOf,
    PlaceSectionLine,
    SectionSlotAt,
} from './panelsSectionsDom.js';
import { ZERO } from './panelsShared.js';
import { StartTearOffDrag } from './panelsSectionsTearOff.js';
import { CanTearOff } from './panelsSectionsModel.js';
import { GetPanels } from './panelsStore.js';
import { DomEvent, DomTag } from '../../kit/dom.js';

const { selectors, attributes, classes, flag, tearOff } = sections;

function pointerOutside(node, pointer)
{
    const box = node.getBoundingClientRect();
    const beyondX = pointer.clientX < box.left || pointer.clientX > box.right;
    const beyondY = pointer.clientY < box.top || pointer.clientY > box.bottom;
    return beyondX || beyondY;
}

function markDragged(label)
{
    label.classList.remove(classes.dragging);
    label.dataset[attributes.dragged] = flag;
}

function tearOffByDrag(drag, label, paneId, start)
{
    drag.tornOff = true;
    drag.line?.remove();
    drag.line = null;
    markDragged(label);
    const record = {
        host: paneId,
        name: NameOf(label),
    };
    StartTearOffDrag(label, record, start.x, start.y);
}

function showLine(drag, label)
{
    drag.line = El(DomTag.Div, classes.dropLine);
    document.body.append(drag.line);
    label.classList.add(classes.dragging);
}

function onMove(drag, context, pointer)
{
    const { label, paneId, start, parent, paneNode } = context;
    const travelled = Math.hypot(pointer.clientX - start.x, pointer.clientY - start.y);
    if (!drag.line && travelled < DragStartPx())
    {
        return;
    }
    const mayTearOff = CanTearOff(GetPanels(), paneId) && paneNode;
    if (mayTearOff && pointerOutside(paneNode, pointer))
    {
        document.removeEventListener(DomEvent.PointerMove, drag.move);
        tearOffByDrag(drag, label, paneId, start);
        return;
    }
    if (!drag.line)
    {
        showLine(drag, label);
    }
    const { groups, slot } = SectionSlotAt(parent, pointer.clientY);
    drag.slot = slot;
    PlaceSectionLine(drag.line, parent, groups, slot);
}

function onDrop(drag, context)
{
    const { label, parent } = context;
    document.removeEventListener(DomEvent.PointerMove, drag.move);
    if (drag.tornOff || !drag.line)
    {
        return;
    }
    drag.line.remove();
    markDragged(label);
    setTimeout(() => delete label.dataset[attributes.dragged], ZERO);
    DropSection(label, parent, drag.slot);
}

function startSectionDrag(label, paneId, event)
{
    const context = {
        label,
        paneId,
        parent: label.parentElement,
        start: {
            x: event.clientX,
            y: event.clientY,
        },
        paneNode: label.closest(selectors.node),
    };
    const drag = {
        line: null,
        slot: ZERO,
        tornOff: false,
    };
    drag.move = (pointer) => onMove(drag, context, pointer);
    document.addEventListener(DomEvent.PointerMove, drag.move);
    document.addEventListener(DomEvent.PointerUp, () => onDrop(drag, context), { once: true });
}

/** Makes a section label draggable; a drag that ended swallows the click that follows it. */
export function BindSectionDrag(label, paneId)
{
    label.addEventListener(DomEvent.Click, (event) =>
    {
        if (!label.dataset[attributes.dragged])
        {
            return;
        }
        delete label.dataset[attributes.dragged];
        event.stopImmediatePropagation();
    }, true);
    label.addEventListener(DomEvent.PointerDown, (event) =>
    {
        const ignored = event.target.closest(selectors.dragIgnore);
        if (event.button !== tearOff.mouseButton || ignored)
        {
            return;
        }
        startSectionDrag(label, paneId, event);
    });
}
