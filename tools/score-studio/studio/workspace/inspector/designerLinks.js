import creation from '../creation/creation.json' with { type: 'json' };
import { Chains, Impact } from '../creation/inheritance.js';

function matches(record, link, key)
{
    return Object.hasOwn(record, key)
        && JSON.stringify(record[key]) === JSON.stringify(link.inherited[key]);
}

/** A property may be local even when its record has a parent. Ignore stale receipts and cycles. */
export function InheritanceFor(target, keys, links, records)
{
    const type = creation.types.find(entry => entry.kind === target?.kind);
    if (!type || !links?.length)
    {
        return [];
    }
    const sources = new Map(records.map(record => [record.id, record]));
    const active = [];
    for (const link of Chains(type, links))
    {
        const child = sources.get(link.child);
        const parent = sources.get(link.parent);
        const locked = child?.builtin || (type.kind === creation.keys.card && !child?._custom);
        if (!parent || !child || locked)
        {
            continue;
        }
        const inherited = Object.fromEntries(Object.entries(link.inherited)
            .filter(([key]) => keys.includes(key) && matches(parent, link, key)
                && matches(child, link, key)));
        if (Object.keys(inherited).length)
        {
            active.push({ ...link, inherited });
        }
    }
    const parent = active.find(entry => entry.child === target.id);
    const dependents = [...Impact(type, active, target.id, keys)]
        .map(([id, affected]) => ({ id, keys: [...affected] }));
    if (parent)
    {
        dependents.unshift({
            id: parent.parent,
            keys: Object.keys(parent.inherited),
            parent: true,
        });
    }
    return dependents.map(row => ({
        ...row,
        name: sources.get(row.id)?.name || row.id,
        kind: target.kind,
    }));
}
