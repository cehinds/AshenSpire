// Which text rule governs a part, whether it also governs parts that are not being edited, and the
// narrower rule (this section on this card type only) an edit can land on instead.
import { MatchingRules } from '../ui/components/textRules.js';

function targetsOf(rule, textRules)
{
    const names = textRules.targets;
    return {
        sectionIds: rule.targets?.[names.sections] ?? [],
        cardTypes: rule.targets?.[names.cardTypes] ?? [],
    };
}

function sameSet(left, right)
{
    return left.length === right.length && left.every((item) => right.includes(item));
}

/**
 * The shared rule an edit of this part would change, or null when the rule governs only the
 * selected sections on this card type (or only global governs).
 * @param {object} textRules The text rules.
 * @param {string} sectionId The part's section.
 * @param {string} cardType The card's type, or blank.
 * @param {string[]} selectedIds The selected sections.
 * @returns {{index: number, sectionIds: string[], cardTypes: string[]}|null}
 */
export function SharedRuleInfo(textRules, sectionId, cardType, selectedIds)
{
    const governing = MatchingRules(sectionId, cardType, textRules).at(-1);
    if (!governing)
    {
        return null;
    }
    const { sectionIds, cardTypes } = targetsOf(governing, textRules);
    const outsideSections = sectionIds.some((id) => !selectedIds.includes(id));
    const outsideTypes = cardTypes.length === 0
        || cardTypes.some((type) => type !== cardType);
    return outsideSections || outsideTypes
        ? {
            index: textRules.rules.indexOf(governing),
            sectionIds,
            cardTypes,
        }
        : null;
}

/** The index of a rule that targets exactly this section and this card type, or -1. */
export function NarrowRuleIndex(textRules, sectionId, cardType)
{
    return textRules.rules.findIndex((rule) =>
    {
        const { sectionIds, cardTypes } = targetsOf(rule, textRules);
        return sameSet(sectionIds, [sectionId]) && sameSet(cardTypes, [cardType]);
    });
}

/** The labels of the sections a rule targets, for the notice. */
export function RuleSectionLabels(textRules, sectionIds)
{
    return sectionIds.map((id) => textRules.sections.find((section) => section.id === id)?.label
        ?? id);
}
