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
export function DuplicateCollectionRow(items, index)
{
    if (index < 0 || index >= items.length)
    {
        return;
    }
    items.splice(index + 1, 0, structuredClone(items[index]));
}
