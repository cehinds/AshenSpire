// The pure side of the rule template list: the templates on offer (the config list, which holds
// the shipped and the saved ones, and every other rule's sentence), their usage counts, and
// their order: most recently used first, then most often used, then by label.
import config from './triggerRuleTemplates.json' with { type: 'json' };

const PREFIXES = config.idPrefixes;
const ONE = 1;

function idOf(prefix, ...parts)
{
    return [prefix, ...parts].join(config.idJoin);
}

/** The templates of the config list (the shipped ones and the ones saved) as list items. */
export function ConfiguredTemplates(list)
{
    return list.map(template => (
        {
            ...template,
            id: idOf(PREFIXES.template, template.id),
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

/** The config list with the rule's text added as a template (an old one with that text goes). */
export function WithTemplate(list, template, now)
{
    const kept = list.filter(entry => entry.text !== template.text);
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
