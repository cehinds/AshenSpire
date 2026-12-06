// The outline and tip Studio draws over the Playtest frame while inspecting. The game sends the
// box and the live rows in its own pixels; this scales them to the frame, so a game shown small
// still gets a tip at full size.
import config from './playDebugInspect.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { El, Pixels } from '../workspace/kit/el.js';
import { OpenMenuAnchor } from '../workspace/kit/menu.js';
import { GameFrameElement } from './playDebugChannel.js';

const { overlay } = config;
const TEXT_ROOT = 'workspaceHosted.inspect';
const parts = {
    outline: null,
    tip: null,
};

function box(className)
{
    const element = El(overlay.tags.box, className);
    element.hidden = true;
    document.body.append(element);
    return element;
}

function ensureParts()
{
    parts.outline ??= box(overlay.outlineClass);
    parts.tip ??= box(overlay.tipClass);
}

/** How the frame shows the game: its place on the page and how much it is scaled. */
function frameView(viewport)
{
    const frame = GameFrameElement()?.getBoundingClientRect();
    if (!frame || !viewport?.width || !viewport?.height)
    {
        return null;
    }
    return {
        left: frame.left,
        top: frame.top,
        scaleX: frame.width / viewport.width,
        scaleY: frame.height / viewport.height,
    };
}

/** A point in the game's own pixels as a point on Studio's page, or null without a frame. */
export function PagePoint(viewport, point)
{
    const view = frameView(viewport);
    return view
        ? {
            x: view.left + point.x * view.scaleX,
            y: view.top + point.y * view.scaleY,
        }
        : null;
}

function placeOutline(view, rect)
{
    const { style } = parts.outline;
    style.left = Pixels(view.left + rect.left * view.scaleX);
    style.top = Pixels(view.top + rect.top * view.scaleY);
    style.width = Pixels(rect.width * view.scaleX);
    style.height = Pixels(rect.height * view.scaleY);
    parts.outline.hidden = false;
}

function rowNode(row)
{
    const node = El(overlay.tags.box, overlay.tipRowClass);
    node.append(
        El(overlay.tags.text, overlay.tipLabelClass, row.label),
        El(overlay.tags.text, '', row.text),
    );
    return node;
}

/** The words that name a hit: its title line and its id line. */
export function HitWords(hit)
{
    const words = {
        kind: hit.kind,
        name: hit.name ?? hit.id,
        id: hit.id,
        instance: hit.instance,
    };
    return {
        title: StudioText(`${TEXT_ROOT}.tipTitle`, words),
        id: hit.instance
            ? StudioText(`${TEXT_ROOT}.tipInstance`, words)
            : StudioText(`${TEXT_ROOT}.tipId`, words),
    };
}

function fillTip(hit, rows)
{
    const words = HitWords(hit);
    parts.tip.replaceChildren(
        El(overlay.tags.box, overlay.tipTitleClass, words.title),
        ...(hit.id
            ? [El(overlay.tags.box, overlay.tipIdClass, words.id)]
            : []),
        ...rows.map(rowNode),
    );
}

function placeTip(anchor)
{
    const { style } = parts.tip;
    parts.tip.hidden = false;
    const size = parts.tip.getBoundingClientRect();
    const rightEdge = window.innerWidth - overlay.marginPx - size.width;
    const bottomEdge = window.innerHeight - overlay.marginPx - size.height;
    const wantedLeft = anchor.x + overlay.tipOffsetPx;
    const wantedTop = anchor.y + overlay.tipOffsetPx;
    style.left = Pixels(Math.max(overlay.marginPx, Math.min(wantedLeft, rightEdge)));
    style.top = Pixels(Math.max(overlay.marginPx, Math.min(wantedTop, bottomEdge)));
}

/** Draws the outline and tip for a hover message; removes them for no object or an open menu. */
export function ShowInspectHover(payload)
{
    ensureParts();
    const view = payload.hit && !OpenMenuAnchor()
        ? frameView(payload.viewport)
        : null;
    if (!view)
    {
        HideInspectHover();
        return;
    }
    placeOutline(view, payload.rect);
    fillTip(payload.hit, payload.rows ?? []);
    placeTip(PagePoint(payload.viewport, payload.point));
}

/** Removes the outline and the tip. */
export function HideInspectHover()
{
    if (parts.outline)
    {
        parts.outline.hidden = true;
        parts.tip.hidden = true;
        parts.tip.replaceChildren();
    }
}
