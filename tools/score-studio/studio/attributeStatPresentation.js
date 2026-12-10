// The stat rows' labels, order and group come from the table's own presentation block, so a
// stat added to the table shows up in every list without a Studio edit.
import config from './attributeStatPresentation.json' with { type: 'json' };

const FIELDS = config.fields;

function presentationOf(table)
{
    return table?.presentation || {};
}

function orderOf(entry)
{
    return Number.isFinite(entry?.[FIELDS.order])
        ? entry.order
        : Number.MAX_SAFE_INTEGER;
}

function labelsBy(table, field)
{
    return Object.fromEntries(Object.entries(presentationOf(table)).map(([statId, entry]) => [
        statId,
        entry[field] || statId,
    ]));
}

/** The long label of every presented stat, by stat id. */
export function StatLabels(table)
{
    return labelsBy(table, FIELDS.label);
}

/** The short label of every presented stat, by stat id. */
export function StatShortLabels(table)
{
    return labelsBy(table, FIELDS.shortLabel);
}

/** Rule ids in presentation order, then any rule without a presentation row in table order. */
export function PresentedRuleIds(table)
{
    const presentation = presentationOf(table);
    const presented = Object.keys(presentation)
        .sort((first, second) => orderOf(presentation[first]) - orderOf(presentation[second]));
    const unpresented = Object.keys(table?.rules || {})
        .filter(statId => !Object.hasOwn(presentation, statId));
    return [...new Set([...presented, ...unpresented])];
}

/** The configured group definitions, each given the ids whose presentation names its group. */
export function GroupsWithRuleIds({
    table,
    groups,
})
{
    const presentation = presentationOf(table);
    const ordered = PresentedRuleIds(table);
    return groups.map(group => (
        {
            ...group,
            ruleIds: ordered.filter(statId => presentation[statId]?.[FIELDS.group] === group.id),
        }
    ));
}
