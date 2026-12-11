// Marquee select for the card faces: drag on empty space to draw a box, and the face parts it
// touches (or lies inside, per the setting) are selected. Shift adds, Ctrl or Cmd removes.
import { MarqueePicks } from '../engineAdapter.js';
import {
    AllFaceParts,
    ApplyFaceSelection,
    FaceEntryOf,
    PartAtPoint,
} from './faceSelection.js';
import { SelectModes } from './selectionModes.js';
import config from './faceMarquee.json' with { type: 'json' };

let box = null;

function fill(template, value)
{
    return template.replace(config.dom.valueToken, value);
}

function rectHolds(rect, x, y)
{
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

function hostAt(x, y)
{
    return [...document.querySelectorAll(config.hosts.join(config.hostSeparator))]
        .find((host) => rectHolds(host.getBoundingClientRect(), x, y)) ?? null;
}

function areaOf(start, now)
{
    return {
        left: Math.min(start.x, now.x),
        right: Math.max(start.x, now.x),
        top: Math.min(start.y, now.y),
        bottom: Math.max(start.y, now.y),
    };
}

function candidatesIn(host)
{
    return [...host.querySelectorAll(config.faceSelector)].flatMap((face) => AllFaceParts()
        .flatMap((part) => [...face.querySelectorAll(part.selector)]
            .map((element) => ({
                part,
                element,
                rect: element.getBoundingClientRect(),
            }))));
}

function modeFor(event)
{
    const held = (keys) => keys.some((key) => event[key]);
    if (held(config.modifiers.add))
    {
        return SelectModes.add;
    }
    return held(config.modifiers.remove)
        ? SelectModes.remove
        : SelectModes.replace;
}

function drawBox(area)
{
    box ??= Object.assign(document.createElement(config.dom.tag), {
        className: config.classes.box,
    });
    Object.assign(box.style, {
        left: fill(config.dom.pixels, area.left),
        top: fill(config.dom.pixels, area.top),
        width: fill(config.dom.pixels, area.right - area.left),
        height: fill(config.dom.pixels, area.bottom - area.top),
    });
    document.body.append(box);
}

function finish(host, area, event)
{
    box?.remove();
    document.body.classList.remove(config.classes.active);
    const picks = MarqueePicks(candidatesIn(host), area, config.mode);
    const entries = picks.map((hit) => FaceEntryOf(hit.part, hit.element));
    ApplyFaceSelection(entries, modeFor(event));
    // The click that ends a drag must not select whatever lies under the pointer.
    const swallow = (click) => click.stopImmediatePropagation();
    window.addEventListener(config.dom.events.click, swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener(config.dom.events.click, swallow, true), 0);
}

function beginDrag(host, event)
{
    const start = {
        x: event.clientX,
        y: event.clientY,
    };
    let dragging = false;
    const move = (moveEvent) =>
    {
        const now = {
            x: moveEvent.clientX,
            y: moveEvent.clientY,
        };
        dragging ||= Math.hypot(now.x - start.x, now.y - start.y) >= config.minDragPx;
        if (dragging)
        {
            document.body.classList.add(config.classes.active);
            drawBox(areaOf(start, now));
        }
    };
    const up = (upEvent) =>
    {
        window.removeEventListener(config.dom.events.move, move, true);
        window.removeEventListener(config.dom.events.up, up, true);
        if (dragging)
        {
            finish(host, areaOf(start, { x: upEvent.clientX, y: upEvent.clientY }), upEvent);
        }
    };
    window.addEventListener(config.dom.events.move, move, true);
    window.addEventListener(config.dom.events.up, up, true);
}

function onDown(event)
{
    if (event.button !== config.primaryButton || event.target.closest?.(config.ignoreSelector))
    {
        return;
    }
    const host = hostAt(event.clientX, event.clientY);
    if (!host || PartAtPoint(event.clientX, event.clientY))
    {
        return;
    }
    beginDrag(host, event);
}

/** Starts the marquee: a drag on empty face space selects the parts it covers. */
export function InstallFaceMarquee()
{
    document.addEventListener(config.dom.events.down, onDown, true);
}
