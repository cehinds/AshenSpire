// Changes that touch many rows at once, for the section menus' Enable all and Disable all.
import config from './attributeStatSwitches.json' with { type: 'json' };
import {
    IsStatOn,
    StatToggleChange,
} from './attributeStatSwitches.js';

/** The rules with every one switched on or off; a rule list the page can swap in whole. */
export function RulesWithEnabled(rules, isEnabled)
{
    return (rules ?? []).map(rule => (
        {
            ...rule,
            [config.rowField]: isEnabled,
        }
    ));
}

/** True when some rule is not already at the wanted state. */
export function RulesNeedChange(rules, isEnabled)
{
    return (rules ?? []).some(rule => (rule[config.rowField] !== false) !== isEnabled);
}

function isChange(change)
{
    return Boolean(change.rules || change.featureSwitches);
}

/**
 * What switching every stat in statIds on or off changes, merged into one
 * { rules, featureSwitches } answer like StatToggleChange gives for one; stats already at the
 * wanted state are left out.
 */
export function StatsSwitchChange({
    statIds,
    isOn,
    table,
    featureSwitches,
    catalog,
})
{
    const wanted = statIds.filter(statId => IsStatOn({
        statId,
        table,
        featureSwitches,
        catalog,
    }) !== isOn);
    return wanted.reduce((merged, statId) =>
    {
        const change = StatToggleChange({
            statId,
            isOn,
            table,
            featureSwitches: merged.featureSwitches ?? featureSwitches,
            catalog,
        });
        if (!isChange(change))
        {
            return merged;
        }
        return {
            rules: {
                ...merged.rules,
                ...change.rules,
            },
            featureSwitches: change.featureSwitches ?? merged.featureSwitches,
        };
    }, {});
}
