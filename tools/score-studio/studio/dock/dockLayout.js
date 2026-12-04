// The dock workspace's layout model: tab groups and splits in zones, floats, hidden panes, and
// every move. Pure data, no DOM and no storage; the renderer draws what this holds.
import workspace from './dockWorkspace.json' with { type: 'json' };
import {
    ResolveExtends,
    ResolvePane,
} from './dockConfig.js';

const ZONES = workspace.zones;
const SIDE_ZONES = workspace.sideZones;
const NODE_KINDS = workspace.nodeKinds;
const NODE_ID_PREFIXES = workspace.nodeIdPrefixes;
const SIDES = workspace.sides;
const TARGET_KINDS = workspace.targetKinds;
const ZONE_SIZES = workspace.zoneSizes;
const FLOAT_RECT = workspace.floatRect;
const NONE = 0;
const ONE = 1;
const PAIR = 2;
const DIRECTIONS = Object.values(workspace.directions);
const NODE_NUMBER_PATTERN = /(\d+)$/;

function clamp(value, minimum, maximum)
{
    return Math.min(Math.max(value, minimum), maximum);
}

function evenSizes(count)
{
    return Array.from({ length: count }, () => ONE / count);
}

function isPlainObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stringList(value)
{
    return Array.isArray(value)
        ? value.filter((item) => typeof item === 'string')
        : [];
}

function isUsableSizes(sizes, count)
{
    const allPositive = Array.isArray(sizes)
        && sizes.every((size) => Number.isFinite(size) && size > NONE);
    return allPositive && sizes.length === count;
}

class DockNode
{
    constructor(id)
    {
        this.id = id;
    }

    Contains(id)
    {
        return this.id === id;
    }
}

// A node with children; Contains answers for direct children only.
class ContainerNode extends DockNode
{
    constructor(id, children = [])
    {
        super(id);
        this.children = [...children];
    }

    Contains(id)
    {
        return this.children.includes(id);
    }

    Insert(child, index = this.children.length)
    {
        const position = clamp(index, NONE, this.children.length);
        this.children.splice(position, NONE, child);
    }

    Remove(child)
    {
        const index = this.children.indexOf(child);
        if (index < NONE)
        {
            return false;
        }
        this.children.splice(index, ONE);
        return true;
    }
}

// Panes as tabs; a newly inserted pane becomes the active one.
class TabGroup extends ContainerNode
{
    constructor(id, children = [], active = null)
    {
        super(id, children);
        this.active = children.includes(active)
            ? active
            : children[NONE] ?? null;
    }

    static FromJSON(id, json)
    {
        return new TabGroup(id, stringList(json.children), json.active);
    }

    Insert(child, index)
    {
        super.Insert(child, index);
        this.active = child;
    }

    Remove(child)
    {
        const index = this.children.indexOf(child);
        const removed = super.Remove(child);
        if (removed && this.active === child)
        {
            this.active = this.children[Math.max(index - ONE, NONE)] ?? null;
        }
        return removed;
    }

    FixActive()
    {
        if (!this.children.includes(this.active))
        {
            this.active = this.children[NONE] ?? null;
        }
    }

    ToJSON()
    {
        return {
            kind: NODE_KINDS.tabs,
            children: [...this.children],
            active: this.active,
        };
    }
}

// Child nodes side by side; sizes are fractions that sum to 1.
class Split extends ContainerNode
{
    constructor(id, direction, children = [], sizes = null)
    {
        super(id, children);
        this.direction = direction;
        this.sizes = sizes ?? evenSizes(children.length);
        this.NormalizeSizes();
    }

    static FromJSON(id, json)
    {
        const direction = DIRECTIONS.includes(json.direction)
            ? json.direction
            : workspace.directions.row;
        return new Split(id, direction, stringList(json.children), json.sizes);
    }

    Insert(child, index)
    {
        const position = clamp(index ?? this.children.length, NONE, this.children.length);
        super.Insert(child, position);
        const share = ONE / this.children.length;
        const shrunk = this.sizes.map((size) => size * (ONE - share));
        shrunk.splice(position, NONE, share);
        this.sizes = shrunk;
    }

    Remove(child)
    {
        const index = this.children.indexOf(child);
        const removed = super.Remove(child);
        if (removed)
        {
            this.sizes.splice(index, ONE);
            this.NormalizeSizes();
        }
        return removed;
    }

    // Keeps the children the test accepts, with their sizes, and renormalises.
    RetainChildren(accepts)
    {
        const hadSizes = isUsableSizes(this.sizes, this.children.length);
        const kept = this.children.map((child) => accepts(child));
        const sizes = hadSizes
            ? this.sizes.filter((size, index) => kept[index])
            : null;
        this.children = this.children.filter((child, index) => kept[index]);
        this.sizes = sizes ?? evenSizes(this.children.length);
        this.NormalizeSizes();
    }

    NormalizeSizes()
    {
        const count = this.children.length;
        if (!isUsableSizes(this.sizes, count))
        {
            this.sizes = evenSizes(count);
            return;
        }
        const total = this.sizes.reduce((sum, size) => sum + size, NONE);
        this.sizes = this.sizes.map((size) => size / total);
    }

    ToJSON()
    {
        return {
            kind: NODE_KINDS.split,
            direction: this.direction,
            children: [...this.children],
            sizes: [...this.sizes],
        };
    }
}

const NODE_CLASSES = Object.freeze(
    {
        [NODE_KINDS.tabs]: TabGroup,
        [NODE_KINDS.split]: Split,
    },
);

// A node of an unknown kind comes back null so one bad node never spoils a saved layout.
function deserializeNode(id, json)
{
    const NodeClass = isPlainObject(json)
        ? NODE_CLASSES[json.kind]
        : null;
    return NodeClass?.FromJSON(id, json) ?? null;
}

function assertSideZone(zone)
{
    if (!SIDE_ZONES.includes(zone))
    {
        throw new Error(`Dock layout: "${zone}" is not a side zone`);
    }
}

function isNumberedIndex(value)
{
    return Number.isInteger(value) && value >= NONE;
}

export class DockLayout
{
    #registry;
    #nextNumber = ONE;
    #targets;

    constructor(registry)
    {
        this.#registry = registry;
        this.version = workspace.version;
        this.nodes = {};
        this.zones = {
            [ZONES.left]: [],
            [ZONES.right]: [],
            [ZONES.bottom]: [],
            [ZONES.center]: null,
        };
        this.floats = {};
        this.zoneSizes = {};
        this.autoHide = {};
        this.hidden = {};
        this.#targets = this.#createTargets();
    }

    // Adds missing registry panes to their home zone and drops unknown pane ids.
    static FromJSON(json, registry)
    {
        const layout = new DockLayout(registry);
        const state = structuredClone(isPlainObject(json) ? json : {});
        layout.#loadNodes(state);
        layout.#loadZones(state);
        layout.#loadSettings(state);
        layout.#claimTree();
        layout.#pruneUnknownPanes();
        layout.Normalize();
        layout.#seedCounter();
        layout.#placeMissingPanes();
        layout.Normalize();
        return layout;
    }

    // Resolves the named layout's extends chain, then applies its hide and open lists.
    static FromConfig(layoutsConfig, name, registry)
    {
        const { hide = [], open = [], ...state } = ResolveExtends(layoutsConfig.layouts, name);
        const layout = DockLayout.FromJSON(state, registry);
        for (const paneId of hide)
        {
            layout.Hide(paneId);
        }
        for (const paneId of open)
        {
            layout.Show(paneId);
            layout.Activate(paneId);
        }
        return layout;
    }

    ToJSON()
    {
        const nodes = {};
        for (const [id, node] of Object.entries(this.nodes))
        {
            nodes[id] = node.ToJSON();
        }
        return structuredClone(
            {
                version: this.version,
                zones: this.zones,
                nodes,
                floats: this.floats,
                zoneSizes: this.zoneSizes,
                autoHide: this.autoHide,
                hidden: this.hidden,
            },
        );
    }

    FindGroup(paneId)
    {
        const groups = Object.values(this.nodes).filter((node) => node instanceof TabGroup);
        return groups.find((group) => group.Contains(paneId)) ?? null;
    }

    IsHidden(paneId)
    {
        return Object.hasOwn(this.hidden, paneId);
    }

    // The zone a node sits in (a float is its own zone name), or null when it is nowhere.
    ZoneOf(nodeId)
    {
        let current = nodeId;
        let parent = this.#parentSplit(current);
        while (parent)
        {
            current = parent.id;
            parent = this.#parentSplit(current);
        }
        if (Object.hasOwn(this.floats, current))
        {
            return ZONES.float;
        }
        if (this.zones[ZONES.center] === current)
        {
            return ZONES.center;
        }
        return SIDE_ZONES.find((zone) => this.zones[zone].includes(current)) ?? null;
    }

    // Returns false when the move changed nothing.
    Move(paneId, target)
    {
        const handler = this.#targets[target?.kind];
        if (!handler)
        {
            throw new Error(`Dock layout: unknown move target "${target?.kind}"`);
        }
        const group = this.FindGroup(paneId);
        if (!group && !this.IsHidden(paneId))
        {
            throw new Error(`Dock layout: unknown pane "${paneId}"`);
        }
        handler.validate?.(target);
        if (handler.isNoOp(group, target, paneId))
        {
            return false;
        }
        if (handler.update?.(group, target))
        {
            return true;
        }
        this.#detach(paneId, group);
        handler.move(paneId, target);
        this.Normalize();
        return true;
    }

    Hide(paneId)
    {
        const group = this.FindGroup(paneId);
        if (!group)
        {
            return false;
        }
        this.hidden[paneId] = {
            zone: this.ZoneOf(group.id),
            node: group.id,
        };
        group.Remove(paneId);
        this.Normalize();
        return true;
    }

    // Back to its old group if that exists, else a group in its old zone, else its home zone.
    Show(paneId)
    {
        const remembered = this.hidden[paneId];
        if (!remembered)
        {
            return false;
        }
        delete this.hidden[paneId];
        const group = this.nodes[remembered.node];
        if (group instanceof TabGroup)
        {
            group.Insert(paneId);
        }
        else
        {
            this.#placeInZone(paneId, this.#rememberedZone(remembered) ?? this.#homeZone(paneId));
        }
        this.Normalize();
        return true;
    }

    SetAutoHide(zone, on)
    {
        assertSideZone(zone);
        this.autoHide[zone] = Boolean(on);
    }

    Activate(paneId)
    {
        const group = this.FindGroup(paneId);
        if (!group)
        {
            return false;
        }
        group.active = paneId;
        return true;
    }

    Resize(nodeId, sizes)
    {
        const node = this.nodes[nodeId];
        if (!(node instanceof Split))
        {
            throw new Error(`Dock layout: "${nodeId}" is not a split`);
        }
        if (!isUsableSizes(sizes, node.children.length))
        {
            throw new Error(`Dock layout: bad sizes for split "${nodeId}"`);
        }
        node.sizes = [...sizes];
        node.NormalizeSizes();
    }

    // Returns the size kept after clamping to the zone's limits.
    SetZoneSize(zone, pixels)
    {
        assertSideZone(zone);
        if (!Number.isFinite(pixels))
        {
            throw new Error(`Dock layout: bad size for zone "${zone}"`);
        }
        const limits = ZONE_SIZES[zone];
        this.zoneSizes[zone] = clamp(pixels, limits.min, limits.max);
        return this.zoneSizes[zone];
    }

    // Drops empty containers, replaces one-child splits by the child, renormalises sizes.
    Normalize()
    {
        this.#dropDanglingReferences();
        while (this.#collapseOnce())
        {
            this.#dropDanglingReferences();
        }
        this.#dropOrphans();
        for (const node of Object.values(this.nodes))
        {
            node.FixActive?.();
            node.NormalizeSizes?.();
        }
    }

    #createTargets()
    {
        return {
            [TARGET_KINDS.zone]: {
                validate: (target) => this.#validateZoneTarget(target),
                isNoOp: (group, target) => this.#isZoneNoOp(group, target),
                move: (paneId, target) => this.#moveToZone(paneId, target),
            },
            [TARGET_KINDS.tab]: {
                validate: (target) => this.#validateTabTarget(target),
                isNoOp: (group, target, paneId) => this.#isTabNoOp(group, target, paneId),
                move: (paneId, target) => this.#moveToTab(paneId, target),
            },
            [TARGET_KINDS.split]: {
                validate: (target) => this.#validateSplitTarget(target),
                isNoOp: (group, target) => this.#isSplitNoOp(group, target),
                move: (paneId, target) => this.#moveToSplit(paneId, target),
            },
            [TARGET_KINDS.float]: {
                isNoOp: () => false,
                update: (group, target) => this.#moveFloat(group, target),
                move: (paneId, target) => this.#moveToFloat(paneId, target),
            },
        };
    }

    #validateZoneTarget(target)
    {
        if (target.zone !== ZONES.center)
        {
            assertSideZone(target.zone);
        }
    }

    #validateTabTarget(target)
    {
        if (!(this.nodes[target.node] instanceof TabGroup))
        {
            throw new Error(`Dock layout: "${target.node}" is not a tab group`);
        }
    }

    #validateSplitTarget(target)
    {
        if (!SIDES[target.side] || !this.nodes[target.node])
        {
            throw new Error(`Dock layout: bad split target "${target.node}" "${target.side}"`);
        }
    }

    // In its own group a pane only moves when an index would put it somewhere else.
    #isTabNoOp(group, target, paneId)
    {
        if (group?.id !== target.node)
        {
            return false;
        }
        if (!isNumberedIndex(target.index))
        {
            return true;
        }
        const last = group.children.length - ONE;
        return clamp(target.index, NONE, last) === group.children.indexOf(paneId);
    }

    #isSplitNoOp(group, target)
    {
        return group?.id === target.node && group.children.length === ONE;
    }

    #isZoneNoOp(group, target)
    {
        if (!group)
        {
            return false;
        }
        if (target.zone === ZONES.center || !isNumberedIndex(target.index))
        {
            return this.#firstGroupInZone(target.zone) === group;
        }
        const stack = this.zones[target.zone] ?? [];
        const position = stack.indexOf(group.id);
        const isSole = group.children.length === ONE;
        return isSole && position >= NONE
            && (target.index === position || target.index === position + ONE);
    }

    // A pane alone in its float only moves the window.
    #moveFloat(group, target)
    {
        const isSoleFloat = group
            && group.children.length === ONE
            && Object.hasOwn(this.floats, group.id);
        if (!isSoleFloat)
        {
            return false;
        }
        this.floats[group.id] = {
            ...this.floats[group.id],
            ...target.rect,
        };
        return true;
    }

    #detach(paneId, group)
    {
        if (!group)
        {
            delete this.hidden[paneId];
            return;
        }
        group.Remove(paneId);
    }

    #moveToZone(paneId, target)
    {
        const { zone, index } = target;
        if (zone === ZONES.center || !isNumberedIndex(index))
        {
            this.#placeInZone(paneId, zone);
            return;
        }
        const group = this.#createGroup([paneId]);
        this.#addRoot(zone, group.id, index);
    }

    #moveToTab(paneId, target)
    {
        this.nodes[target.node].Insert(paneId, target.index);
    }

    #moveToSplit(paneId, target)
    {
        const side = SIDES[target.side];
        const group = this.#createGroup([paneId]);
        const parent = this.#parentSplit(target.node);
        if (parent?.direction === side.direction)
        {
            this.#insertBeside(parent, target.node, group.id, side.after);
            return;
        }
        this.#wrapInSplit(target.node, group.id, side);
    }

    // The target's slot is shared evenly between it and the new child.
    #insertBeside(parent, nodeId, newId, after)
    {
        const index = parent.children.indexOf(nodeId);
        const share = parent.sizes[index] / PAIR;
        const sizes = [...parent.sizes];
        sizes.splice(index, ONE, share, share);
        parent.Insert(newId, after ? index + ONE : index);
        parent.sizes = sizes;
    }

    #wrapInSplit(nodeId, newId, side)
    {
        const id = this.#newId(NODE_KINDS.split);
        const children = side.after
            ? [nodeId, newId]
            : [newId, nodeId];
        const split = new Split(id, side.direction, children, evenSizes(PAIR));
        this.#replaceNode(nodeId, id);
        this.nodes[id] = split;
    }

    #moveToFloat(paneId, target)
    {
        const group = this.#createGroup([paneId]);
        this.floats[group.id] = {
            ...FLOAT_RECT,
            ...target.rect,
        };
    }

    #createGroup(paneIds)
    {
        const group = new TabGroup(this.#newId(NODE_KINDS.tabs), paneIds);
        this.nodes[group.id] = group;
        return group;
    }

    #newId(kind)
    {
        let id = `${NODE_ID_PREFIXES[kind]}${this.#nextNumber}`;
        while (this.#isIdTaken(id))
        {
            this.#nextNumber += ONE;
            id = `${NODE_ID_PREFIXES[kind]}${this.#nextNumber}`;
        }
        this.#nextNumber += ONE;
        return id;
    }

    #isIdTaken(id)
    {
        const remembered = Object.values(this.hidden).some((entry) => entry.node === id);
        return Object.hasOwn(this.nodes, id) || remembered;
    }

    // Starts past every id in use, including ones a hidden pane remembers.
    #seedCounter()
    {
        const ids = [
            ...Object.keys(this.nodes),
            ...Object.values(this.hidden).map((entry) => entry.node),
        ];
        const numbers = ids.map((id) => Number(NODE_NUMBER_PATTERN.exec(id)?.[ONE] ?? NONE));
        this.#nextNumber = Math.max(NONE, ...numbers) + ONE;
    }

    #rememberedZone(remembered)
    {
        const isZone = remembered.zone !== ZONES.float
            && Object.values(ZONES).includes(remembered.zone);
        return isZone
            ? remembered.zone
            : null;
    }

    #homeZone(paneId)
    {
        const home = ResolvePane(this.#registry, paneId).home;
        const isZone = home !== ZONES.float && Object.values(ZONES).includes(home);
        return isZone
            ? home
            : workspace.fallbackHomeZone;
    }

    #rootIds(zone)
    {
        const root = this.zones[zone];
        if (zone === ZONES.center)
        {
            return root
                ? [root]
                : [];
        }
        return root;
    }

    #firstGroupInZone(zone)
    {
        for (const rootId of this.#rootIds(zone) ?? [])
        {
            const group = this.#firstGroupUnder(rootId);
            if (group)
            {
                return group;
            }
        }
        return null;
    }

    #firstGroupUnder(nodeId)
    {
        const node = this.nodes[nodeId];
        if (node instanceof TabGroup)
        {
            return node;
        }
        for (const childId of node?.children ?? [])
        {
            const group = this.#firstGroupUnder(childId);
            if (group)
            {
                return group;
            }
        }
        return null;
    }

    // Joins the zone's first tab group, or opens a group when the zone is empty.
    #placeInZone(paneId, zone)
    {
        const group = this.#firstGroupInZone(zone);
        if (group)
        {
            group.Insert(paneId);
            return;
        }
        const created = this.#createGroup([paneId]);
        this.#addRoot(zone, created.id);
    }

    #addRoot(zone, nodeId, index)
    {
        if (zone === ZONES.center)
        {
            this.zones[zone] = nodeId;
            return;
        }
        const stack = this.zones[zone];
        const position = clamp(index ?? stack.length, NONE, stack.length);
        stack.splice(position, NONE, nodeId);
    }

    #parentSplit(nodeId)
    {
        const splits = Object.values(this.nodes).filter((node) => node instanceof Split);
        return splits.find((split) => split.Contains(nodeId)) ?? null;
    }

    // Puts newId where oldId was, or removes the place when newId is null.
    #replaceNode(oldId, newId)
    {
        const parent = this.#parentSplit(oldId);
        if (parent)
        {
            this.#replaceChild(parent, oldId, newId);
            return;
        }
        this.#replaceRoot(oldId, newId);
    }

    #replaceChild(parent, oldId, newId)
    {
        const index = parent.children.indexOf(oldId);
        if (newId === null)
        {
            parent.Remove(oldId);
            return;
        }
        parent.children[index] = newId;
    }

    #replaceRoot(oldId, newId)
    {
        if (Object.hasOwn(this.floats, oldId))
        {
            const rect = this.floats[oldId];
            delete this.floats[oldId];
            if (newId !== null)
            {
                this.floats[newId] = rect;
            }
            return;
        }
        if (this.zones[ZONES.center] === oldId)
        {
            this.zones[ZONES.center] = newId;
            return;
        }
        for (const zone of SIDE_ZONES)
        {
            this.#replaceInStack(this.zones[zone], oldId, newId);
        }
    }

    #replaceInStack(stack, oldId, newId)
    {
        const index = stack.indexOf(oldId);
        if (index < NONE)
        {
            return;
        }
        if (newId === null)
        {
            stack.splice(index, ONE);
            return;
        }
        stack[index] = newId;
    }

    // One structural fix per call so a mutation never runs under an open iteration.
    #collapseOnce()
    {
        for (const [id, node] of Object.entries(this.nodes))
        {
            const isEmpty = node.children.length === NONE;
            const isLoneSplit = node instanceof Split && node.children.length === ONE;
            if (isEmpty)
            {
                return this.#removeNode(id, null);
            }
            if (isLoneSplit)
            {
                return this.#removeNode(id, node.children[NONE]);
            }
            if (node instanceof Split && this.#flattenIntoParent(node))
            {
                return true;
            }
        }
        return false;
    }

    // A split inside a split of the same direction gives its children to the parent.
    #flattenIntoParent(split)
    {
        const parent = this.#parentSplit(split.id);
        if (parent?.direction !== split.direction)
        {
            return false;
        }
        parent.NormalizeSizes();
        split.NormalizeSizes();
        const index = parent.children.indexOf(split.id);
        const slot = parent.sizes[index];
        parent.children.splice(index, ONE, ...split.children);
        parent.sizes.splice(index, ONE, ...split.sizes.map((size) => size * slot));
        delete this.nodes[split.id];
        return true;
    }

    #removeNode(id, replacementId)
    {
        this.#replaceNode(id, replacementId);
        delete this.nodes[id];
        return true;
    }

    #dropDanglingReferences()
    {
        const exists = (id) => Object.hasOwn(this.nodes, id);
        for (const node of Object.values(this.nodes))
        {
            if (node instanceof Split)
            {
                node.children.filter((id) => !exists(id)).forEach((id) => node.Remove(id));
            }
        }
        for (const zone of SIDE_ZONES)
        {
            this.zones[zone] = this.zones[zone].filter(exists);
        }
        if (!exists(this.zones[ZONES.center]))
        {
            this.zones[ZONES.center] = null;
        }
        for (const id of Object.keys(this.floats).filter((key) => !exists(key)))
        {
            delete this.floats[id];
        }
    }

    #reachableIds()
    {
        const reachable = new Set();
        const visit = (id) =>
        {
            if (reachable.has(id) || !this.nodes[id])
            {
                return;
            }
            reachable.add(id);
            if (this.nodes[id] instanceof Split)
            {
                this.nodes[id].children.forEach(visit);
            }
        };
        const roots = [
            ...this.#rootIds(ZONES.center),
            ...SIDE_ZONES.flatMap((zone) => this.zones[zone]),
            ...Object.keys(this.floats),
        ];
        roots.forEach(visit);
        return reachable;
    }

    #dropOrphans()
    {
        const reachable = this.#reachableIds();
        for (const id of Object.keys(this.nodes))
        {
            if (!reachable.has(id))
            {
                delete this.nodes[id];
            }
        }
    }

    #isKnownPane(paneId)
    {
        return Object.hasOwn(this.#registry.panes, paneId);
    }

    #loadNodes(state)
    {
        const nodesJson = isPlainObject(state.nodes)
            ? state.nodes
            : {};
        for (const [id, nodeJson] of Object.entries(nodesJson))
        {
            const node = deserializeNode(id, nodeJson);
            if (node)
            {
                this.nodes[id] = node;
            }
        }
    }

    #loadZones(state)
    {
        const zonesJson = isPlainObject(state.zones)
            ? state.zones
            : {};
        for (const zone of SIDE_ZONES)
        {
            this.zones[zone] = stringList(zonesJson[zone]);
        }
        const center = zonesJson[ZONES.center];
        this.zones[ZONES.center] = typeof center === 'string'
            ? center
            : null;
        this.floats = isPlainObject(state.floats)
            ? { ...state.floats }
            : {};
    }

    #loadSettings(state)
    {
        this.version = state.version ?? workspace.version;
        for (const zone of SIDE_ZONES)
        {
            const limits = ZONE_SIZES[zone];
            const size = state.zoneSizes?.[zone] ?? limits.default;
            this.zoneSizes[zone] = clamp(size, limits.min, limits.max);
            this.autoHide[zone] = Boolean(state.autoHide?.[zone]);
        }
        const hiddenJson = isPlainObject(state.hidden)
            ? state.hidden
            : {};
        for (const [paneId, remembered] of Object.entries(hiddenJson))
        {
            if (this.#isKnownPane(paneId) && isPlainObject(remembered))
            {
                this.hidden[paneId] = { ...remembered };
            }
        }
    }

    // Gives every node exactly one place: later claims, cycles and self-references are cut.
    #claimTree()
    {
        const claimed = new Set();
        const claim = (id) =>
        {
            if (!this.nodes[id] || claimed.has(id))
            {
                return false;
            }
            claimed.add(id);
            this.nodes[id].RetainChildren?.(claim);
            return true;
        };
        for (const zone of SIDE_ZONES)
        {
            this.zones[zone] = this.zones[zone].filter(claim);
        }
        if (!claim(this.zones[ZONES.center]))
        {
            this.zones[ZONES.center] = null;
        }
        for (const id of Object.keys(this.floats).filter((key) => !claim(key)))
        {
            delete this.floats[id];
        }
        for (const id of Object.keys(this.nodes).filter((key) => !claimed.has(key)))
        {
            delete this.nodes[id];
        }
    }

    // Keeps each known pane in one group only, and only split children that exist.
    #pruneUnknownPanes()
    {
        const seen = new Set(Object.keys(this.hidden));
        for (const node of Object.values(this.nodes))
        {
            if (node instanceof TabGroup)
            {
                node.children = node.children.filter((id) => this.#claimPane(id, seen));
            }
        }
    }

    #claimPane(paneId, seen)
    {
        if (!this.#isKnownPane(paneId) || seen.has(paneId))
        {
            return false;
        }
        seen.add(paneId);
        return true;
    }

    #placeMissingPanes()
    {
        for (const paneId of Object.keys(this.#registry.panes))
        {
            if (!this.FindGroup(paneId) && !this.IsHidden(paneId))
            {
                this.#placeInZone(paneId, this.#homeZone(paneId));
            }
        }
    }
}
