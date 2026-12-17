// Says where a text part's look comes from, for the part panel and for the form's value-source
// tags: the rule that governs the part on a card type, or the global settings.
import config from './textRuleSource.json' with { type: 'json' };
import {
    GoverningRuleIndex,
    RulesInForce,
    StyleName,
    StyleSummary,
} from '../engineAdapter.js';

const { words, scopes, tokens } = config;

function nameOf(textRules, index)
{
    const names = textRules.targets;

    return StyleName(textRules.rules[index], index, {
        sections: textRules.sections,
        targetsKey: config.paths.targets,
        sectionsKey: names.sections,
        joiner: config.style.joiner,
        unnamed: config.style.unnamed,
        numberToken: config.style.numberToken,
    });
}

function labelOf(textRules, index)
{
    return words.rule.replace(tokens.name, nameOf(textRules, index));
}

/** A rule's style name, such as "Reminder". */
export function RuleName(index)
{
    return nameOf(RulesInForce(), index);
}

/** One line on what a rule sets, such as "serif · 700 · 1.15x". */
export function RuleSummary(index)
{
    const rule = RulesInForce().rules[index];

    return StyleSummary(rule, config.style.summaryParts, {
        joiner: config.style.summaryJoiner,
        valueToken: config.style.valueToken,
        none: config.style.none,
    });
}

function sourceAt(textRules, index)
{
    if (index === config.none)
    {
        return {
            scope: scopes.global,
            ruleIndex: config.none,
            label: words.global,
        };
    }

    return {
        scope: scopes.rule,
        ruleIndex: index,
        label: labelOf(textRules, index),
    };
}

/**
 * The text rule that governs a part of a card.
 * @param {string} cardId The card's id (kept for the callers; the rule depends on its type).
 * @param {string} partId A text section id such as keyword or reminder.
 * @param {string} cardType The card's type id, or blank for every type.
 * @returns {{scope: string, ruleIndex: number, label: string}} The governing rule or global.
 */
export function TextRuleSource(cardId, partId, cardType = config.blank)
{
    const textRules = RulesInForce();

    return sourceAt(textRules, GoverningRuleIndex(textRules, partId, cardType));
}

/** A rule's display name, such as "Rule: Reminder". */
export function RuleLabel(index)
{
    return sourceAt(RulesInForce(), index).label;
}

/**
 * The value-source tag for one field of the part panel or the Text layout form.
 * @param {string} sectionId The section the field is in.
 * @param {string} entryKey The entry (unused; Text layout has one).
 * @param {string} fieldPath A path such as textRules.rules.2.sizeScale or textRules.global.x.
 * @returns {{label: string, inherited: *, value: *}|null} null when the path is not a text rule.
 */
export function TextFieldSource(sectionId, entryKey, fieldPath)
{
    const textRules = RulesInForce();
    const { root, rules, global, join } = config.paths;
    const parts = fieldPath.split(join);
    const [head, group, index, ...rest] = parts;
    if (head !== root || (group !== rules && group !== global))
    {
        return null;
    }
    const isGlobal = group === global;
    const ruleNumber = Number(index);
    if (!isGlobal && !textRules.rules[ruleNumber])
    {
        return null;
    }
    const key = isGlobal
        ? [index, ...rest].join(join)
        : rest.join(join);
    if (!key)
    {
        return null;
    }
    const own = isGlobal
        ? textRules.global[key]
        : textRules.rules[ruleNumber]?.[key];
    const inherited = isGlobal
        ? undefined
        : textRules.global[key];

    return {
        label: isGlobal
            ? words.global
            : labelOf(textRules, ruleNumber),
        inherited,
        value: own,
    };
}
