// A new list row another module wants the next "+ Add" of one list to create, such as a rule
// for the text part just selected on a card. It is taken once, so a later Add is blank.
const pending = new Map();

/** Remembers the row the next Add of the list at this field path creates. */
export function SetPendingItem(path, item)
{
    pending.set(path, item);
}

/** The row waiting for this field path, or null; taking it clears it. */
export function TakePendingItem(path)
{
    const item = pending.get(path) ?? null;
    pending.delete(path);

    return item;
}
