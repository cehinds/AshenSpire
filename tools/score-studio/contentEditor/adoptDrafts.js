// Drafted files are loaded into the store and marked changed, so Save writes them to the game.
// A drafted file the game no longer has is reported and skipped; the rest are adopted.

/** Adopts every drafted path; `onSkipped(path)` runs for each one that cannot be loaded. */
export async function AdoptDrafts({ store, paths, onSkipped })
{
    const adopted = [];
    for (const path of paths)
    {
        try
        {
            await store.Load(path);
            store.MarkChanged(path);
            adopted.push(path);
        }
        catch
        {
            onSkipped(path);
        }
    }
    return adopted;
}
