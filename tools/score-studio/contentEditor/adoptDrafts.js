// Drafted files are loaded into the store and marked changed, so Save writes them to the game.
// A drafted file the game no longer has is reported and skipped; any other load error is shown
// as it is. The draft stays either way, and the rest are adopted.
const NOT_FOUND = 404;

/** Adopts every drafted path; `onSkipped(path, error, isMissing)` runs for each that cannot load. */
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
        catch (error)
        {
            onSkipped(path, error, error.status === NOT_FOUND);
        }
    }
    return adopted;
}
