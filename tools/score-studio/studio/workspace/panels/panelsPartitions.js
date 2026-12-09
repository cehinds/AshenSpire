// A pane split into parts (config/partitions.json): each part resizes at its border, tears off
// whole, docks and floats. Called from the panelsDrawn hook once the frame is drawn.
import partitions from '../config/partitions.json' with { type: 'json' };
import sections from '../config/sections.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DragStartPx } from '../kit/components.js';
import { El, Pixels } from '../kit/el.js';
import { KitZoom } from '../kit/kitHost.js';
import { SectionsChanged, ViewOf } from './panelsSectionsHost.js';
import { IsPartTorn, SetPartSize } from './panelsSectionsModel.js';
import {
    ClampPartWidth,
    DraggedWidth,
    PartSizeKey,
    PartTemplate,
    PartitionHosts,
    PartitionOf,
    ResizedSide,
} from './panelsPartitionsModel.js';
import { ONE, ZERO } from './panelsShared.js';
import { HostTitle, ShowTearOffMenu, StartTearOffDrag } from './panelsSectionsTearOff.js';
import { GetPanels } from './panelsStore.js';
import { DomEvent, DomTag } from '../../kit/dom.js';

const { attributes, classes, flag, textPrefix, textKeys } = partitions;
const HALF = 2;
const HOST_TOKEN = '{host}';

function text(key, tokens)
{
    return StudioText(textPrefix + key, tokens);
}

function shownParts(body, host)
{
    return PartitionOf(host).parts
        .map((part) => ({
            part,
            node: body.querySelector(part.selector),
        }))
        .filter((item) => item.node);
}

function template(body, host)
{
    return PartTemplate(host, shownParts(body, host).map((item) => item.part));
}

function setTemplate(body, host)
{
    body.style.setProperty(partitions.templateProperty, template(body, host));
}

function startResize(event, body, host, left, right)
{
    event.preventDefault();
    event.stopPropagation();
    const target = ResizedSide(left.part, right.part) === left.part
        ? left
        : right;
    const fromLeft = target === left;
    const move = (pointer) =>
    {
        const box = target.node.getBoundingClientRect();
        const raw = DraggedWidth(pointer.clientX, box, fromLeft, KitZoom());
        SetPartSize(PartSizeKey(host, target.part), ClampPartWidth(target.part, raw));
        setTemplate(body, host);
        placeSplitters(body, host);
    };
    const up = () =>
    {
        document.removeEventListener(DomEvent.PointerMove, move);
        document.body.classList.remove(classes.dragActive);
        SectionsChanged();
    };
    document.body.classList.add(classes.dragActive);
    document.addEventListener(DomEvent.PointerMove, move);
    document.addEventListener(DomEvent.PointerUp, up, { once: true });
}

function splitterLeft(body, left, right)
{
    const box = body.getBoundingClientRect();
    const middle = (left.node.getBoundingClientRect().right
        + right.node.getBoundingClientRect().left) / HALF;
    return (middle - box.left) / KitZoom() + body.scrollLeft - partitions.splitterPx / HALF;
}

// A splitter sits on each border between two parts that share a row.
function splitterHandle(body, host, left, right)
{
    const sameRow = Math.abs(
        left.node.getBoundingClientRect().top - right.node.getBoundingClientRect().top,
    ) <= partitions.sameRowPx;
    if (!sameRow)
    {
        return null;
    }
    const handle = El(DomTag.Div, classes.splitter);
    handle.title = text(
        textKeys.splitterTip,
        {
            left: left.part.name,
            right: right.part.name,
        },
    );
    handle.style.left = Pixels(splitterLeft(body, left, right));
    handle.style.top = Pixels(body.scrollTop);
    handle.style.height = Pixels(body.clientHeight);
    handle.style.width = Pixels(partitions.splitterPx);
    handle.addEventListener(
        DomEvent.PointerDown,
        (event) => startResize(event, body, host, left, right),
    );
    return handle;
}

function placeSplitters(body, host)
{
    body.querySelectorAll(partitions.splitterSelector).forEach((node) => node.remove());
    const shown = shownParts(body, host);
    shown.slice(ONE).forEach((right, index) =>
    {
        const handle = splitterHandle(body, host, shown[index], right);
        if (handle)
        {
            body.append(handle);
        }
    });
}

function pointerOutside(node, pointer)
{
    const box = node.getBoundingClientRect();
    const beyondX = pointer.clientX < box.left || pointer.clientX > box.right;
    const beyondY = pointer.clientY < box.top || pointer.clientY > box.bottom;
    return beyondX || beyondY;
}

function startTearOff(handle, host, part, event)
{
    const paneNode = handle.closest(sections.selectors.node);
    const start = {
        x: event.clientX,
        y: event.clientY,
    };
    const move = (pointer) =>
    {
        const travelled = Math.hypot(pointer.clientX - start.x, pointer.clientY - start.y);
        if (travelled < DragStartPx() || !pointerOutside(paneNode, pointer))
        {
            return;
        }
        document.removeEventListener(DomEvent.PointerMove, move);
        handle.dataset[attributes.dragged] = flag;
        setTimeout(() => delete handle.dataset[attributes.dragged], ZERO);
        StartTearOffDrag(handle, { host, name: part.name, part }, start.x, start.y);
    };
    document.addEventListener(DomEvent.PointerMove, move);
    document.addEventListener(
        DomEvent.PointerUp,
        () => document.removeEventListener(DomEvent.PointerMove, move),
        { once: true },
    );
}

function bindHandle(handle, host, part)
{
    handle.dataset[attributes.handle] = part.id;
    handle.classList.add(classes.handle);
    handle.title = text(
        textKeys.handleTip,
        {
            part: part.name,
            pane: HostTitle(host),
        },
    );
    handle.addEventListener(DomEvent.ContextMenu, (event) =>
    {
        event.preventDefault();
        event.stopPropagation();
        ShowTearOffMenu(handle, { host, name: part.name, part }, part.name);
    });
    handle.addEventListener(DomEvent.PointerDown, (event) =>
    {
        if (event.button !== ZERO || event.target.closest(partitions.dragIgnore))
        {
            return;
        }
        startTearOff(handle, host, part, event);
    });
}

function applyPartitions(body, host)
{
    body.dataset[attributes.bound] = flag;
    const view = ViewOf(host);
    shownParts(body, host)
        .filter(({ part }) => IsPartTorn(GetPanels(), host, part.id, view))
        .forEach(({ node }) => node.remove());
    body.classList.add(classes.partitioned);
    setTemplate(body, host);
    shownParts(body, host).forEach(({ part, node }) =>
    {
        if (node.firstElementChild)
        {
            bindHandle(node.firstElementChild, host, part);
        }
    });
    requestAnimationFrame(() => placeSplitters(body, host));
    body.addEventListener(DomEvent.Scroll, () => placeSplitters(body, host));
    if (typeof ResizeObserver === 'function')
    {
        new ResizeObserver(() => placeSplitters(body, host)).observe(body);
    }
}

/** Splits every drawn pane that has a partition, once; call it after the frame is drawn. */
export function EnhancePartitions(frame)
{
    PartitionHosts().forEach((host) =>
    {
        const node = partitions.nodeSelector.replace(HOST_TOKEN, host);
        const unbound = `${node} ${PartitionOf(host).body}${attributes.unbound}`;
        frame.querySelectorAll(unbound).forEach((body) => applyPartitions(body, host));
    });
}

