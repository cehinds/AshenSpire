// Checks that panels read from a file or from storage are safe to normalise and draw: the right
// shape, no cycles, every container present. Pure; one validator for both.
import { ConformPanels } from './panelsLayoutShape.js';
import { NormalizeLayout } from './panelsNormalize.js';
import {
    IsDockStack,
    IsSplit,
    IsTabGroup,
} from './panelsQueries.js';
import {
    ClonePlain,
    LayoutConfig,
    ONE,
    ZERO,
} from './panelsShared.js';

const { library } = LayoutConfig;
const LAST = -1;
const OPEN = 'open';
const DONE = 'done';

function isPlainObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isStringList(value)
{
    return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function hasSafeKeys(map)
{
    return Object.keys(map).every((key) => !library.unsafeKeys.includes(key));
}

function isSafeMap(map)
{
    return isPlainObject(map)
        && hasSafeKeys(map)
        && Object.values(map).every(isStringList);
}

function hasSharedChild(tree)
{
    const seen = new Set();
    return Object.values(tree).some((children) => children.some((child) =>
    {
        const repeated = seen.has(child);
        seen.add(child);
        return repeated;
    }));
}

// Walks with a stack, so a deep tree cannot overflow it; a node met again while open is a cycle.
function hasCycle(tree)
{
    const state = new Map();
    return Object.keys(tree).some((root) => walkFrom(root, tree, state));
}

function walkFrom(root, tree, state)
{
    const stack = [{ node: root, next: ZERO }];
    while (stack.length > ZERO)
    {
        const top = stack.at(LAST);
        const children = Object.hasOwn(tree, top.node)
            ? tree[top.node]
            : [];
        if (top.next === ZERO)
        {
            if (state.get(top.node) === DONE)
            {
                stack.pop();
                continue;
            }
            state.set(top.node, OPEN);
        }
        if (top.next >= children.length)
        {
            state.set(top.node, DONE);
            stack.pop();
            continue;
        }
        const child = children[top.next];
        top.next += ONE;
        if (state.get(child) === OPEN)
        {
            return true;
        }
        stack.push({ node: child, next: ZERO });
    }
    return false;
}

// The tabs of every well group, found with a stack so a deep well cannot overflow it.
function wellTabs(panels)
{
    const found = [];
    const pending = [panels.well.root];
    while (pending.length > ZERO)
    {
        const node = pending.pop();
        found.push(...(node.tabs ?? []));
        pending.push(...(node.children ?? []));
    }
    return found;
}

// Every id the layout draws or reads, wherever it sits: lists, keyed records and the well.
function referencedIds(panels)
{
    const listed = [
        ...Object.values(panels.zones),
        ...Object.values(panels.paneHidden),
        ...Object.values(panels.tree),
    ].flat();
    const keyed = [...Object.keys(panels.floats), ...Object.keys(panels.tabs)];
    return new Set([...listed, ...keyed, ...wellTabs(panels)]);
}

// A split, tab group or dock stack is drawn from its tree entry, by the renderer's own tests.
function isContainerId(panels, id)
{
    return IsSplit(id) || IsDockStack(id) || IsTabGroup(panels, id);
}

function hasMissingContainer(panels)
{
    return [...referencedIds(panels)]
        .some((id) => isContainerId(panels, id) && !Object.hasOwn(panels.tree, id));
}

/** True when the value is a list of strings, such as a layout's folded keys. */
export function IsFoldList(value)
{
    return isStringList(value);
}

/**
 * The panels cleaned to the default's shape, or null when a field has the wrong kind, the tree
 * has a cycle or a shared child, a container has no tree entry, or normalising fails.
 */
export function SafePanels(panels)
{
    const conformed = ConformPanels(panels);
    if (!conformed || !isSafeMap(conformed.tree) || !isSafeMap(conformed.zones))
    {
        return null;
    }
    if (hasSharedChild(conformed.tree) || hasCycle(conformed.tree))
    {
        return null;
    }
    try
    {
        const normalised = NormalizeLayout(ClonePlain(conformed));
        return hasMissingContainer(normalised)
            ? null
            : conformed;
    }
    catch
    {
        return null;
    }
}

/** True when these panels conform to the default's shape and are safe to normalise and draw. */
export function IsSafePanels(panels)
{
    return SafePanels(panels) !== null;
}
