// The card's own upgrade block and the rules for keeping it. No imports, so the card edit path can
// load it without pulling the rest of Studio in.

/** The card's upgrade block, made when it has none; the card is then marked as having an authored upgrade. */
export function UpgradeOf(definition)
{
    definition._upgradeEdited = true;
    definition.upgrade ||= {};
    return definition.upgrade;
}

/**
 * The refreshed generated card with the upgrade the designer wrote kept: a card whose upgrade was
 * edited does not take the regenerated signature upgrade back.
 */
export function KeepAuthoredUpgrade(definition, refreshed)
{
    if (!definition._upgradeEdited)
    {
        return refreshed;
    }
    const { upgrade: _regenerated, ...rest } = refreshed;
    return definition.upgrade
        ? {
            ...rest,
            upgrade: definition.upgrade,
        }
        : rest;
}
