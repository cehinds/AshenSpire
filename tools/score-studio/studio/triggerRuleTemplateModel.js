// The pure side of the rule template list: the templates on offer (the shipped ones, the ones a
// person saved, and every other rule's sentence), their usage counts, and their order: most
// recently used first, then most often used, then by label.
import config from './triggerRuleTemplates.json' with { type: 'json' };

const PREFIXES = config.idPrefixes;
const ONE = 1;

function idOf(prefix, ...parts)
{
    return [prefix, ...parts].join(config.idJoin);
}

/** The shipped templates as list items: { id, label, text }. */
export function SeededTemplates()
{
    return config.triggerRuleTemplates.map(template => (
        {
            ...template,
            id: idOf(PREFIXES.seeded, template.id),
        }
    ));
}

/** The templates a person saved (stored entries), as list items. */
export function UserTemplates(stored)
{
    return (Array.isArray(stored) ? stored : []).map(template => (
        {
            ...template,
            id: idOf(PREFIXES.user, template.id),
        }
    ));
}

/** A rule as a list item labelled with its attribute and name; text is its sentence. */
export function RuleTemplate(attribute, rule, text)
{
    return {
        id: idOf(PREFIXES.rule, attribute.id, rule.id),
        label: [attribute.label, rule.name].join(config.labelJoin),
        text,
    };
}

/** The stored list with the rule's text added as a template (an old one with that text goes). */
export function WithUserTemplate(stored, template, now)
{
    const kept = (Array.isArray(stored) ? stored : [])
        .filter(entry => entry.text !== template.text);
    return [
        ...kept,
        {
            id: String(now),
            label: template.label,
            text: template.text,
        },
    ];
}

/** The usage with one more use of the item. */
export function WithUsage(usage, id, now)
{
    const before = usage[id] ?? config.noUsage;
    return {
        ...usage,
        [id]: {
            count: before.count + ONE,
            last: now,
        },
    };
}

/** The items in order, each with how many times it was used. */
export function RankTemplates(items, usage)
{
    const usageOf = item => usage[item.id] ?? config.noUsage;
    return items
        .map(item => (
            {
                ...item,
                used: usageOf(item).count,
                last: usageOf(item).last,
            }
        ))
        .sort((left, right) => (
            (right.last - left.last)
            || (right.used - left.used)
            || left.label.localeCompare(right.label)
        ));
}
