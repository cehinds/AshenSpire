// The reverse of the live push, the part that needs no page: one edit { key, path, value } made
// by Tune in place is written into the open Game rules section's file store.
const LAST_PART = 1;
const NO_ITEMS = 0;

function setAt(root, path, value)
{
    const holder = path.slice(0, -LAST_PART).reduce((node, key) => node?.[key], root);
    if (!holder)
    {
        return false;
    }
    holder[path.at(-LAST_PART)] = value;
    return true;
}

/** Writes the edit into the store and marks the file changed; returns whether it applied. */
export async function ApplyConfigEdit(store, edit)
{
    if (!store || !Array.isArray(edit?.path) || edit.path.length === NO_ITEMS)
    {
        return false;
    }
    await store.Load(edit.key);
    if (!setAt(store.Root(edit.key), edit.path, edit.value))
    {
        return false;
    }
    store.MarkChanged(edit.key);
    return true;
}
