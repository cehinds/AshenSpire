// Which derived stats can be switched off, and what an On toggle changes. A base or custom row
// takes `enabled: false`; a feature row flips its feature's switch; locked and hidden rows have
// no switch. The catalog (games/ashenspire/content/derivedStatCatalog.json) says which mode a stat has.
import config from './attributeStatSwitches.json' with { type: 'json' };

/** The catalog's mode of the stat, or the custom mode for a row the catalog does not list. */
export function SwitchModeOf(statId, catalog)
{
    return catalog.wired[statId]?.disable ?? config.customMode;
}

/** True when the catalog does not list the stat: a stat added in the Studio. */
export function IsCustomStat(statId, catalog)
{
    return SwitchModeOf(statId, catalog) === config.customMode;
}

/** True when the mode has an On toggle. */
export function IsSwitchable(mode)
{
    return config.switchableModes.includes(mode);
}

/** True when the stat is on: its feature is on, or its row is not marked off. */
export function IsStatOn({
    statId,
    table,
    featureSwitches,
    catalog,
})
{
    const mode = SwitchModeOf(statId, catalog);
    if (mode === catalog.disableModes.feature)
    {
        return featureSwitches?.[catalog.wired[statId].feature] === true;
    }
    return table?.rules?.[statId]?.[config.rowField] !== false;
}

function rowWithSwitch(row, isOn)
{
    const rest = Object.fromEntries(
        Object.entries(row ?? {}).filter(([field]) => field !== config.rowField),
    );
    return isOn
        ? rest
        : {
            ...rest,
            [config.rowField]: false,
        };
}

/**
 * What flipping the stat's On toggle changes: { rules } holds the new row for a base or custom
 * stat, { featureSwitches } the new switches for a feature stat. A locked or hidden stat changes
 * nothing (an empty object).
 */
export function StatToggleChange({
    statId,
    isOn,
    table,
    featureSwitches,
    catalog,
})
{
    const mode = SwitchModeOf(statId, catalog);
    if (!IsSwitchable(mode))
    {
        return {};
    }
    if (mode === catalog.disableModes.feature)
    {
        return {
            featureSwitches: {
                ...featureSwitches,
                [catalog.wired[statId].feature]: isOn,
            },
        };
    }
    return { rules: { [statId]: rowWithSwitch(table?.rules?.[statId], isOn) } };
}

/** The feature switches of the catalog's feature stats, read from the feature catalog. */
export function FeatureSwitchesFromCatalog({
    catalog,
    featureCatalog,
})
{
    const featureStats = Object.values(catalog.wired).filter(
        entry => entry.disable === catalog.disableModes.feature,
    );
    return Object.fromEntries(featureStats.map(entry => [
        entry.feature,
        featureCatalog.features?.[entry.feature]?.[config.rowField] === true,
    ]));
}
