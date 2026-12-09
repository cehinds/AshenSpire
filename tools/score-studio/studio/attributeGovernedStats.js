// Which derived stats an attribute governs. A stat row governs by a numeric weight keyed by the
// attribute id; the byClass sub-rows are left to the formula table.

function hasWeight(row, attributeId)
{
    return Number.isFinite(row?.[attributeId]);
}

function withoutWeight(row, attributeId)
{
    const { [attributeId]: removed, ...rest } = row;
    return rest;
}

/** The stat ids whose rule row carries a numeric weight for the attribute. */
export function GovernedStats(rules, attributeId)
{
    return Object.keys(rules ?? {}).filter(statId => hasWeight(rules[statId], attributeId));
}

function nextRow(
    row,
    attributeId,
    wanted,
    defaultWeight,
)
{
    const governed = hasWeight(row, attributeId);
    if (wanted && !governed)
    {
        return {
            ...row,
            [attributeId]: defaultWeight,
        };
    }
    if (!wanted && governed)
    {
        return withoutWeight(row, attributeId);
    }
    return row;
}

/**
 * A new rules map where the attribute governs exactly the listed stats: a stat gaining it gets
 * the default weight, one losing it drops the weight, every other row is kept as it was.
 */
export function SetGovernedStats(
    rules,
    attributeId,
    statIds,
    defaultWeight,
)
{
    const wantedIds = new Set(statIds);
    return Object.fromEntries(
        Object.entries(rules ?? {}).map(([statId, row]) => [
            statId,
            nextRow(
                row,
                attributeId,
                wantedIds.has(statId),
                defaultWeight,
            ),
        ]),
    );
}

/**
 * The chip a governed stat shows: its short label, the attribute's weight on it, and a hover
 * title built by formatTip(longLabel, weight).
 */
export function GovernsChipContent({
    item,
    rules,
    attributeId,
    shortLabels,
    formatTip,
})
{
    const weight = rules?.[item.id]?.[attributeId];
    const hasNumber = Number.isFinite(weight);
    return {
        label: shortLabels?.[item.id] || item.label,
        detail: hasNumber
            ? String(weight)
            : '',
        title: hasNumber
            ? formatTip(item.label, weight)
            : item.label,
    };
}
