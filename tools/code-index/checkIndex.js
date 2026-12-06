// What --check compares: every place the committed index holds must still be in a fresh scan.
// A rename or removal drops a place and fails; a new key or place the index lacks is fine.
const NO_INDEXES = {};

function signaturesOf(document)
{
    const found = new Map();
    const indexes = document?.indexes ?? NO_INDEXES;
    for (const [index, keys] of Object.entries(indexes))
    {
        for (const [key, places] of Object.entries(keys))
        {
            places.forEach(place => found.set(`${index}\u0000${key}\u0000${JSON.stringify(place)}`, {
                index,
                key,
                place,
            }));
        }
    }
    return found;
}

/** The stored places a fresh scan no longer has: [{ index, key, place }]. */
export function MissingPlaces(stored, fresh)
{
    const now = signaturesOf(fresh);
    return [...signaturesOf(stored)]
        .filter(([signature]) => !now.has(signature))
        .map(([, entry]) => entry);
}

/** How a missing place reads in the failure report. */
export function MissingText(entry)
{
    const { place } = entry;
    return `${entry.index}:${entry.key} ${place.role} ${place.file} ${JSON.stringify(place.anchor)}`;
}
