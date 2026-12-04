// The dock layout's node classes (tab groups and splits), their sizes and their JSON.
// Pure data, no DOM, no listeners.
import workspace from './dockWorkspace.json' with { type: 'json' };

const NODE_KINDS = workspace.nodeKinds;
const DIRECTIONS = Object.values(workspace.directions);

export const NONE = 0;
export const ONE = 1;
export const PAIR = 2;

export function Clamp(value, minimum, maximum)
{
    return Math.min(Math.max(value, minimum), maximum);
}

export function EvenSizes(count)
{
    return Array.from({ length: count }, () => ONE / count);
}

export function IsPlainObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const STRING_TYPE = 'string';

/** True for a string. */
export function IsText(value)
{
    return typeof value === STRING_TYPE;
}

export function StringList(value)
{
    return Array.isArray(value)
        ? value.filter((item) => typeof item === 'string')
        : [];
}

export function IsUsableSizes(sizes, count)
{
    const allPositive = Array.isArray(sizes)
        && sizes.every((size) => Number.isFinite(size) && size > NONE);
    return allPositive && sizes.length === count;
}

export function IsNumberedIndex(value)
{
    return Number.isInteger(value) && value >= NONE;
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
        const position = Clamp(index, NONE, this.children.length);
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
export class TabGroup extends ContainerNode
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
        return new TabGroup(id, StringList(json.children), json.active);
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
export class Split extends ContainerNode
{
    constructor(id, direction, children = [], sizes = null)
    {
        super(id, children);
        this.direction = direction;
        this.sizes = sizes ?? EvenSizes(children.length);
        this.NormalizeSizes();
    }

    static FromJSON(id, json)
    {
        const direction = DIRECTIONS.includes(json.direction)
            ? json.direction
            : workspace.directions.row;
        return new Split(id, direction, StringList(json.children), json.sizes);
    }

    Insert(child, index)
    {
        const position = Clamp(index ?? this.children.length, NONE, this.children.length);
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
        const hadSizes = IsUsableSizes(this.sizes, this.children.length);
        const kept = this.children.map((child) => accepts(child));
        const sizes = hadSizes
            ? this.sizes.filter((size, index) => kept[index])
            : null;
        this.children = this.children.filter((child, index) => kept[index]);
        this.sizes = sizes ?? EvenSizes(this.children.length);
        this.NormalizeSizes();
    }

    NormalizeSizes()
    {
        const count = this.children.length;
        if (!IsUsableSizes(this.sizes, count))
        {
            this.sizes = EvenSizes(count);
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
export function DeserializeNode(id, json)
{
    const NodeClass = IsPlainObject(json)
        ? NODE_CLASSES[json.kind]
        : null;
    return NodeClass?.FromJSON(id, json) ?? null;
}
