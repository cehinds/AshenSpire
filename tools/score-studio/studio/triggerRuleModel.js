// The pure side of the triggered rule editor: a rule's clauses as lists the editor shows one row
// each (WHEN, IF as a tree of AND/OR groups, LIMIT, ODDS, DO), and the rule written back in the
// new shape. A rule in the old shape reads as one row per clause and is written new on any edit.
import config from './triggerRuleModel.json' with { type: 'json' };
import { attributeTriggersConfig } from '../../../src/content/generated/attributeTriggersConfig.js';

const LIMITS = attributeTriggersConfig.limits;
const FIELDS = config.fields;
const COMBINATORS = config.combinators;
const KINDS = config.kinds;
const TYPES = config.types;
/** The per values a LIMIT row can use, each with the old field it came from. */
export const LimitPers = Object.freeze(Object.keys(LIMITS.counters).map(id => (
    {
        id,
        legacyKey: LIMITS.legacy.find(spec => spec.per === id && spec.max === undefined)?.key,
    }
)));

const FIRST = 0;
const ONE = 1;
const NONE = 0;

function isPlain(value)
{
    return value !== null && typeof value === TYPES.object && !Array.isArray(value);
}

function isText(value)
{
    return typeof value === TYPES.string;
}

function isNumber(value)
{
    return typeof value === TYPES.number && Number.isFinite(value);
}

function combinatorOf(node)
{
    const keys = isPlain(node)
        ? Object.keys(node)
        : [];
    const isSingle = keys.length === ONE;
    const key = keys[FIRST];
    const isCombinator = key === COMBINATORS.all || key === COMBINATORS.any;
    return isSingle && isCombinator && Array.isArray(node[key])
        ? key
        : null;
}

function leafOf(field, value)
{
    const isScalar = isText(value) || isNumber(value) || typeof value === typeof true;
    return isScalar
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

function readNode(node)
{
    const op = combinatorOf(node);
    if (op)
    {
        return {
            kind: KINDS.group,
            op,
            children: node[op].map(readNode),
        };
    }
    if (!isPlain(node))
    {
        return {
            kind: KINDS.raw,
            value: node,
        };
    }
    const entries = Object.entries(node);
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
    return {
        kind: KINDS.group,
        op: COMBINATORS.all,
        children: entries.map(([field, value]) => readNode({ [field]: value })),
    };
}

function isEmptyClause(node)
{
    const isNothing = node === undefined || node === null;
    return isNothing || (isPlain(node) && Object.keys(node).length === NONE);
}

/** The IF clause as a tree whose root is always a group; no IF is an empty group. */
export function ReadTree(node)
{
    const read = isEmptyClause(node)
        ? null
        : readNode(node);
    if (read?.kind === KINDS.group)
    {
        return read;
    }
    return {
        kind: KINDS.group,
        op: COMBINATORS.all,
        children: read
            ? [read]
            : [],
    };
}

function writeNode(node)
{
    if (node.kind === KINDS.group)
    {
        return { [node.op]: node.children.map(writeNode) };
    }
    return node.kind === KINDS.leaf
        ? { [node.field]: node.value }
        : node.value;
}

/** The tree as the rule stores it: nothing for no rows, the bare condition for one. */
export function WriteTree(tree)
{
    if (tree.children.length === NONE)
    {
        return undefined;
    }
    const only = tree.children[FIRST];
    return tree.children.length === ONE && only.kind !== KINDS.group
        ? writeNode(only)
        : writeNode(tree);
}

function childAt(group, index)
{
    return group.children[index];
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

function withoutEmptyGroups(group)
{
    return {
        ...group,
        children: group.children
            .map(child => (
                child.kind === KINDS.group
                    ? withoutEmptyGroups(child)
                    : child
            ))
            .filter(child => child.kind !== KINDS.group || child.children.length > NONE),
    };
}

/** The tree with a node added at the end of the group at groupPath. */
export function TreeAdd(tree, groupPath, node)
{
    return updateAt(tree, groupPath, group => (
        {
            ...group,
            children: [...group.children, node],
        }
    ));
}

/** The tree without the node at path; a group left empty goes with it. */
export function TreeRemove(tree, path)
{
    const parentPath = path.slice(FIRST, -ONE);
    const index = path[path.length - ONE];
    const next = updateAt(tree, parentPath, group => (
        {
            ...group,
            children: group.children.filter((child, position) => position !== index),
        }
    ));
    return withoutEmptyGroups(next);
}

/** The tree with the node at path replaced. */
export function TreeReplace(tree, path, node)
{
    const parentPath = path.slice(FIRST, -ONE);
    const index = path[path.length - ONE];
    return updateAt(tree, parentPath, group => (
        {
            ...group,
            children: group.children.map((child, position) => (
                position === index
                    ? node
                    : child
            )),
        }
    ));
}

/** The tree with the group at groupPath switched between AND and OR. */
export function TreeToggle(tree, groupPath)
{
    return updateAt(tree, groupPath, group => (
        {
            ...group,
            op: config.opposite[group.op],
        }
    ));
}

/** The tree with the node at path wrapped in a new group of the other combinator. */
export function TreeGroup(tree, path)
{
    const parent = updateAt(tree, path.slice(FIRST, -ONE), group => group);
    const node = childAt(parent, path[path.length - ONE]);
    return TreeReplace(tree, path, {
        kind: KINDS.group,
        op: config.opposite[parent.op],
        children: [node],
    });
}

/** The events a rule fires on: one, or the entries of an any-of. */
export function ReadWhens(when)
{
    if (isText(when))
    {
        return [when];
    }
    const op = combinatorOf(when);
    return op === COMBINATORS.any
        ? when[op].filter(isText)
        : [];
}

/** The WHEN clause as the rule stores it: the event itself for one, an any-of for several. */
export function WriteWhens(whens)
{
    return whens.length === ONE
        ? whens[FIRST]
        : { [COMBINATORS.any]: whens };
}

function legacyEntry(spec, limit)
{
    const value = limit?.[spec.key];
    const hasFixedMax = spec.max !== undefined;
    const isUsed = hasFixedMax
        ? Boolean(value)
        : isNumber(value);
    return isUsed
        ? {
            [config.limitKeys.per]: spec.per,
            [config.limitKeys.max]: spec.max ?? value,
        }
        : null;
}

function legacyLimits(limit)
{
    return LIMITS.legacy
        .map(spec => legacyEntry(spec, limit))
        .filter(entry => entry !== null);
}

/** The LIMIT rows: { per, max }, from the new list or from the old perTurn and perCombat. */
export function ReadLimits(rule)
{
    const list = rule[FIELDS.limits];
    return Array.isArray(list)
        ? list.filter(isPlain)
        : legacyLimits(rule[FIELDS.legacyLimit]);
}

/** The ODDS rows as percent numbers, from the new list, an old { chancePct } or a bare number. */
export function ReadOdds(rule)
{
    const odds = rule[FIELDS.odds];
    if (Array.isArray(odds))
    {
        return odds.map(entry => (
            isNumber(entry)
                ? entry
                : entry?.[config.oddsKeys.pct]
        )).filter(isNumber);
    }
    const old = isNumber(odds)
        ? odds
        : odds?.[config.oddsKeys.legacyPct];
    return isNumber(old)
        ? [old]
        : [];
}

/** The DO rows: the list as stored, or the one action of an old rule. */
export function ReadDos(rule)
{
    const actions = rule[FIELDS.do];
    if (Array.isArray(actions))
    {
        return actions;
    }
    return isPlain(actions)
        ? [actions]
        : [];
}

/** Every clause of the rule as the lists the editor works on. */
export function ReadClauses(rule)
{
    return {
        whens: ReadWhens(rule[FIELDS.when]),
        tree: ReadTree(rule[FIELDS.if]),
        limits: ReadLimits(rule),
        odds: ReadOdds(rule),
        dos: ReadDos(rule),
    };
}

function withOptional(rule, field, value, isEmpty)
{
    const { [field]: removed, ...rest } = rule;
    return isEmpty
        ? rest
        : {
            ...rest,
            [field]: value,
        };
}

/** The rule with its clauses written in the new shape; every other field stays as it was. */
export function WriteClauses(rule, clauses)
{
    const { [FIELDS.legacyLimit]: oldLimit, ...base } = rule;
    const ifClause = WriteTree(clauses.tree);
    const withIf = withOptional(base, FIELDS.if, ifClause, ifClause === undefined);
    const withLimits = withOptional(
        withIf,
        FIELDS.limits,
        clauses.limits,
        clauses.limits.length === NONE,
    );
    const withOdds = withOptional(
        withLimits,
        FIELDS.odds,
        clauses.odds.map(pct => ({ [config.oddsKeys.pct]: pct })),
        clauses.odds.length === NONE,
    );
    return {
        ...withOdds,
        [FIELDS.when]: WriteWhens(clauses.whens),
        [FIELDS.do]: clauses.dos,
    };
}

/** A list with the item at index replaced. */
export function WithItem(list, index, item)
{
    return list.map((entry, position) => (
        position === index
            ? item
            : entry
    ));
}

/** A list without the item at index. */
export function WithoutItem(list, index)
{
    return list.filter((entry, position) => position !== index);
}