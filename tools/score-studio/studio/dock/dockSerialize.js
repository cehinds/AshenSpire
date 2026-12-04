// Reads a saved or configured layout into a DockLayout and writes it back: node shapes, a
// valid tree, known panes only, and any registry pane that is missing placed at home.
import workspace from './dockWorkspace.json' with { type: 'json' };
import {
    Clamp,
    DeserializeNode,
    IsPlainObject,
    NONE,
    ONE,
    StringList,
    TabGroup,
} from './dockNodes.js';
import { NormalizeLayout } from './dockNormalize.js';
import {
    IsValidSectionPane,
    RegistryWithSections,
} from './dockSectionPanes.js';
import {
    FindGroup,
    FirstGroupInZone,
    HomeZone,
    IsKnownPane,
    PlaceInZone,
    RememberedZone,
} from './dockTree.js';

const ZONES = workspace.zones;
const SIDE_ZONES = workspace.sideZones;
const ZONE_SIZES = workspace.zoneSizes;
const NODE_NUMBER_PATTERN = /(\d+)$/;

function objectOrEmpty(value)
{
    return IsPlainObject(value)
        ? value
        : {};
}

// Section panes are saved with the layout; each one joins the registry for this layout only.
function isMemory(entry)
{
    return IsPlainObject(entry)
        && typeof entry.zone === 'string'
        && typeof entry.node === 'string';
}

function loadRemembered(layout, state)
{
    layout.remembered = {};
    for (const [paneId, entry] of Object.entries(objectOrEmpty(state.remembered)))
    {
        if (isMemory(entry))
        {
            layout.remembered[paneId] = {
                zone: entry.zone,
                node: entry.node,
                index: Number.isInteger(entry.index)
                    ? entry.index
                    : undefined,
                wasFront: Boolean(entry.wasFront),
                wasHidden: Boolean(entry.wasHidden),
            };
        }
    }
}

function loadSectionPanes(layout, state)
{
    const saved = {};
    for (const [paneId, entry] of Object.entries(objectOrEmpty(state.sectionPanes)))
    {
        if (IsValidSectionPane(layout.registry, entry))
        {
            saved[paneId] = {
                host: entry.host,
                section: entry.section,
            };
        }
    }
    layout.sectionPanes = saved;
    layout.registry = RegistryWithSections(layout.registry, saved);
}

function loadNodes(layout, state)
{
    for (const [id, nodeJson] of Object.entries(objectOrEmpty(state.nodes)))
    {
        const node = DeserializeNode(id, nodeJson);
        if (node)
        {
            layout.nodes[id] = node;
        }
    }
}

function loadZones(layout, state)
{
    const zonesJson = objectOrEmpty(state.zones);
    for (const zone of SIDE_ZONES)
    {
        layout.zones[zone] = StringList(zonesJson[zone]);
    }
    const center = zonesJson[ZONES.center];
    layout.zones[ZONES.center] = typeof center === 'string'
        ? center
        : null;
    layout.floats = { ...objectOrEmpty(state.floats) };
}

function loadSettings(layout, state)
{
    layout.version = state.version ?? workspace.version;
    for (const zone of SIDE_ZONES)
    {
        const limits = ZONE_SIZES[zone];
        const size = state.zoneSizes?.[zone] ?? limits.default;
        layout.zoneSizes[zone] = Clamp(size, limits.min, limits.max);
        layout.autoHide[zone] = Boolean(state.autoHide?.[zone]);
    }
    for (const [paneId, remembered] of Object.entries(objectOrEmpty(state.hidden)))
    {
        if (IsKnownPane(layout, paneId) && IsPlainObject(remembered))
        {
            layout.hidden[paneId] = { ...remembered };
        }
    }
}

// Gives every node exactly one place: later claims, cycles and self-references are cut.
function claimTree(layout)
{
    const claimed = new Set();
    const claim = (id) =>
    {
        if (!layout.nodes[id] || claimed.has(id))
        {
            return false;
        }
        claimed.add(id);
        layout.nodes[id].RetainChildren?.(claim);
        return true;
    };
    for (const zone of SIDE_ZONES)
    {
        layout.zones[zone] = layout.zones[zone].filter(claim);
    }
    if (!claim(layout.zones[ZONES.center]))
    {
        layout.zones[ZONES.center] = null;
    }
    for (const id of Object.keys(layout.floats).filter((key) => !claim(key)))
    {
        delete layout.floats[id];
    }
    for (const id of Object.keys(layout.nodes).filter((key) => !claimed.has(key)))
    {
        delete layout.nodes[id];
    }
}

function claimPane(layout, paneId, seen)
{
    if (!IsKnownPane(layout, paneId) || seen.has(paneId))
    {
        return false;
    }
    seen.add(paneId);
    return true;
}

// Keeps each known pane in one group only.
function pruneUnknownPanes(layout)
{
    const seen = new Set(Object.keys(layout.hidden));
    for (const node of Object.values(layout.nodes))
    {
        if (node instanceof TabGroup)
        {
            node.children = node.children.filter((id) => claimPane(layout, id, seen));
        }
    }
}

// Starts past every id in use, including ones a hidden pane remembers.
function seedCounter(layout)
{
    const ids = [
        ...Object.keys(layout.nodes),
        ...Object.values(layout.hidden).map((entry) => entry.node),
        ...Object.values(layout.remembered).map((entry) => entry.node),
    ];
    const numbers = ids.map((id) => Number(NODE_NUMBER_PATTERN.exec(id)?.[ONE] ?? NONE));
    layout.nextNumber = Math.max(NONE, ...numbers) + ONE;
}

// A pane that left and returns goes back to its group, else its zone, else home. It only takes
// the front of its group when it was the front when it left.
function placeReturning(layout, paneId, memory)
{
    const group = layout.nodes[memory.node] instanceof TabGroup
        ? layout.nodes[memory.node]
        : null;
    const zone = RememberedZone(memory);
    const target = group ?? FirstGroupInZone(layout, zone);
    const front = target?.active ?? null;
    if (group)
    {
        group.Insert(paneId, memory.index);
    }
    else
    {
        PlaceInZone(layout, paneId, zone ?? HomeZone(layout, paneId));
    }
    if (target && !memory.wasFront && target.Contains(front))
    {
        target.active = front;
    }
}

function placeMissingPanes(layout)
{
    for (const paneId of Object.keys(layout.registry.panes))
    {
        const isPlaced = FindGroup(layout, paneId) || Object.hasOwn(layout.hidden, paneId);
        if (isPlaced)
        {
            continue;
        }
        const memory = layout.remembered[paneId];
        delete layout.remembered[paneId];
        if (memory?.wasHidden)
        {
            layout.hidden[paneId] = {
                zone: memory.zone,
                node: memory.node,
            };
            continue;
        }
        if (memory)
        {
            placeReturning(layout, paneId, memory);
            continue;
        }
        PlaceInZone(layout, paneId, HomeZone(layout, paneId));
    }
}

// Fills an empty layout from saved JSON; a corrupt save never throws.
export function LoadLayout(layout, json)
{
    const state = structuredClone(IsPlainObject(json) ? json : {});
    loadSectionPanes(layout, state);
    loadRemembered(layout, state);
    loadNodes(layout, state);
    loadZones(layout, state);
    loadSettings(layout, state);
    claimTree(layout);
    pruneUnknownPanes(layout);
    NormalizeLayout(layout);
    seedCounter(layout);
    placeMissingPanes(layout);
    NormalizeLayout(layout);
}

export function LayoutToJSON(layout)
{
    const nodes = {};
    for (const [id, node] of Object.entries(layout.nodes))
    {
        nodes[id] = node.ToJSON();
    }
    return structuredClone(
        {
            version: layout.version,
            zones: layout.zones,
            nodes,
            floats: layout.floats,
            zoneSizes: layout.zoneSizes,
            autoHide: layout.autoHide,
            hidden: layout.hidden,
            sectionPanes: layout.sectionPanes,
            remembered: layout.remembered,
        },
    );
}
