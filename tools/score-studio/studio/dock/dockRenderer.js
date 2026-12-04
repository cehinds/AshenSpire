// Draws a DockLayout into a workspace element: zones, tab groups with strips, splits with
// splitters, and edge strips for auto hide zones. Elements are made once and reconciled, so a
// pane's live DOM is only moved when its place really changes.
import workspace from './dockWorkspace.json' with { type: 'json' };
import { Split } from './dockNodes.js';
import {
    CreateElement,
    PlainRect,
    ReconcileChildren,
} from './dockDom.js';
import { FloatLayer } from './dockFloatWindows.js';
import { RenderGroup } from './dockGroupView.js';
import {
    ApplyZoneSize,
    DragZone,
    RenderSplit,
} from './dockSplitView.js';
import {
    GroupIdsUnder,
    PanesInZone,
    RootIds,
} from './dockTree.js';

const DOM = workspace.dom;
const { classes: CLASSES, attributes: ATTRIBUTES, tags: TAGS, events: EVENTS } = DOM;
const ZONES = workspace.zones;
const SIDE_ZONES = workspace.sideZones;
const NO_SHARE = '';
const FIRST = 0;
const NOT_FLOATING = null;

function setHidden(element, hidden)
{
    element.classList.toggle(CLASSES.hidden, hidden);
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
            nodeElement: (id, placed) => this.NodeElement(id, placed),
        });
        this.records = new Map();
        this.zoneElements = {};
        this.splitterElements = {};
        this.edgeElements = {};
        this.Root = this.#buildRoot();
        for (const [name, value] of Object.entries(DOM.cssVariables))
        {
            this.Root.style.setProperty(name, value);
        }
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
            zones[zone] = PlainRect(element);
        }
        const docked = Object.keys(this.zoneElements)
            .flatMap((zone) => RootIds(this.layout, zone))
            .flatMap((id) => GroupIdsUnder(this.layout, id))
            .map((id) => this.#groupGeometry(id, NOT_FLOATING));
        // Windows are drawn in key order, so a later one is on top of an earlier one.
        const floating = Object.keys(this.layout.floats)
            .flatMap((floatId, order) => GroupIdsUnder(this.layout, floatId)
                .map((id) => this.#groupGeometry(id, order)));
        return {
            workspace: PlainRect(this.Root),
            zones,
            zoneSizes: { ...this.layout.zoneSizes },
            groups: [...docked, ...floating],
        };
    }

    #groupGeometry(id, floatOrder)
    {
        return {
            id,
            rect: PlainRect(this.records.get(id).element),
            floatOrder,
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
        element.addEventListener(EVENTS.pointerDown, (event) => DragZone(this, event, zone));
        this.splitterElements[zone] = element;
        return element;
    }

    #renderZone(zone, placed)
    {
        const element = this.zoneElements[zone];
        const roots = RootIds(this.layout, zone);
        ReconcileChildren(element, roots.map((id) => this.NodeElement(id, placed)));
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
        ApplyZoneSize(this, zone);
    }

    // A node's share of a split is set by its parent split after this; a node that left its
    // split must not keep the old share.
    NodeElement(id, placed)
    {
        const element = this.layout.nodes[id] instanceof Split
            ? RenderSplit(this, id, placed)
            : RenderGroup(this, id, placed);
        element.style.flex = NO_SHARE;
        return element;
    }

    /** The cached view record of a node; `build()` makes it on first use. */
    Record(id, build)
    {
        if (!this.records.has(id))
        {
            this.records.set(id, build());
        }
        return this.records.get(id);
    }

    #renderEdges()
    {
        for (const zone of SIDE_ZONES)
        {
            const element = this.edgeElements[zone];
            const paneIds = this.layout.autoHide[zone]
                ? PanesInZone(this.layout, zone)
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
