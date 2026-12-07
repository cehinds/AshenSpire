// What a pointer over the page would drop the dragged pane as: a tab or strip, a well strip, a
// well or edge guide, the compass of a pane, or else a floating window. The ghost previews it.
import dragConfig from '../config/panelsDrag.json' with { type: 'json' };
import { KitFrame, KitZoom } from '../kit/kitHost.js';
import {
    AddCompass,
    AddGuides,
    LightGuideUnder,
    PointerOver,
    ShowPreview,
} from './panelsDragGuides.js';
import {
    CompassCenter,
    CompassDrop,
    CompassParts,
    FloatPreviewBox,
    FloatRectAt,
    FloatSizeOf,
    HalfBox,
    WellDrop,
    WellGuides,
    WellStripDrop,
    ZoneBox,
} from './panelsDragTargets.js';
import {
    ContainerAxis,
    ContainerOf,
    IsSplit,
    IsTabGroup,
    IsWithin,
} from './panelsQueries.js';
import { Axes, DropTypes, ZoneFitConfig } from './panelsShared.js';
import { GetPanels } from './panelsStore.js';

const {
    classes,
    selectors,
    ids,
    headlessPanes,
} = dragConfig;
const HEADLESS = new Set(headlessPanes);
const WELL_SELECTOR = `#${ids.well}`;

function elementById(id)
{
    return document.getElementById(id);
}

function closestOf(stack, selector)
{
    return stack.map((node) => node.closest && node.closest(selector)).find(Boolean);
}

function showPreview(session, box)
{
    ShowPreview(session.ghost, box);
}

function dropOnStrips(session, under)
{
    const panels = GetPanels();
    const edgeTab = under.closest(selectors.edgeTab);
    const tabId = edgeTab && edgeTab.dataset.tab;
    if (edgeTab && tabId !== session.id && !IsWithin(panels, tabId, session.id))
    {
        edgeTab.classList.add(classes.dropTarget);
        showPreview(session, edgeTab.getBoundingClientRect());
        return { type: DropTypes.tab, node: tabId };
    }
    const strip = under.closest(selectors.tabStrip);
    if (!strip)
    {
        return null;
    }
    strip.classList.add(classes.dropSplit);
    showPreview(session, strip.getBoundingClientRect());
    const zoneId = strip.closest(selectors.zone).id;
    return { type: DropTypes.zone, zone: zoneId.slice(ids.zonePrefix.length) };
}

function dropOnWellStrip(session, stack, x)
{
    const strip = closestOf(stack, selectors.wellStrip);
    if (!strip)
    {
        return null;
    }
    const tabBoxes = [...strip.children]
        .filter((tab) => tab.classList?.contains(classes.wellTab) && !tab.hidden)
        .map((tab) => tab.getBoundingClientRect());
    const drop = WellStripDrop(tabBoxes, strip.getBoundingClientRect(), x);
    showPreview(session, drop.line);
    return {
        type: DropTypes.well,
        group: strip.dataset.group,
        slot: drop.slot,
    };
}

function rebuildWellGuides(session, groupElement)
{
    session.wellGuides.forEach((node) => node.remove());
    session.wellGuides = [];
    session.wellFor = groupElement;
    if (groupElement)
    {
        const box = groupElement.getBoundingClientRect();
        session.wellGuides = AddGuides(WellGuides(box, groupElement.dataset.group));
    }
}

function wellGroupUnder(session, stack, x, y)
{
    const found = stack
        .map((node) => node.closest && node.closest(selectors.wellGroup))
        .find((node) => node && !session.nodeElement.contains(node));
    if (found)
    {
        return found;
    }
    const overGuide = session.wellGuides.some((node) => PointerOver(node, x, y));
    return overGuide
        ? session.wellFor
        : null;
}

function dropOnWellGuides(session, stack, x, y)
{
    const groupElement = wellGroupUnder(session, stack, x, y);
    if (groupElement !== session.wellFor)
    {
        rebuildWellGuides(session, groupElement);
    }
    const pick = LightGuideUnder(session.wellGuides, x, y);
    if (!pick || !session.wellFor)
    {
        return null;
    }
    const side = pick.dataset.well;
    showPreview(session, HalfBox(session.wellFor.getBoundingClientRect(), side));
    return WellDrop(side, pick.dataset.wellgroup);
}

function dropOnEdgeGuides(session, x, y)
{
    const edge = LightGuideUnder(session.edgeGuides, x, y);
    if (!edge)
    {
        return null;
    }
    const zone = edge.dataset.zone;
    const bodyBox = elementById(ids.body).getBoundingClientRect();
    const gridBox = elementById(ids.grid).getBoundingClientRect();
    showPreview(session, ZoneBox(zone, bodyBox, GetPanels().sizes, gridBox));
    return { type: DropTypes.zone, zone };
}

function hoveredNode(session, stack)
{
    const under = stack
        .map((node) => node.closest && node.closest(selectors.node))
        .find((node) => node && !session.nodeElement.contains(node));
    if (!under)
    {
        return null;
    }
    const found = HEADLESS.has(under.dataset.node)
        ? under.parentElement.closest(selectors.node)
        : under;
    if (!found || session.nodeElement.contains(found) || IsSplit(found.dataset.node))
    {
        return null;
    }
    const group = found.parentElement && found.parentElement.closest(selectors.tabGroupNode);
    return group && !session.nodeElement.contains(group)
        ? group
        : found;
}

function compassAllowed(panels, session, node, owner, insideWell)
{
    const targetId = node.dataset.node;
    const within = IsWithin(panels, targetId, session.id);
    const holdsPanes = Boolean(panels.tree[targetId])
        && !IsTabGroup(panels, targetId)
        && !IsSplit(targetId);
    return {
        owner: Boolean(owner),
        split: Boolean(owner) && !insideWell && !within,
        inside: holdsPanes && !within,
        tab: !within,
    };
}

function buildCompass(session, node)
{
    session.compass?.remove();
    session.compass = null;
    session.compassFor = node;
    if (!node)
    {
        return;
    }
    const panels = GetPanels();
    const targetId = node.dataset.node;
    const owner = ContainerOf(panels, targetId);
    const insideWell = Boolean(node.closest(WELL_SELECTOR));
    const horizontal = Boolean(owner) && ContainerAxis(panels, owner.key) === Axes.x;
    const allowed = compassAllowed(panels, session, node, owner, insideWell);
    const center = CompassCenter(node.getBoundingClientRect(), insideWell);
    const parts = CompassParts(center, horizontal, allowed).map((part) => ({
        glyph: part.glyph,
        left: part.left,
        top: part.top,
        data: { where: part.where, node: targetId },
    }));
    session.compass = AddCompass(parts);
}

function compassDropFor(session, pick)
{
    const panels = GetPanels();
    const targetId = pick.dataset.node;
    const owner = ContainerOf(panels, targetId);
    const node = session.compassFor;
    const body = [...node.children].find((child) => child.matches(selectors.nodeBody)) || node;
    const axis = owner
        ? ContainerAxis(panels, owner.key)
        : null;
    const boxes = {
        node: node.getBoundingClientRect(),
        body: body.getBoundingClientRect(),
    };
    return CompassDrop({ where: pick.dataset.where, targetId }, session.id, owner, axis, boxes);
}

function dropOnCompass(session, stack, x, y)
{
    const over = hoveredNode(session, stack);
    if (over !== session.compassFor)
    {
        buildCompass(session, over);
    }
    const pick = session.compass
        ? LightGuideUnder([...session.compass.children], x, y)
        : null;
    if (!pick)
    {
        return null;
    }
    const drop = compassDropFor(session, pick);
    showPreview(session, drop.preview);
    return drop.target;
}

function dropAsFloat(session, x, y)
{
    const frameBox = KitFrame().getBoundingClientRect();
    const zoom = KitZoom();
    const size = FloatSizeOf(GetPanels().floats, session.id);
    const rect = FloatRectAt({ x, y }, frameBox, zoom, size, ZoneFitConfig.float);
    showPreview(session, FloatPreviewBox(frameBox, rect, zoom));
    return { type: DropTypes.float, rect };
}

function dropOnGuides(session, stack, x, y)
{
    return dropOnWellGuides(session, stack, x, y)
        || dropOnEdgeGuides(session, x, y)
        || dropOnCompass(session, stack, x, y)
        || dropAsFloat(session, x, y);
}

/** What the pointer at (x, y) would drop the dragged pane as, previewed in the ghost. */
export function ResolveDropTarget(session, x, y)
{
    KitFrame().querySelectorAll(selectors.edgeMarks).forEach((node) =>
    {
        node.classList.remove(classes.dropTarget, classes.dropSplit);
    });
    const stack = document.elementsFromPoint(x, y);
    const under = closestOf(stack, selectors.edgeTabOrStrip);
    if (!under)
    {
        return dropOnWellStrip(session, stack, x) || dropOnGuides(session, stack, x, y);
    }
    return dropOnStrips(session, under) || dropOnGuides(session, stack, x, y);
}
