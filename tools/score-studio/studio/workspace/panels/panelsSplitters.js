// The handles that resize: between stacked panes, between the gallery well's groups, and on each
// dock's inner edge. They draw after the renderer through its hooks and store every result
// through the pure sizing functions. Drag snaps are in config/zoneFit.json.
import dragConfig from '../config/panelsDrag.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { El, Pixels } from '../kit/el.js';
import { KitZoom } from '../kit/kitHost.js';
import { OnPanelsHook, PanelsHooks } from './panelsHooks.js';
import { SetAutoHide } from './panelsModelDocks.js';
import { WellState } from './panelsModelWell.js';
import {
    ContainerAxis,
    FlexOf,
    IsSplit,
    IsTabGroup,
} from './panelsQueries.js';
import {
    SetStackShare,
    SetWellShare,
    SnapShare,
    SnapZoneSize,
    SplitStackEvenly,
    SplitWellEvenly,
    StoreZoneSize,
} from './panelsSizing.js';
import {
    Axes,
    Ids,
    ONE,
    PaneConfig,
    ZERO,
    ZoneFitConfig,
    Zones,
} from './panelsShared.js';
import {
    GetPanels,
    GetZoneFit,
    IsFolded,
    MutatePanels,
} from './panelsStore.js';

const {
    classes,
    selectors,
    events,
    ids,
    zoneVars,
    primaryButton,
} = dragConfig;
const TEXT_PREFIX = 'workspacePanels.interaction.';
const SIDE_ZONES = Zones.sides;
const SPLIT_TYPE = 'split';
const TAG_DIV = 'div';
const TAG_SPAN = 'span';
const FIXED_HEIGHT = new Set(PaneConfig.fixedHeight);
const CARD_SECTIONS = new Set(PaneConfig.cardSections);

function text(key, values)
{
    return StudioText(`${TEXT_PREFIX}${key}`, values);
}

function childrenMatching(element, selector)
{
    return [...element.children].filter((child) => child.matches(selector));
}

/** The badge of a share drag: '50%', with ' · snap' appended when it snapped. */
export function ShareBadgeText(snap)
{
    const share = Math.round(snap.share * ZoneFitConfig.percentScale);
    return text('shareBadge', { share }) + (snap.snapped ? text('snapSuffix') : '');
}

/** The badge of a dock-edge drag: its size, 'snap' when it snapped, or the auto-hide warning. */
export function SizeBadgeText(snap)
{
    if (snap.collapse)
    {
        return text('autoHideBadge');
    }
    const size = Math.round(snap.size);
    return text('sizeBadge', { size }) + (snap.snapped ? text('snapSuffix') : '');
}

/** A pane takes part in sharing space unless it is folded, fixed in height or a card section. */
export function IsFlexiblePane(id, isFolded)
{
    return !isFolded(`${Ids.nodeFoldPrefix}${id}`)
        && !FIXED_HEIGHT.has(id)
        && !CARD_SECTIONS.has(id);
}

/** The neighbours in the id list that get a splitter between them: { index, before, after }. */
export function SplitterPairs(idList, isFolded)
{
    return idList.slice(ONE).flatMap((id, offset) =>
    {
        const before = idList[offset];
        const between = IsFlexiblePane(before, isFolded) && IsFlexiblePane(id, isFolded);
        return between
            ? [{ index: offset + ONE, before, after: id }]
            : [];
    });
}

/** Where a pair of neighbours starts and how long they are together, along the axis. */
export function PairGeometry(axis, firstBox, secondBox)
{
    return axis === Axes.y
        ? {
            start: firstBox.top,
            total: firstBox.height + secondBox.height,
        }
        : {
            start: firstBox.left,
            total: firstBox.width + secondBox.width,
        };
}

/** A dock edge's size from the pointer: in layout px, measured from the dock's own edge. */
export function ZoneSizeFromPointer(zone, pointer, bodyBox, zoom)
{
    if (zone === Zones.bottom)
    {
        return (bodyBox.top + bodyBox.height - pointer.y) / zoom;
    }
    return zone === SIDE_ZONES[ZERO]
        ? (pointer.x - bodyBox.left) / zoom
        : (bodyBox.left + bodyBox.width - pointer.x) / zoom;
}

function newHandle(className, title)
{
    const handle = El(TAG_DIV, className);
    handle.title = title;
    handle.append(El(TAG_SPAN, classes.snapBadge));
    return handle;
}

function badgeOf(handle)
{
    return handle.querySelector(`.${classes.snapBadge}`);
}

function stopDragListeners(onMove, onUp)
{
    document.removeEventListener(events.pointerMove, onMove);
    document.removeEventListener(events.pointerUp, onUp);
}

function startPairResize(event, handle, axis, grow, onCommit)
{
    if (event.button !== primaryButton)
    {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    const first = handle.previousElementSibling;
    const second = handle.nextElementSibling;
    const geometry = PairGeometry(
        axis,
        first.getBoundingClientRect(),
        second.getBoundingClientRect(),
    );
    let share = null;
    const onMove = (moveEvent) =>
    {
        const position = axis === Axes.y
            ? moveEvent.clientY
            : moveEvent.clientX;
        const snap = SnapShare(position, geometry.start, geometry.total);
        share = snap.share;
        first.style.flexGrow = String(share * grow);
        second.style.flexGrow = String((ONE - share) * grow);
        handle.classList.toggle(classes.snapped, snap.snapped);
        badgeOf(handle).textContent = ShareBadgeText(snap);
    };
    const onUp = () =>
    {
        stopDragListeners(onMove, onUp);
        handle.classList.remove(classes.dragging, classes.snapped);
        if (share !== null)
        {
            onCommit(share);
        }
    };
    handle.classList.add(classes.dragging);
    document.addEventListener(events.pointerMove, onMove);
    document.addEventListener(events.pointerUp, onUp);
}

function pairHandle(axis, tipKey)
{
    const className = `${classes.stackSplitter} ${classes.axisPrefix}${axis}`;
    return newHandle(className, text(tipKey));
}

/** The splitter between two stacked panes: drag shares their space, double-click evens it. */
export function StackSplitter(axis, beforeId, afterId)
{
    const handle = pairHandle(axis, 'stackSplitter');
    handle.addEventListener(events.doubleClick, () =>
    {
        MutatePanels((panels) => SplitStackEvenly(panels, beforeId, afterId));
    });
    handle.addEventListener(events.pointerDown, (event) =>
    {
        const panels = GetPanels();
        const grow = FlexOf(panels, beforeId) + FlexOf(panels, afterId);
        startPairResize(event, handle, axis, grow, (share) =>
        {
            MutatePanels((live) => SetStackShare(live, beforeId, afterId, share, grow));
        });
    });
    return handle;
}

/** The splitter between two groups of the gallery well. */
export function WellSplitter(split, index)
{
    const axis = split.dir === Axes.row
        ? Axes.x
        : Axes.y;
    const handle = pairHandle(axis, 'wellSplitter');
    handle.addEventListener(events.doubleClick, () =>
    {
        MutatePanels(() => SplitWellEvenly(split, index));
    });
    handle.addEventListener(events.pointerDown, (event) =>
    {
        const grow = split.sizes[index - ONE] + split.sizes[index];
        startPairResize(event, handle, axis, grow, (share) =>
        {
            MutatePanels(() => SetWellShare(split, index, share));
        });
    });
    return handle;
}

function showZoneSnap(handle, body, zone, snap)
{
    handle.classList.toggle(classes.snapped, snap.snapped);
    handle.classList.toggle(classes.willCollapse, snap.collapse);
    badgeOf(handle).textContent = SizeBadgeText(snap);
    const shown = snap.collapse
        ? GetZoneFit().tabStripPx
        : snap.size;
    body.style.setProperty(zoneVars[zone], Pixels(shown));
}

function commitZoneSize(zone, snap)
{
    MutatePanels((panels) =>
    {
        if (snap.collapse)
        {
            SetAutoHide(panels, zone, true);
            return;
        }
        StoreZoneSize(panels, zone, snap, GetZoneFit());
    });
}

function startZoneResize(zone, handle, event)
{
    if (event.button !== primaryButton)
    {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    const body = document.getElementById(ids.body);
    const box = body.getBoundingClientRect();
    const zoom = KitZoom();
    const layoutBox = {
        width: box.width / zoom,
        height: box.height / zoom,
    };
    let last = null;
    const onMove = (moveEvent) =>
    {
        const pointer = {
            x: moveEvent.clientX,
            y: moveEvent.clientY,
        };
        const raw = ZoneSizeFromPointer(zone, pointer, box, zoom);
        last = SnapZoneSize(zone, raw, layoutBox, GetZoneFit(), GetPanels());
        showZoneSnap(handle, body, zone, last);
    };
    const onUp = () =>
    {
        stopDragListeners(onMove, onUp);
        handle.classList.remove(classes.dragging, classes.snapped, classes.willCollapse);
        if (last)
        {
            commitZoneSize(zone, last);
        }
    };
    handle.classList.add(classes.dragging);
    document.addEventListener(events.pointerMove, onMove);
    document.addEventListener(events.pointerUp, onUp);
}

/** The handle on a dock's inner edge: drag resizes with snaps and auto-hides when small. */
export function ZoneSplitter(zone)
{
    const handle = newHandle(`${classes.zoneSplitter} ${zone}`, text('zoneSplitter'));
    handle.addEventListener(events.doubleClick, () =>
    {
        MutatePanels((panels) => SetAutoHide(panels, zone, true));
    });
    handle.addEventListener(events.pointerDown, (event) => startZoneResize(zone, handle, event));
    return handle;
}

function insertStackSplitters(container, axis)
{
    const nodes = childrenMatching(container, selectors.flexibleSibling);
    const idList = nodes.map((node) => node.dataset.node);
    SplitterPairs(idList, IsFolded).forEach((pair) =>
    {
        const handle = StackSplitter(axis, pair.before, pair.after);
        container.insertBefore(handle, nodes[pair.index]);
    });
}

function drawZoneSplitters(zoneElement, zone)
{
    const panels = GetPanels();
    const hasPanes = panels.zones[zone].length || panels.paneHidden[zone].length;
    if (zoneElement.classList.contains(classes.autoHidden) || !hasPanes)
    {
        return;
    }
    const zoneKey = `${Ids.zoneKeyPrefix}${zone}`;
    insertStackSplitters(zoneElement, ContainerAxis(panels, zoneKey));
    const strip = childrenMatching(zoneElement, selectors.stripOrFlyout)[0];
    zoneElement.insertBefore(ZoneSplitter(zone), strip || null);
}

function drawNodeSplitters(nodeElement, nodeId)
{
    const panels = GetPanels();
    if (!panels.tree[nodeId] || IsTabGroup(panels, nodeId))
    {
        return;
    }
    const container = IsSplit(nodeId)
        ? nodeElement
        : childrenMatching(nodeElement, selectors.stackBody)[0];
    if (container)
    {
        insertStackSplitters(container, ContainerAxis(panels, nodeId));
    }
}

function insertWellSplitters(element, node)
{
    if (node.type !== SPLIT_TYPE)
    {
        return;
    }
    const parts = [...element.children];
    node.children.forEach((child, index) =>
    {
        if (parts[index])
        {
            insertWellSplitters(parts[index], child);
        }
    });
    for (let index = node.children.length - ONE; index > 0; index -= ONE)
    {
        element.insertBefore(WellSplitter(node, index), parts[index] || null);
    }
}

function drawWellSplitters(wellElement)
{
    const root = WellState(GetPanels()).root;
    const rootElement = wellElement.children[0];
    if (rootElement)
    {
        insertWellSplitters(rootElement, root);
    }
}

/** Registers the splitters on the renderer's hooks; returns the function that removes them. */
export function InstallSplitters()
{
    const removers = [
        OnPanelsHook(PanelsHooks.zoneDrawn, drawZoneSplitters),
        OnPanelsHook(PanelsHooks.nodeDrawn, drawNodeSplitters),
        OnPanelsHook(PanelsHooks.wellDrawn, drawWellSplitters),
    ];
    return () => removers.forEach((remove) => remove());
}
