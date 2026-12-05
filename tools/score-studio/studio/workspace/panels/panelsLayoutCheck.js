// Checks that panels read from a file or from storage are safe to normalise and draw: tree and
// zone values are arrays of strings under own, ordinary keys. Pure; one validator for both.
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

function referencedIds(panels)
{
    const listed = [...Object.values(panels.zones), ...Object.values(panels.tree)];
    return new Set(listed.flat());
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

/** True when these panels have a safe tree and zones and normalise without an error. */
export function IsSafePanels(panels)
{
    if (!isPlainObject(panels) || !isSafeMap(panels.tree) || !isSafeMap(panels.zones))
    {
        return false;
    }
    if (hasSharedChild(panels.tree) || hasCycle(panels.tree))
    {
        return false;
    }
    try
    {
        const normalised = NormalizeLayout(ClonePlain(panels));
        return !hasMissingContainer(normalised);
    }
    catch
    {
        return false;
    }
}
