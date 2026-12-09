// A migration mapping's `to` is one target id or a list of them (a split).

function cleanId(value)
{
    return String(value ?? '').trim();
}

/** The trimmed, non-empty, de-duplicated target ids of a mapping's `to`. */
export function ToTargetIds(value)
{
    const list = Array.isArray(value)
        ? value
        : [value];
    return [...new Set(list.map(cleanId).filter(Boolean))];
}

/** The value a mapping stores for its targets: a bare id for one, the list for several. */
export function TargetsValue(targetIds)
{
    return targetIds.length === 1
        ? targetIds[0]
        : [...targetIds];
}

/** The one live attribute a save's retired seats move to: a split mapping's first target. */
export function MigrationHeir(spec)
{
    const heir = ToTargetIds(spec?.to)[0];
    return heir ?? null;
}
