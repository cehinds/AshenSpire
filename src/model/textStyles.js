// Named text styles: a text rule's name is its style name. This names an unnamed rule from the
// sections it targets, sums a style up in a short line, and copies a part's current look into a
// new style. Pure data in, data out.
import { LookUpPath } from './valuePath.js';

function isSet(value)
{
    return value !== undefined && value !== null && value !== '';
}

function sectionLabelOf(sections, id)
{
    return sections.find((section) => section.id === id)?.label ?? id;
}

/**
 * A rule's style name: its own label, else the labels of its sections, else a numbered name.
 * @param {object} rule The rule.
 * @param {number} index The rule's place in the list.
 * @param {object} context { sections, targetsKey, sectionsKey, joiner, unnamed }.
 * @returns {string} The name to show.
 */
export function StyleName(rule, index, context)
{
    if (isSet(rule.label))
    {
        return rule.label;
    }
    const ids = rule[context.targetsKey]?.[context.sectionsKey] ?? [];
    if (!ids.length)
    {
        return context.unnamed.replace(context.numberToken, String(index + 1));
    }

    return ids.map((id) => sectionLabelOf(context.sections, id)).join(context.joiner);
}

/**
 * A short line saying what a style sets, such as "serif · 700 · 1.15x".
 * @param {object} rule The rule.
 * @param {object[]} parts { key, template } per setting shown, in order; template has {value}.
 * @param {object} words { joiner, valueToken, none }.
 * @returns {string} The summary, or words.none when the style sets nothing shown.
 */
export function StyleSummary(rule, parts, words)
{
    const shown = parts
        .filter((part) => isSet(LookUpPath(rule, part.key).value))
        .map((part) => part.template.replace(words.valueToken, String(rule[part.key])));

    return shown.length
        ? shown.join(words.joiner)
        : words.none;
}

/**
 * A new style for the selected sections that starts from what those parts look like now.
 * @param {object} plan { label, sectionIds, cardTypes, cardIds, current, copyFields, targets }.
 *   `current` is the resolved fields in force for the part; `inherit` lists values that mean
 *   "no value" and are not copied; `targets` names the target keys.
 * @returns {object} The rule to add.
 */
export function StyleFromPart(plan)
{
    const { label, sectionIds, cardTypes, cardIds, current, copyFields, targets, inherit = [] } = plan;
    const copied = Object.fromEntries(copyFields
        .filter((key) => isSet(current[key]) && !inherit.includes(current[key]))
        .map((key) => [key, current[key]]));

    return {
        label,
        [targets.holder]: {
            [targets.sections]: sectionIds,
            [targets.cardTypes]: cardTypes,
            [targets.cardIds]: cardIds,
        },
        ...copied,
    };
}
