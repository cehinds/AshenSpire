// Reset to default for one card field: copy that field's card keys and tags from the game card.
const NO_PREFIXES = Object.freeze([]);
const NO_KEYS = Object.freeze([]);

function copyKeys(
    def,
    shipped,
    keys,
)
{
    for (const key of keys)
    {
        if (shipped[key] === undefined)
        {
            delete def[key];
            continue;
        }
        def[key] = structuredClone(shipped[key]);
    }
}

function swapTags(
    def,
    shipped,
    prefixes,
)
{
    if (!prefixes.length)
    {
        return;
    }
    const matches = tag => prefixes.some(prefix => tag.startsWith(prefix));
    const kept = (def.tags || []).filter(tag => !matches(tag));
    const taken = (shipped.tags || []).filter(matches);
    def.tags = [
        ...kept,
        ...taken,
    ];
}

/** Sets the field's parts of `def` to the game card's; `spec` is { keys, tagPrefixes }. */
export function ResetField(
    def,
    shipped,
    spec,
)
{
    copyKeys(
        def,
        shipped,
        spec.keys || NO_KEYS,
    );
    swapTags(
        def,
        shipped,
        spec.tagPrefixes || NO_PREFIXES,
    );
}

/** Whether a reset would change the card. */
export function FieldDiffers(
    def,
    shipped,
    spec,
)
{
    const trial = structuredClone(def);
    ResetField(
        trial,
        shipped,
        spec,
    );
    return JSON.stringify(trial) !== JSON.stringify(def);
}
