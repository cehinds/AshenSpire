import config from './creation.json' with { type: 'json' };

const encoded = JSON.stringify;
const same = (first, second) => encoded(first) === encoded(second);
const object = value => value && typeof value === typeof {} && !Array.isArray(value);

function valid(link, type)
{
    return link?.kind === type.kind && typeof link.parent === typeof ''
        && typeof link.child === typeof '' && link.parent && link.child
        && link.parent !== link.child && object(link.inherited)
        && Object.keys(link.inherited).every(key => type.keys.includes(key))
        && (link.unset === undefined || (Array.isArray(link.unset)
            && link.unset.every(key => type.keys.includes(key)
                && !Object.hasOwn(link.inherited, key))));
}

function ordered(links)
{
    const byChild = new Map();
    const duplicates = new Set();
    for (const link of links)
    {
        if (byChild.has(link.child))
        {
            duplicates.add(link.child);
        }
        byChild.set(link.child, link);
    }
    const result = [];
    const ready = new Set();
    for (const link of links)
    {
        const chain = [];
        const seen = new Set();
        let cursor = link;
        while (cursor && !ready.has(cursor.child))
        {
            if (seen.has(cursor.child) || duplicates.has(cursor.child))
            {
                chain.length = 0;
                break;
            }
            seen.add(cursor.child);
            chain.unshift(cursor);
            cursor = byChild.get(cursor.parent);
        }
        chain.forEach(entry => ready.add(entry.child));
        result.push(...chain);
    }
    return result;
}

/** Resolves valid single-parent chains in dependency order, excluding cycles. */
export function Chains(type, links)
{
    return ordered((Array.isArray(links) ? links : []).filter(link => valid(link, type)));
}

/** Copies authored fields only. Runtime caches and record identity cannot become inherited. */
export function Properties(type, record)
{
    const entries = type.keys.filter(key => Object.hasOwn(record, key))
        .map(key => [key, structuredClone(record[key])]);
    return Object.fromEntries(entries);
}

// Persist shared absence separately. JSON drops undefined and null can be an authored value.
function sharedAbsences(type, parent, child)
{
    return type.keys.filter(key => parent[key] === undefined && child[key] === undefined);
}

/** Tracks present and absent properties separately so adding a new property propagates too. */
export function Link(type, parent, child)
{
    const inherited = Properties(type, parent);
    for (const key of Object.keys(inherited))
    {
        if (inherited[key] === undefined || !same(child[key], inherited[key]))
        {
            delete inherited[key];
        }
    }
    return {
        kind: type.kind,
        parent: parent.id,
        child: child.id,
        inherited,
        unset: sharedAbsences(type, parent, child),
    };
}

/** Preview affected descendants. A local override blocks that property down its branch. */
export function Impact(type, links, parentId, keys = type.keys)
{
    const changes = new Map([[parentId, new Set(keys)]]);
    for (const link of Chains(type, links))
    {
        const affected = Object.keys(link.inherited)
            .filter(key => changes.get(link.parent)?.has(key));
        if (affected.length)
        {
            changes.set(link.child, new Set(affected));
        }
    }
    changes.delete(parentId);
    return changes;
}

function canFollow(type, record)
{
    if (!record || record.builtin)
    {
        return false;
    }
    return type.kind !== config.keys.card || Boolean(record._custom);
}

function update(type, link, parent, child, previous)
{
    const inherited = structuredClone(link.inherited);
    // Older drafts only stored present keys. Infer shared absences from the pre-edit state.
    const missing = link.unset ?? sharedAbsences(type, previous, child)
        .filter(key => !Object.hasOwn(inherited, key));
    const unset = new Set(missing);
    const next = { ...child };
    const changed = [];
    for (const key of [...Object.keys(inherited), ...missing])
    {
        const baseline = inherited[key];
        if (!same(child[key], baseline))
        {
            delete inherited[key];
            unset.delete(key);
            continue;
        }
        if (same(parent[key], baseline) || !same(previous?.[key], baseline))
        {
            continue;
        }
        if (parent[key] === undefined)
        {
            delete next[key];
            delete inherited[key];
            unset.add(key);
        }
        else
        {
            unset.delete(key);
            next[key] = structuredClone(parent[key]);
            inherited[key] = structuredClone(parent[key]);
        }
        changed.push(key);
    }
    return { next, inherited, changed, unset: [...unset] };
}

/** Plans one undoable transaction. Ignore stale receipts and never write into a base object. */
export function Propagation(type, links, before, current, prepare = value => value)
{
    const lookup = new Map(current.map(record => [record.id, record]));
    const original = new Map(before.map(record => [record.id, record]));
    const changes = [];
    for (const link of Chains(type, links))
    {
        const parent = lookup.get(link.parent);
        const child = lookup.get(link.child);
        const previous = original.get(link.parent);
        if (!parent || !previous || !canFollow(type, child) || !original.has(link.child))
        {
            continue;
        }
        const { next, inherited, changed, unset } = update(type, link, parent, child, previous);
        if (!changed.length && same(inherited, link.inherited) && same(unset, link.unset))
        {
            continue;
        }
        const record = changed.length
            ? prepare(structuredClone(next))
            : child;
        if (!record)
        {
            continue;
        }
        changes.push({ link, inherited, record, changed, unset });
        lookup.set(child.id, record);
    }
    return changes;
}
