/** Reorder without changing the values or deduplicating references. */
export function MoveCollectionRow(items, source, target)
{
    if (source < 0 || target < 0 || source >= items.length || target >= items.length)
    {
        return;
    }
    const [item] = items.splice(source, 1);
    items.splice(target, 0, item);
}

/** A duplicate is independent, including fields the editor does not render. */
export function DuplicateCollectionRow(items, index, uniqueKey, suffix = 'Copy')
{
    if (index < 0 || index >= items.length)
    {
        return;
    }
    const copy = structuredClone(items[index]);
    if (uniqueKey && copy[uniqueKey])
    {
        const base = String(copy[uniqueKey]) + suffix;
        const ids = new Set(items.map(item => item[uniqueKey]));
        let id = base;
        let count = 2;
        while (ids.has(id))
        {
            id = base + count;
            count += 1;
        }
        copy[uniqueKey] = id;
    }
    items.splice(index + 1, 0, copy);
}
