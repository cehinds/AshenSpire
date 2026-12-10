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
    const isNever = key === LOOSE && Array.isArray(node[key]) && node[key].length === NONE;
    return isCombinator && Array.isArray(node[key]) && !isNever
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
    if (isPlain(node) && typeof node[config.predicateKey] === TYPES.string)
    {
        return {
            kind: KINDS.pred,
            value: node,
        };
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

function neighbourJoiner(group, index)
{
    return group.joiners[index] ?? group.joiners[index - ONE] ?? config.defaultJoiner;
}

function groupOfTwo(first, second, joiner)
{
    return {
        kind: KINDS.group,
        children: [first, second],
        joiners: [joiner],
    };
}

/** The tree with the node at path and the next one wrapped in a sub-group of the other joiner. */
export function TreeGroup(tree, path)
{
    const index = path[path.length - ONE];
    const next = updateAt(tree, path.slice(FIRST, -ONE), group =>
    {
        if (index >= group.children.length - ONE)
        {
            return group;
        }
        const wrapped = groupOfTwo(
            group.children[index],
            group.children[index + ONE],
            config.opposite[group.joiners[index]],
        );
        return {
            ...group,
            children: [
                ...group.children.slice(FIRST, index),
                wrapped,
                ...group.children.slice(index + config.minGroupMembers),
            ],
            joiners: group.joiners.filter((joiner, position) => position !== index),
        };
    });
    return tidy(next);
}

function isEmptyGroup(node)
{
    return node.kind === KINDS.group && node.children.length === NONE;
}

function pruned(group)
{
    const children = [];
    const joiners = [];
    group.children.forEach((child, index) =>
    {
        const kept = child.kind === KINDS.group
            ? pruned(child)
            : child;
        if (isEmptyGroup(kept))
        {
            return;
        }
        if (children.length > NONE)
        {
            joiners.push(group.joiners[index - ONE] ?? config.defaultJoiner);
        }
        children.push(kept);
    });
    return {
        ...group,
        children,
        joiners,
    };
}

function nodeAt(tree, path)
{
    return path.reduce((group, index) => group.children[index], tree);
}

function detach(tree, path)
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
    return pruned(next);
}

// A path into the tree after the node at fromPath has left it.
function shifted(path, fromPath)
{
    const depth = fromPath.length - ONE;
    const sharesParent = path.length > depth
        && fromPath.slice(FIRST, depth).every((step, position) => path[position] === step);
    return sharesParent && path[depth] > fromPath[depth]
        ? path.map((step, position) => (
            position === depth
                ? step - ONE
                : step
        ))
        : path;
}

function insertAt(tree, groupPath, index, node)
{
    return updateAt(tree, groupPath, group => (
        {
            ...group,
            children: [
                ...group.children.slice(FIRST, index),
                node,
                ...group.children.slice(index),
            ],
            joiners: [
                ...group.joiners.slice(FIRST, Math.max(index - ONE, NONE)),
                ...(group.children.length > NONE ? [neighbourJoiner(group, Math.max(index - ONE, NONE))] : []),
                ...group.joiners.slice(Math.max(index - ONE, NONE)),
            ],
        }
    ));
}

/** The tree with the node at fromPath moved to toIndex of the group at toGroupPath. */
export function TreeMove(tree, fromPath, toGroupPath, toIndex)
{
    const node = nodeAt(tree, fromPath);
    const without = detach(tree, fromPath);
    return tidy(insertAt(without, shifted(toGroupPath, fromPath), toIndex, node));
}

function nestUnder(tree, ontoPath, node)
{
    const index = ontoPath[ontoPath.length - ONE];
    return updateAt(tree, ontoPath.slice(FIRST, -ONE), group => (
        {
            ...group,
            children: group.children.map((child, position) => (
                position === index
                    ? groupOfTwo(child, node, config.opposite[neighbourJoiner(group, index)])
                    : child
            )),
        }
    ));
}

/** The tree with the node at fromPath nested under the condition at ontoPath, as a sub-group. */
export function TreeMerge(tree, fromPath, ontoPath)
{
    const node = nodeAt(tree, fromPath);
    const without = detach(tree, fromPath);
    return tidy(nestUnder(without, shifted(ontoPath, fromPath), node));
}

/** The tree with a new condition nested under the one at path. */
export function TreeAddSub(tree, path, node)
{
    return tidy(nestUnder(tree, path, node));
}

/** The tree with the node at path made a sub-condition of the one above it. */
export function TreeIndent(tree, path)
{
    const index = path[path.length - ONE];
    if (index === NONE)
    {
        return tree;
    }
    const abovePath = [...path.slice(FIRST, -ONE), index - ONE];
    const above = nodeAt(tree, abovePath);
    return above.kind === KINDS.group
        ? TreeMove(tree, path, abovePath, above.children.length)
        : TreeMerge(tree, path, abovePath);
}

/** The tree with the node at path moved out of its group, to just after it. */
export function TreeOutdent(tree, path)
{
    if (path.length < config.minGroupMembers)
    {
        return tree;
    }
    const groupPath = path.slice(FIRST, -ONE);
    return TreeMove(
        tree,
        path,
        groupPath.slice(FIRST, -ONE),
        groupPath[groupPath.length - ONE] + ONE,
    );
}
