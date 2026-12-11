// Hand handles for the selected marks and mark groups: drag to move, drag a corner or Shift-scroll
// to resize. The new values are written to the Game rules files the Footer marks and Right-edge
// marks sections edit, so those fields, the card faces and the unsaved mark all follow.
import {
    ApplyDrag,
    ApplyResize,
    IsInherited,
    MarkBoxKeys,
    ResolveMarkBox,
} from '../engineAdapter.js';
import {
    FaceElementOf,
    FacePartById,
    OnFaceSelectionChange,
    SelectedFaceParts,
} from './faceSelection.js';
import { MarkTargetOf, OpenMarkAdapter } from './markConfigAdapters.js';
import config from './faceHandles.json' with { type: 'json' };

let layer = null;
let entries = [];
let adapterCache = new Map();
let painting = false;

function fill(template, value)
{
    return template.replace(config.dom.valueToken, value);
}

function place(node, left, top)
{
    Object.assign(node.style, {
        left: fill(config.dom.pixels, left),
        top: fill(config.dom.pixels, top),
    });
}

function markIdFor(entry)
{
    return FacePartById(entry.partId)?.kind === config.groupKind
        ? config.blank
        : entry.markId;
}

function markCountFor(target, element)
{
    const counted = config.counts[target.name];
    if (!counted)
    {
        return 0;
    }
    const container = element.closest(counted.container) ?? element;
    return container.querySelectorAll(counted.marks).length;
}

function unitFor(element)
{
    const face = element.closest(config.faceSelector);
    return face.getBoundingClientRect().width / config.cqwPerFace;
}

function adapterFor(entry, target, element)
{
    const count = markCountFor(target, element);
    const key = [target.name, count].join(config.dom.keySeparator);
    if (!adapterCache.has(key))
    {
        adapterCache.set(key, OpenMarkAdapter(target, count));
    }
    return adapterCache.get(key);
}

function startBoxOf(adapter, markId)
{
    return IsInherited(markId)
        ? adapter.groupBox()
        : ResolveMarkBox(adapter.markGroupBox(), adapter.overrideOf(markId));
}

function layerElement()
{
    if (!layer)
    {
        layer = document.createElement(config.dom.tag);
        layer.className = config.classes.layer;
        document.body.append(layer);
    }
    return layer;
}

function positionBox(node, rect)
{
    place(node, rect.left, rect.top);
    Object.assign(node.style, {
        width: fill(config.dom.pixels, rect.width),
        height: fill(config.dom.pixels, rect.height),
    });
}

async function beginGesture(event, entry, corner)
{
    event.preventDefault();
    event.stopPropagation();
    const element = FaceElementOf(entry);
    const target = MarkTargetOf(entry.partId);
    const adapter = await adapterFor(entry, target, element);
    const markId = markIdFor(entry);
    const start = {
        x: event.clientX,
        y: event.clientY,
        box: startBoxOf(adapter, markId),
        unit: unitFor(element),
    };
    const move = (moveEvent) => applyGesture(moveEvent, adapter, markId, start, corner);
    const stop = () =>
    {
        window.removeEventListener(config.dom.events.move, move, true);
        window.removeEventListener(config.dom.events.up, stop, true);
    };
    window.addEventListener(config.dom.events.move, move, true);
    window.addEventListener(config.dom.events.up, stop, true);
}

function applyGesture(event, adapter, markId, start, corner)
{
    const options = { snapOff: event[config.snapOffKey] };
    const dx = (event.clientX - start.x) / start.unit;
    const dy = (event.clientY - start.y) / start.unit;
    if (!corner)
    {
        ApplyDrag(adapter, markId, start.box, { x: dx, y: dy }, options);
        return;
    }
    const [signX, signY] = config.corners[corner];
    const delta = (signX * dx + signY * dy) / config.cornerAxes;
    ApplyResize(adapter, markId, start.box[MarkBoxKeys.size], delta, options);
}

function handleNode(entry, corner, rect)
{
    const node = document.createElement(config.dom.tag);
    node.className = config.classes.handle;
    node.dataset[config.cornerAttribute] = corner;
    node.style.cursor = config.cornerCursors[corner];
    const [signX, signY] = config.corners[corner];
    place(
        node,
        signX > 0 ? rect.right : rect.left,
        signY > 0 ? rect.bottom : rect.top,
    );
    node.addEventListener(config.dom.events.down, (event) => beginGesture(event, entry, corner));
    return node;
}

function paintEntry(entry)
{
    const element = FaceElementOf(entry);
    if (!element || !MarkTargetOf(entry.partId))
    {
        return;
    }
    const rect = element.getBoundingClientRect();
    const move = document.createElement(config.dom.tag);
    move.className = config.classes.move;
    positionBox(move, rect);
    move.addEventListener(config.dom.events.down, (event) => beginGesture(event, entry, null));
    layerElement().append(move);
    Object.keys(config.corners).forEach((corner) =>
    {
        layerElement().append(handleNode(entry, corner, rect));
    });
}

function paint()
{
    painting = false;
    layerElement().replaceChildren();
    entries.forEach(paintEntry);
    if (entries.length)
    {
        schedulePaint();
    }
}

function schedulePaint()
{
    if (painting)
    {
        return;
    }
    painting = true;
    requestAnimationFrame(paint);
}

function onWheel(event)
{
    if (!event[config.shiftKey] || !entries.length)
    {
        return;
    }
    const entry = entries.find((candidate) =>
    {
        const element = FaceElementOf(candidate);
        const rect = element?.getBoundingClientRect();
        return rect
            && event.clientX >= rect.left && event.clientX <= rect.right
            && event.clientY >= rect.top && event.clientY <= rect.bottom;
    });
    if (!entry || !MarkTargetOf(entry.partId))
    {
        return;
    }
    event.preventDefault();
    resizeByNotch(entry, event);
}

async function resizeByNotch(entry, event)
{
    const element = FaceElementOf(entry);
    const adapter = await adapterFor(entry, MarkTargetOf(entry.partId), element);
    const markId = markIdFor(entry);
    const size = startBoxOf(adapter, markId)[MarkBoxKeys.size];
    const direction = event.deltaY > 0
        ? -1
        : 1;
    ApplyResize(adapter, markId, size, direction * config.wheelStepCqw, {
        snapOff: event[config.snapOffKey],
    });
}

/** Starts drawing handles on the selection; later calls do nothing more. */
export function InstallFaceHandles()
{
    OnFaceSelectionChange(() =>
    {
        entries = SelectedFaceParts();
        adapterCache = new Map();
        schedulePaint();
    });
    document.addEventListener(config.dom.events.wheel, onWheel, {
        capture: true,
        passive: false,
    });
}
