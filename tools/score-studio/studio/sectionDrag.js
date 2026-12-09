// Drag a section by its header to reorder it within its container, move it with Alt+Up and
// Alt+Down on its grip, or drop it outside the container to ask the dock workspace for a pane of
// its own. Presses on the header's own controls never start a drag. Changes are reported to the
// caller, which keeps the order.
import orderConfig from './sectionOrder.json' with { type: 'json' };
import {
    ContainerElement,
    MoveSection,
    SectionsOf,
} from './sectionOrderModel.js';
import { StudioText } from '../studioText.js';
import { DomEvent } from './kit/dom.js';

const Classes = orderConfig.classes;
const Grip = orderConfig.grip;
const NO_COORDINATE = 0;
const HALF = 2;

function clearDropMarks(containerNode)
{
    containerNode.querySelectorAll(`.${Classes.dropBefore}, .${Classes.dropAfter}`)
        .forEach(node => node.classList.remove(Classes.dropBefore, Classes.dropAfter));
}

function dropTarget(containerNode, event)
{
    const over = event.target.closest?.(orderConfig.sectionSelector);
    if (!over || over.parentElement !== containerNode)
    {
        return null;
    }
    const box = over.getBoundingClientRect();
    return {
        section: over,
        after: event.clientY > box.top + box.height / HALF,
    };
}

function dragged(containerNode)
{
    return containerNode.querySelector(`.${Classes.dragging}`);
}

// A drag that ends outside the container, accepted by nothing, asks for a pane of its own. A
// cancelled drag can report no position, which is not "outside".
function isDroppedOutside(event, containerNode)
{
    const hasPosition = event.clientX !== NO_COORDINATE || event.clientY !== NO_COORDINATE;
    if (!hasPosition || event.dataTransfer?.dropEffect !== orderConfig.noDropEffect)
    {
        return false;
    }
    const box = containerNode.getBoundingClientRect();
    const isInsideX = event.clientX >= box.left && event.clientX <= box.left + box.width;
    const isInsideY = event.clientY >= box.top && event.clientY <= box.top + box.height;
    return !(isInsideX && isInsideY);
}

function requestTearOff(section, event)
{
    document.dispatchEvent(new CustomEvent(orderConfig.tearOffEvent, {
        detail: {
            section,
            x: event.clientX,
            y: event.clientY,
        },
    }));
}

// The header is draggable unless the press began on one of its own controls.
function wireHeadDrag(section, head)
{
    head.addEventListener(DomEvent.PointerDown, event =>
    {
        head.draggable = !event.target.closest?.(orderConfig.interactiveSelector);
    });
    head.addEventListener(DomEvent.DragStart, event =>
    {
        if (event.target !== head)
        {
            return;
        }
        event.dataTransfer.setData(orderConfig.dragType, section.dataset.section);
        event.dataTransfer.effectAllowed = orderConfig.dragEffect;
        event.dataTransfer.setDragImage(section, 0, 0);
        section.classList.add(Classes.dragging);
    });
    head.addEventListener(DomEvent.DragEnd, event =>
    {
        const containerNode = section.parentElement;
        section.classList.remove(Classes.dragging);
        head.draggable = false;
        if (containerNode)
        {
            clearDropMarks(containerNode);
        }
        if (event.target === head && containerNode && isDroppedOutside(event, containerNode))
        {
            requestTearOff(section, event);
        }
    });
}

function wireGripKeys(grip, hooks)
{
    // The grip sits in the header, so a click on it must not fold the section.
    grip.addEventListener(DomEvent.Click, event => event.preventDefault());
    grip.addEventListener(DomEvent.KeyDown, event =>
    {
        const direction = event.altKey
            ? {
                [orderConfig.moveKeys.up]: orderConfig.directions.up,
                [orderConfig.moveKeys.down]: orderConfig.directions.down,
            }[event.key]
            : null;
        if (direction)
        {
            event.preventDefault();
            hooks.moveByKey(grip, direction);
        }
    });
}

function addGrip(section, hooks)
{
    const head = section.querySelector(orderConfig.headSelector);
    if (!head || head.querySelector(`.${Grip.className}`))
    {
        return;
    }
    const grip = document.createElement(Grip.tag);
    grip.className = Grip.className;
    grip.tabIndex = Grip.tabIndex;
    grip.setAttribute('role', Grip.role);
    grip.setAttribute('aria-label', StudioText(orderConfig.text.gripLabel));
    grip.title = StudioText(orderConfig.text.gripLabel);
    grip.textContent = Grip.glyph;
    head.prepend(grip);
    wireGripKeys(grip, hooks);
    wireHeadDrag(section, head);
}

function wireDropTarget(containerNode, container, hooks)
{
    containerNode.addEventListener(DomEvent.DragOver, event =>
    {
        const moving = dragged(containerNode);
        const target = moving && dropTarget(containerNode, event);
        if (!target)
        {
            return;
        }
        event.preventDefault();
        clearDropMarks(containerNode);
        target.section.classList.add(target.after
            ? Classes.dropAfter
            : Classes.dropBefore);
    });
    containerNode.addEventListener(DomEvent.Drop, event =>
    {
        const moving = dragged(containerNode);
        const target = moving && dropTarget(containerNode, event);
        if (!target)
        {
            return;
        }
        event.preventDefault();
        clearDropMarks(containerNode);
        MoveSection(moving, target.section, target.after);
        hooks.changed(container);
    });
}

/**
 * Gives a container's sections headers that drag. hooks: { changed(container) after a drop,
 * moveByKey(grip, direction) for Alt+Up and Alt+Down }. Returns false when the container is absent.
 */
export function WireSectionDrag(container, hooks)
{
    const containerNode = ContainerElement(container);
    if (!containerNode)
    {
        return false;
    }
    SectionsOf(containerNode).forEach(section => addGrip(section, hooks));
    wireDropTarget(containerNode, container, hooks);
    return true;
}
