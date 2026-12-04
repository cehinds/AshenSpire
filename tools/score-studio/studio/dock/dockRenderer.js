// Draws a DockLayout into a workspace element: zones, tab groups with strips, splits with
// splitters, and edge strips for auto hide zones. Elements are made once and reconciled, so a
// pane's live DOM is only moved when its place really changes.
import workspace from './dockWorkspace.json' with { type: 'json' };
import {
    Split,
    TabGroup,
} from './dockNodes.js';
import {
    CreateElement,
    ReconcileChildren,
} from './dockDom.js';
import { FloatLayer } from './dockFloatWindows.js';
import { BeginPointerDrag } from '../kit/pointerDrag.js';

const DOM = workspace.dom;
const { classes: CLASSES, attributes: ATTRIBUTES, tags: TAGS, events: EVENTS } = DOM;
const ZONES = workspace.zones;
const SIDE_ZONES = workspace.sideZones;
const DIRECTIONS = workspace.directions;
const ZONE_DRAG = workspace.zoneDrag;
const SPLITTERS = workspace.splitters;
const PIXELS = workspace.sizeUnit;
const AXIS_X = 'x';
const FIRST = 0;
const NEXT = 1;
const PERCENT_UNIT = '%';

function setHidden(element, hidden)
{
    element.classList.toggle(CLASSES.hidden, hidden);
}

// Every pane id under a node, in tab order.
function panesUnder(layout, id)
{
    const node = layout.nodes[id];
    if (!node)
    {
        return [];
    }
    if (node instanceof TabGroup)
    {
        return [...node.children];
    }
    return node.children.flatMap((childId) => panesUnder(layout, childId));
}

function groupIdsUnder(layout, id)
{
    const node = layout.nodes[id];
    if (!node)
    {
        return [];
    }
    if (node instanceof TabGroup)
    {
        return [id];
    }
    return node.children.flatMap((childId) => groupIdsUnder(layout, childId));
}

function plainRect(element)
{
    const box = element.getBoundingClientRect();
    return {
        left: box.left ?? box.x,
        top: box.top ?? box.y,
        width: box.width,
        height: box.height,
    };
}

function zoneRoots(layout, zone)
{
    return zone === ZONES.center
        ? [layout.zones[zone]].filter(Boolean)
        : layout.zones[zone];
}

function panesInZone(layout, zone)
{
    return zoneRoots(layout, zone).flatMap((id) => panesUnder(layout, id));
}

export class DockRenderer
{
    constructor({ layout, panes, text, handlers, flyout = null })
    {
        this.layout = layout;
        this.panes = panes;
        this.text = text;
        this.handlers = handlers;
        this.flyout = flyout;
        this.floatLayer = new FloatLayer({
            layout,
            panes,
            text,
            handlers,
            nodeElement: (id, placed) => this.#nodeElement(id, placed),
        });
        this.records = new Map();
        this.zoneElements = {};
        this.splitterElements = {};
        this.edgeElements = {};
        this.Root = this.#buildRoot();
    }

    // Draws the layout; the same layout drawn twice leaves every mounted node where it is.
    Render()
    {
        const placed = new Set();
        for (const zone of Object.values(ZONES).filter((name) => this.zoneElements[name]))
        {
            this.#renderZone(zone, placed);
        }
        this.floatLayer.Render(placed);
        this.#renderEdges();
        this.#parkUnplaced(placed);
        this.#pruneRecords();
    }

    /** The pixel rects the drag needs: the workspace, each zone, its saved sizes and each group. */
    Geometry()
    {
        const zones = {};
        for (const [zone, element] of Object.entries(this.zoneElements))
        {
            zones[zone] = plainRect(element);
        }
        const groupIds = Object.keys(this.zoneElements)
            .flatMap((zone) => zoneRoots(this.layout, zone))
            .flatMap((id) => groupIdsUnder(this.layout, id));
        return {
            workspace: plainRect(this.Root),
            zones,
            zoneSizes: { ...this.layout.zoneSizes },
            groups: groupIds.map((id) => ({
                id,
                rect: plainRect(this.records.get(id).element),
            })),
        };
    }

    /** The rect a float window is drawn at: its saved rect, clamped to the workspace. */
    FloatRect(id)
    {
        return this.floatLayer.RectOf(id);
    }

    /** The element of a zone, or of its edge strip, for outside-click tests. */
    ZoneElement(zone)
    {
        return this.zoneElements[zone];
    }

    EdgeElement(zone)
    {
        return this.edgeElements[zone];
    }

    #buildRoot()
    {
        const root = CreateElement(TAGS.block, CLASSES.root);
        const upper = CreateElement(TAGS.block, CLASSES.upper);
        const parking = CreateElement(TAGS.block, CLASSES.parking, CLASSES.hidden);
        this.parking = parking;
        const parts = [
            this.#edge(ZONES.left),
            this.#zone(ZONES.left),
            this.#zoneSplitter(ZONES.left),
            this.#zone(ZONES.center),
            this.#zoneSplitter(ZONES.right),
            this.#zone(ZONES.right),
            this.#edge(ZONES.right),
        ];
        upper.append(...parts);
        root.append(
            upper,
            this.#zoneSplitter(ZONES.bottom),
            this.#zone(ZONES.bottom),
            this.#edge(ZONES.bottom),
            parking,
            this.floatLayer.Element,
        );
        return root;
    }

    #zone(zone)
    {
        const element = CreateElement(
            TAGS.block,
            CLASSES.zone,
            `${CLASSES.zonePrefix}${zone}`,
        );
        element.setAttribute(ATTRIBUTES.zone, zone);
        this.zoneElements[zone] = element;
        return element;
    }

    #edge(zone)
    {
        const element = CreateElement(
            TAGS.block,
            CLASSES.edge,
            `${CLASSES.edgePrefix}${zone}`,
            CLASSES.hidden,
        );
        this.edgeElements[zone] = element;
        return element;
    }

    #zoneSplitter(zone)
    {
        const element = CreateElement(
            TAGS.block,
            CLASSES.splitter,
            CLASSES.zoneSplitter,
            `${CLASSES.splitterPrefix}${zone}`,
        );
        element.addEventListener(EVENTS.pointerDown, (event) => this.#dragZone(event, zone));
        this.splitterElements[zone] = element;
        return element;
    }

    #renderZone(zone, placed)
    {
        const element = this.zoneElements[zone];
        const roots = zoneRoots(this.layout, zone);
        ReconcileChildren(element, roots.map((id) => this.#nodeElement(id, placed)));
        if (zone === ZONES.center)
        {
            return;
        }
        const isAutoHide = Boolean(this.layout.autoHide[zone]);
        const isEmpty = roots.length === FIRST;
        element.classList.toggle(CLASSES.autoHide, isAutoHide);
        element.classList.toggle(CLASSES.flyout, isAutoHide && this.flyout?.Zone === zone);
        setHidden(element, isEmpty);
        setHidden(this.splitterElements[zone], isEmpty || isAutoHide);
        this.#applyZoneSize(zone);
    }

    #applyZoneSize(zone)
    {
        const property = ZONE_DRAG[zone].property;
        this.zoneElements[zone].style[property] = `${this.layout.zoneSizes[zone]}${PIXELS}`;
    }

    #nodeElement(id, placed)
    {
        return this.layout.nodes[id] instanceof Split
            ? this.#renderSplit(id, placed)
            : this.#renderGroup(id, placed);
    }

    #record(id, build)
    {
        if (!this.records.has(id))
        {
            this.records.set(id, build());
        }
        return this.records.get(id);
    }

    #renderGroup(id, placed)
    {
        const group = this.layout.nodes[id];
        const record = this.#record(id, () => this.#buildGroup(id));
        const panes = group.children.map((paneId) => this.panes.get(paneId)).filter(Boolean);
        const hasStrip = panes.length > NEXT || panes.some((pane) => !pane.HasTitleBar);
        record.element.classList.toggle(CLASSES.groupWithStrip, hasStrip);
        setHidden(record.strip, !hasStrip);
        record.strip.replaceChildren(...panes.map((pane) => this.#tab(pane, group.active)));
        ReconcileChildren(record.body, panes.map((pane) => pane.Element));
        for (const pane of panes)
        {
            placed.add(pane.Id);
            pane.SetShown(true);
            pane.SetActive(pane.Id === group.active);
        }
        return record.element;
    }

    #buildGroup(id)
    {
        const element = CreateElement(TAGS.block, CLASSES.group);
        element.setAttribute(ATTRIBUTES.node, id);
        const strip = CreateElement(TAGS.block, CLASSES.strip);
        const body = CreateElement(TAGS.block, CLASSES.groupBody);
        element.append(strip, body);
        return { element, strip, body };
    }

    #tab(pane, activeId)
    {
        const tab = CreateElement(TAGS.button, CLASSES.tab);
        tab.setAttribute(ATTRIBUTES.pane, pane.Id);
        tab.textContent = pane.Title;
        tab.classList.toggle(CLASSES.active, pane.Id === activeId);
        tab.addEventListener(EVENTS.click, () => this.handlers.onActivatePane?.(pane.Id));
        return tab;
    }

    #renderSplit(id, placed)
    {
        const split = this.layout.nodes[id];
        const record = this.#record(id, () => this.#buildSplit(id));
        record.element.className = [
            CLASSES.split,
            `${CLASSES.splitPrefix}${split.direction}`,
        ].join(' ');
        record.children = split.children.map((childId) => this.#nodeElement(childId, placed));
        const parts = [];
        record.children.forEach((child, index) =>
        {
            if (index > FIRST)
            {
                parts.push(this.#splitSplitter(record, id, index - NEXT));
            }
            parts.push(child);
        });
        ReconcileChildren(record.element, parts);
        this.#applySplitSizes(record, split);
        return record.element;
    }

    #buildSplit(id)
    {
        const element = CreateElement(TAGS.block, CLASSES.split);
        element.setAttribute(ATTRIBUTES.node, id);
        return { element, children: [] };
    }

    #applySplitSizes(record, split)
    {
        record.children.forEach((child, index) =>
        {
            child.style.flex = `${split.sizes[index]} ${NEXT} ${FIRST}${PERCENT_UNIT}`;
        });
    }

    #splitSplitter(record, id, index)
    {
        const splitter = CreateElement(
            TAGS.block,
            CLASSES.splitter,
            `${CLASSES.splitterPrefix}${this.layout.nodes[id].direction}`,
        );
        splitter.addEventListener(EVENTS.pointerDown, (event) =>
        {
            this.#dragSplit(event, record, id, index);
        });
        return splitter;
    }

    #dragSplit(event, record, id, index)
    {
        const split = this.layout.nodes[id];
        const isRow = split.direction === DIRECTIONS.row;
        const box = record.element.getBoundingClientRect();
        const total = isRow
            ? box.width
            : box.height;
        if (!total)
        {
            return;
        }
        event.preventDefault?.();
        const startSizes = [...split.sizes];
        const origin = isRow
            ? event.clientX
            : event.clientY;
        const apply = (sizes) =>
        {
            this.layout.Resize(id, sizes);
            this.#applySplitSizes(record, split);
        };
        BeginPointerDrag({
            event,
            thresholdPx: SPLITTERS.thresholdPx,
            onMove: (point) =>
            {
                const position = isRow
                    ? point.x
                    : point.y;
                apply(this.#movedSizes(startSizes, index, (position - origin) / total));
            },
            onCommit: () => this.handlers.onChange?.(),
            onCancel: () => apply(startSizes),
        });
    }

    // Moves the border between two neighbours by `fraction` of the split, keeping both a minimum.
    #movedSizes(startSizes, index, fraction)
    {
        const combined = startSizes[index] + startSizes[index + NEXT];
        const minimum = SPLITTERS.minFraction;
        const first = Math.min(Math.max(startSizes[index] + fraction, minimum), combined - minimum);
        const sizes = [...startSizes];
        sizes[index] = first;
        sizes[index + NEXT] = combined - first;
        return sizes;
    }

    #dragZone(event, zone)
    {
        const drag = ZONE_DRAG[zone];
        const startSize = this.layout.zoneSizes[zone];
        const origin = drag.axis === AXIS_X
            ? event.clientX
            : event.clientY;
        event.preventDefault?.();
        BeginPointerDrag({
            event,
            thresholdPx: SPLITTERS.thresholdPx,
            onMove: (point) =>
            {
                const position = drag.axis === AXIS_X
                    ? point.x
                    : point.y;
                this.layout.SetZoneSize(zone, startSize + drag.sign * (position - origin));
                this.#applyZoneSize(zone);
            },
            onCommit: () => this.handlers.onChange?.(),
            onCancel: () =>
            {
                this.layout.SetZoneSize(zone, startSize);
                this.#applyZoneSize(zone);
            },
        });
    }

    #renderEdges()
    {
        for (const zone of SIDE_ZONES)
        {
            const element = this.edgeElements[zone];
            const paneIds = this.layout.autoHide[zone]
                ? panesInZone(this.layout, zone)
                : [];
            setHidden(element, paneIds.length === FIRST);
            element.replaceChildren(...paneIds.map((id) => this.#edgeTab(zone, id)));
        }
    }

    #edgeTab(zone, paneId)
    {
        const pane = this.panes.get(paneId);
        const tab = CreateElement(TAGS.button, CLASSES.edgeTab);
        tab.textContent = pane.Title;
        tab.title = this.text(DOM.edgeTip, { title: pane.Title });
        tab.setAttribute(ATTRIBUTES.pane, paneId);
        tab.classList.toggle(CLASSES.active, this.flyout?.PaneId === paneId);
        tab.addEventListener(EVENTS.click, () => this.handlers.onEdgeClick?.(zone, paneId));
        return tab;
    }

    // A pane in no group stays in the page, hidden, so Studio can still find its elements.
    #parkUnplaced(placed)
    {
        const parked = [...this.panes.values()].filter((pane) => !placed.has(pane.Id));
        ReconcileChildren(this.parking, parked.map((pane) => pane.Element));
        parked.forEach((pane) =>
        {
            pane.SetShown(false);
            pane.SetActive(false);
        });
    }

    #pruneRecords()
    {
        for (const id of [...this.records.keys()])
        {
            if (!this.layout.nodes[id])
            {
                this.records.delete(id);
            }
        }
    }
}
