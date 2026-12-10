// The IF clause of a triggered rule as the editor shows it: a flat sequence of conditions with a
// joiner (AND or OR) between each pair, each joiner its own. AND binds tighter than OR. Only what
// a sequence cannot say (an OR inside an AND, or a not) shows as an indented sub-group. Every
// edit is written to the stored shape and read back, so the tree is always in its plainest form.
import config from './triggerRuleModel.json' with { type: 'json' };

const COMBINATORS = config.combinators;
const KINDS = config.kinds;
const TYPES = config.types;
const TIGHT = config.precedence[0];
const LOOSE = config.precedence[1];
const FIRST = 0;
const ONE = 1;
const NONE = 0;

function isPlain(value)
{
    return value !== null && typeof value === TYPES.object && !Array.isArray(value);
}

function isScalar(value)
{
    return [TYPES.string, TYPES.number, TYPES.boolean].includes(typeof value);
}

function combinatorOf(node)
{
    const keys = isPlain(node)
        ? Object.keys(node)
        : [];
    const key = keys[FIRST];
    const isCombinator = keys.length === ONE && config.precedence.includes(key);
    return isCombinator && Array.isArray(node[key])
        ? key
        : null;
}

function leafOf(field, value)
{
    return isScalar(value)
        ? {
            kind: KINDS.leaf,
            field,
            value,
        }
        : {
            kind: KINDS.raw,
            value: { [field]: value },
        };
}

function joinersOf(count, joiner)
{
    return Array.from({ length: Math.max(count - ONE, NONE) }, () => joiner);
}

function groupOf(sequence)
{
    return sequence.children.length === ONE
        ? sequence.children[FIRST]
        : {
            kind: KINDS.group,
            ...sequence,
        };
}

function childOf(node)
{
    const op = combinatorOf(node);
    if (op)
    {
        return groupOf(sequenceOf(node));
    }
    const entries = Object.entries(isPlain(node) ? node : {});
    if (!isPlain(node) || entries.length === NONE)
    {
        return {
            kind: KINDS.raw,
            value: node,
        };
    }
    if (entries.length === ONE)
    {
        const [field, value] = entries[FIRST];
        return field === COMBINATORS.not
            ? {
                kind: KINDS.raw,
                value: node,
            }
            : leafOf(field, value);
    }
    return groupOf({
        children: entries.map(([field, value]) => leafOf(field, value)),
        joiners: joinersOf(entries.length, TIGHT),
    });
}

function singleSequence(node)
{
    return {
        children: [childOf(node)],
        joiners: [],
    };
}

function joinSequences(parts, joiner)
{
    return parts.reduce((joined, part) => (
        {
            children: [...joined.children, ...part.children],
            joiners: [
                ...joined.joiners,
                ...(joined.children.length > NONE ? [joiner] : []),
                ...part.joiners,
            ],
        }
    ), {
        children: [],
        joiners: [],
    });
}

function allSequence(node)
{
    return joinSequences(node[TIGHT].map(member => (
        combinatorOf(member) === TIGHT
            ? sequenceOf(member)
            : singleSequence(member)
    )), TIGHT);
}

function anySequence(node)
{
    return joinSequences(node[LOOSE].map(member => (
        combinatorOf(member)
            ? sequenceOf(member)
            : singleSequence(member)
    )), LOOSE);
}

function sequenceOf(node)
{
    return combinatorOf(node) === TIGHT
        ? allSequence(node)
        : anySequence(node);
}

function isEmptyClause(node)
{
    const isNothing = node === undefined || node === null;
    return isNothing || (isPlain(node) && Object.keys(node).length === NONE);
}

/** The IF clause as a group whose members are conditions or sub-groups; no IF is an empty group. */
export function ReadTree(node)
{
    if (isEmptyClause(node))
    {
        return {
            kind: KINDS.group,
            children: [],
            joiners: [],
        };
    }
    const read = childOf(node);
    return read.kind === KINDS.group
        ? read
        : {
            kind: KINDS.group,
            children: [read],
            joiners: [],
        };
}

function writeChild(child)
{
    if (child.kind === KINDS.group)
    {
        return WriteTree(child);
    }
    return child.kind === KINDS.leaf
        ? { [child.field]: child.value }
        : child.value;
}

function runsOf(group)
{
    const runs = [[]];
    group.children.forEach((child, index) =>
    {
        if (index > NONE && group.joiners[index - ONE] === LOOSE)
        {
            runs.push([]);
        }
        runs[runs.length - ONE].push(writeChild(child));
    });
    return runs;
}

/** The tree as the rule stores it: nothing for no rows, the bare condition for one. */
export function WriteTree(tree)
{
    if (tree.children.length === NONE)
    {
        return undefined;
    }
    const parts = runsOf(tree).map(run => (
        run.length === ONE
            ? run[FIRST]
            : { [TIGHT]: run }
    ));
    return parts.length === ONE
        ? parts[FIRST]
        : { [LOOSE]: parts };
}

function tidy(tree)
{
    return ReadTree(WriteTree(tree));
}

function updateAt(group, path, update)
{
    if (path.length === NONE)
    {
        return update(group);
    }
    const [head, ...rest] = path;
    return {
        ...group,
        children: group.children.map((child, index) => (
            index === head
                ? updateAt(child, rest, update)
                : child
        )),
    };
}

/** The tree with a node added at the end of the group at groupPath, joined as the last was. */
export function TreeAdd(tree, groupPath, node)
{
    const next = updateAt(tree, groupPath, group => (
        {
            ...group,
            children: [...group.children, node],
            joiners: group.children.length === NONE
                ? []
                : [...group.joiners, group.joiners[group.joiners.length - ONE] ?? config.defaultJoiner],
        }
    ));
    return tidy(next);
}

/** The tree without the node at path and the joiner that tied it in; lone groups collapse. */
export function TreeRemove(tree, path)
{
    const index = path[path.length - ONE];
    const next = updateAt(tree, path.slice(FIRST, -ONE), group => (
        {
            ...group,
            children: group.children.filter((child, position) => position !== index),
            joiners: group.joiners.filter(
                (joiner, position) => position !== Math.max(index - ONE, NONE),
            ),
        }
    ));
    return tidy(next);
}

/** The tree with the node at path replaced. */
export function TreeReplace(tree, path, node)
{
    const index = path[path.length - ONE];
    const next = updateAt(tree, path.slice(FIRST, -ONE), group => (
        {
            ...group,
            children: group.children.map((child, position) => (
                position === index
                    ? node
                    : child
            )),
        }
    ));
    return tidy(next);
}

/** The tree with one joiner of the group at groupPath switched between AND and OR. */
export function TreeToggle(tree, groupPath, joinerIndex)
{
    const next = updateAt(tree, groupPath, group => (
        {
            ...group,
            joiners: group.joiners.map((joiner, position) => (
                position === joinerIndex
                    ? config.opposite[joiner]
                    : joiner
            )),
        }
    ));
    return tidy(next);
}

/** The tree with the node at path and its neighbour wrapped in one sub-group. */
export function TreeGroup(tree, path)
{
    const index = path[path.length - ONE];
    const next = updateAt(tree, path.slice(FIRST, -ONE), group =>
    {
        if (group.children.length < config.minGroupMembers)
        {
            return group;
        }
        const low = Math.min(index, group.children.length - config.minGroupMembers);
        const wrapped = {
            kind: KINDS.group,
            children: group.children.slice(low, low + config.minGroupMembers),
            joiners: [group.joiners[low]],
        };
        return {
            ...group,
            children: [
                ...group.children.slice(FIRST, low),
                wrapped,
                ...group.children.slice(low + config.minGroupMembers),
            ],
            joiners: group.joiners.filter((joiner, position) => position !== low),
        };
    });
    return tidy(next);
}
