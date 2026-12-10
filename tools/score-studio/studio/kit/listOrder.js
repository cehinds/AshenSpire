// The one rule for moving an entry within an ordered list; every drag-to-reorder list uses it.

function inRange(list, index)
{
    return Number.isInteger(index) && index >= 0 && index < list.length;
}

/** A new list with the entry at `from` moved to index `to`; the same list when nothing moves. */
export function MoveItem(list, from, to)
{
    if (!inRange(list, from) || !inRange(list, to) || from === to)
    {
        return list;
    }
    const moved = [...list];
    const [item] = moved.splice(from, 1);
    moved.splice(to, 0, item);
    return moved;
}
