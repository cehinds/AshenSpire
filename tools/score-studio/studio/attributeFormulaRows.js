// The pure parts of the formula rows: which keys of a stat's rule row are terms, how a term is
// set or dropped, and how stat ids fall into the configured groups. Keys that are not terms
// (base, min, max, byClass and anything else) are never read or changed here.

function isTermWeight(value)
{
    return Number.isFinite(value) && value !== 0;
}

/** The keys that can be terms of a formula: every attribute id, then the per-level key. */
export function FormulaTermKeys({ attributeIds, perLevelKey })
{
    return [...attributeIds, perLevelKey];
}

/** The terms a row uses, in term-key order; a zero or missing weight is not a term. */
export function FormulaTerms({ row, termKeys })
{
    return termKeys
        .filter(key => isTermWeight(row?.[key]))
        .map(key => (
            {
                key,
                weight: row[key],
            }
        ));
}

/** The term keys the row does not use yet, in term-key order. */
export function UnusedTermKeys({ row, termKeys })
{
    return termKeys.filter(key => !isTermWeight(row?.[key]));
}

function withoutKey(row, key)
{
    const { [key]: removed, ...rest } = row;
    return rest;
}

/**
 * A new row with the term set to the weight. A zero weight drops the key, except for keys the
 * caller lists in keepAtZero, which stay as a zero. Every other key is carried over as it was.
 */
export function SetFormulaTerm({
    row,
    key,
    weight,
    keepAtZero = [],
})
{
    const base = row ?? {};
    if (weight === 0 && !keepAtZero.includes(key))
    {
        return withoutKey(base, key);
    }
    return {
        ...base,
        [key]: weight,
    };
}

/** The min and max style bounds a row sets, as {key, value} in the order of rangeKeys. */
export function RangeEntries({ row, rangeKeys })
{
    return rangeKeys
        .filter(key => Number.isFinite(row?.[key]))
        .map(key => (
            {
                key,
                value: row[key],
            }
        ));
}

function groupEntry(group, ruleIds, isOther)
{
    return {
        id: group.id,
        labelKey: group.labelKey,
        open: group.open,
        isOther,
        ruleIds,
    };
}

/**
 * The stat ids split into the configured groups, in group order. Each id lands in the first
 * group that lists it; ids no group lists go to the other group, which is left out when empty,
 * as is any group with no ids present.
 */
export function GroupRuleIds({
    ruleIds,
    groups,
    otherGroup,
})
{
    const present = new Set(ruleIds);
    const listed = new Set();
    const grouped = groups.map(group =>
    {
        const ids = group.ruleIds.filter(id => present.has(id) && !listed.has(id));
        ids.forEach(id => listed.add(id));
        return groupEntry(group, ids, false);
    });
    const leftover = ruleIds.filter(id => !listed.has(id));
    return [...grouped, groupEntry(otherGroup, leftover, true)]
        .filter(entry => entry.ruleIds.length > 0);
}
