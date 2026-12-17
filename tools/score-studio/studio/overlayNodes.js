// Shared by the face selection and its hand handles: a pool that keeps one element per key, and a
// layout watch that tells them to measure again only when something on the face changed.
import config from './overlayNodes.json' with { type: 'json' };

const watchers = new Set();
const owners = new Map();
let watched = [];
let resizeObserver = null;
let mutationObserver = null;
let installed = false;
let scheduled = false;

function pixels(value)
{
    return config.pixels.replace(config.valueToken, value);
}

function measure()
{
    scheduled = false;
    watchers.forEach((watcher) => watcher());
}

function scheduleMeasure()
{
    if (scheduled)
    {
        return;
    }
    scheduled = true;
    requestAnimationFrame(measure);
}

function install()
{
    if (installed)
    {
        return;
    }
    installed = true;
    config.watchedEvents.forEach((name) => window.addEventListener(name, scheduleMeasure, true));
}

/** Runs the callback after the next layout change (never every frame); returns its trigger. */
export function OnLayoutChange(callback)
{
    install();
    watchers.add(callback);
    return scheduleMeasure;
}

/** Watches these elements and their faces for one owner; the same set again changes nothing. */
export function WatchElements(owner, elements)
{
    owners.set(owner, elements);
    const all = [...new Set([...owners.values()].flat())];
    const same = all.length === watched.length && all.every((item) => watched.includes(item));
    if (same)
    {
        return;
    }
    resizeObserver ??= new ResizeObserver(() => scheduleMeasure());
    mutationObserver ??= new MutationObserver(() => scheduleMeasure());
    watched = all;
    resizeObserver.disconnect();
    mutationObserver.disconnect();
    const faces = new Set(all.map((element) => element.closest(config.faceSelector)));
    all.forEach((element) => resizeObserver.observe(element));
    faces.delete(null);
    faces.forEach((face) =>
    {
        resizeObserver.observe(face);
        mutationObserver.observe(face, config.observed);
    });
}

/** Writes the rectangle to the node's style only when it moved more than the epsilon. */
export function SetNodeRect(node, rect)
{
    const last = node.lastRect;
    const same = last
        && ['left', 'top', 'width', 'height']
            .every((side) => Math.abs(last[side] - rect[side]) < config.epsilonPx);
    if (same)
    {
        return;
    }
    node.lastRect = {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
    };
    Object.assign(node.style, {
        left: pixels(rect.left),
        top: pixels(rect.top),
        width: pixels(rect.width),
        height: pixels(rect.height),
    });
}

/** Writes one style property only when its value changed. */
export function SetNodeStyle(node, property, value)
{
    if (node.style[property] !== value)
    {
        node.style[property] = value;
    }
}

/** Keeps one child per key in the parent; create(key) builds a missing one. */
export function NodePool(parent, create)
{
    const nodes = new Map();
    return {
        Node(key)
        {
            if (!nodes.has(key))
            {
                const node = create(key);
                node.dataset[config.keyAttribute] = key;
                nodes.set(key, node);
                parent.append(node);
            }
            return nodes.get(key);
        },
        Keep(keys)
        {
            nodes.forEach((node, key) =>
            {
                if (!keys.includes(key))
                {
                    node.remove();
                    nodes.delete(key);
                }
            });
        },
    };
}
