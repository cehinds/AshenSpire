// The label tree: registry records and groups, each under its parent (the saved mapping first,
// else the object's default), with codes, chains and the layer filter. Pure: no DOM, no storage.
import rules from '../../config/labelRules.json' with { type: 'json' };
import { AssignCodes } from './labelCodes.js';

const { keys } = rules;
const PATH_JOIN = ' › ';
const NO_PARENT = null;

function groupRecord(group)
{
    return {
        key: group.key,
        name: group.name,
        kind: keys.groupKind,
        node: null,
        alias: null,
        about: null,
        options: null,
        defaultParentKey: NO_PARENT,
        defaultVisible: true,
        isGroup: true,
    };
}

function defaultParents(records)
{
    const byAlias = new Map(records.filter((record) => record.alias).map((record) => [
        record.alias,
        record.key,
    ]));
    const parentOf = (record) =>
    {
        const aliased = byAlias.get(record.aliasParent);
        return aliased ?? record.parentKey;
    };
    return new Map(records.map((record) => [
        record.key,
        parentOf(record),
    ]));
}

function hasLoop(key, parentOf)
{
    const seen = new Set([key]);
    for (let at = parentOf.get(key); at; at = parentOf.get(at))
    {
        if (seen.has(at))
        {
            return true;
        }
        seen.add(at);
    }
    return false;
}

function effectiveParents(all, defaults, mapping)
{
    const known = new Set(all.map((record) => record.key));
    const parentOf = new Map();
    all.forEach((record) =>
    {
        const wanted = Object.hasOwn(mapping.parents, record.key)
            ? mapping.parents[record.key] || NO_PARENT
            : defaults.get(record.key) ?? NO_PARENT;
        parentOf.set(record.key, known.has(wanted) && wanted !== record.key
            ? wanted
            : NO_PARENT);
    });
    all.filter((record) => hasLoop(record.key, parentOf)).forEach((record) =>
    {
        const fallback = defaults.get(record.key) ?? NO_PARENT;
        parentOf.set(record.key, known.has(fallback) && fallback !== record.key
            ? fallback
            : NO_PARENT);
    });
    all.filter((record) => hasLoop(record.key, parentOf)).forEach((record) =>
    {
        parentOf.set(record.key, NO_PARENT);
    });
    return parentOf;
}

function childrenOf(entries)
{
    const children = new Map();
    entries.forEach((entry) =>
    {
        const siblings = children.get(entry.parentKey) ?? [];
        siblings.push(entry);
        children.set(entry.parentKey, siblings);
    });
    children.forEach((siblings) => siblings.sort((left, right) =>
        left.code.localeCompare(right.code)));
    return children;
}

/**
 * Resolves the tree. records: the registry's records; mapping: { parents, groups }. Returns
 * { entries, byKey, byCode, children (parentKey to entries, top level under null) }.
 */
export function ResolveLabels(records, mapping)
{
    const all = [
        ...records.map((record) => ({ ...record, isGroup: false })),
        ...mapping.groups.map(groupRecord),
    ];
    const defaults = defaultParents(all);
    const parentOf = effectiveParents(all, defaults, mapping);
    const codeOf = AssignCodes(all.map((record) => ({
        key: record.key,
        parentKey: parentOf.get(record.key),
        alias: record.alias,
        isGroup: record.isGroup,
    })));
    const entries = all.map((record) => ({
        ...record,
        code: codeOf.get(record.key),
        parentKey: parentOf.get(record.key),
        defaultParentKey: defaults.get(record.key) ?? NO_PARENT,
        isMoved: parentOf.get(record.key) !== (defaults.get(record.key) ?? NO_PARENT),
    }));
    return {
        entries,
        byKey: new Map(entries.map((entry) => [entry.key, entry])),
        byCode: new Map(entries.map((entry) => [entry.code, entry])),
        children: childrenOf(entries),
    };
}

/** The entries from the top level down to this one. */
export function ChainOf(tree, key)
{
    const chain = [];
    for (let at = tree.byKey.get(key); at; at = tree.byKey.get(at.parentKey))
    {
        chain.unshift(at);
    }
    return chain;
}

/** The chain with codes: "D Properties › D5 Card name". */
export function PathOf(tree, key)
{
    return ChainOf(tree, key)
        .map((link) => `${link.code} ${link.name}`)
        .join(PATH_JOIN);
}

/** The names above this entry, joined; empty at the top level. */
export function AncestorNames(tree, key)
{
    return ChainOf(tree, key)
        .slice(0, -1)
        .map((link) => link.name)
        .join(PATH_JOIN);
}

/** Every key below this one, at any depth. */
export function DescendantKeys(tree, key)
{
    const found = [];
    const queue = [key];
    while (queue.length > 0)
    {
        const children = tree.children.get(queue.shift()) ?? [];
        children.forEach((child) =>
        {
            found.push(child.key);
            queue.push(child.key);
        });
    }
    return found;
}

/** True when putting key under parentKey would loop (parentKey is key or below it). */
export function WouldLoop(tree, key, parentKey)
{
    return parentKey === key || DescendantKeys(tree, key).includes(parentKey);
}

/**
 * The keys drawn under a layer choice. choice: { key: true or false } where an object with no
 * choice follows its defaultVisible; an object is drawn only when it and all above it are on.
 */
export function VisibleKeys(tree, choice)
{
    const visible = new Set();
    const walk = (entry, parentOn) =>
    {
        const own = Object.hasOwn(choice, entry.key)
            ? choice[entry.key]
            : entry.defaultVisible;
        const on = parentOn && own;
        if (on)
        {
            visible.add(entry.key);
        }
        (tree.children.get(entry.key) ?? []).forEach((child) => walk(child, on));
    };
    (tree.children.get(NO_PARENT) ?? []).forEach((entry) => walk(entry, true));
    return visible;
}

/** A choice with every object on, or every object off. */
export function EveryChoice(tree, on)
{
    return Object.fromEntries(tree.entries.map((entry) => [entry.key, on]));
}

/** A choice with only this object, what is below it and what is above it on. */
export function OnlyChoice(tree, key)
{
    const keep = new Set([
        ...ChainOf(tree, key).map((link) => link.key),
        ...DescendantKeys(tree, key),
    ]);
    return Object.fromEntries(tree.entries.map((entry) => [entry.key, keep.has(entry.key)]));
}
