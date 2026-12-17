// A per-record cache for a fact worked out from a record: it is kept while the record's content
// and the history revision stay the same, and a record that is gone takes its entry with it.
// Pure: the revision reader is a parameter, so a test can bump it.
const SIGNATURE_SEPARATOR = '|';

function signatureOf(def, revisionOf)
{
    return `${revisionOf()}${SIGNATURE_SEPARATOR}${JSON.stringify(def)}`;
}

/** A function def => fact that computes once per record until the record or revision changes. */
export function CachedFact(compute, revisionOf)
{
    const kept = new WeakMap();
    return def =>
    {
        const signature = signatureOf(def, revisionOf);
        const found = kept.get(def);
        if (found?.signature === signature)
        {
            return found.value;
        }
        const value = compute(def);
        kept.set(def, {
            signature,
            value,
        });
        return value;
    };
}
