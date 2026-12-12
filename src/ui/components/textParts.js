// The text sections of a card face as selectable parts, and which rule governs one. Pure data in,
// data out: Studio draws the outlines and the panel, this says what each part is.
import { MatchingRules } from './textRules.js';

/**
 * The parts Studio lets you select for the text sections.
 * @param {object} textRules The text rules (sections, parts).
 * @returns {object[]} One part per active section: id, label, selector, the panel section it
 *   opens and its kind.
 */
export function TextPartsOf(textRules)
{
  const { panelSection, kind } = textRules.parts;

  return textRules.sections
    .filter((section) => section.active)
    .map((section) => ({
      id: section.id,
      label: section.label,
      selector: section.selector,
      section: panelSection,
      kind,
    }));
}

/**
 * The rule that decides a section's typography on a card type: the most specific match.
 * @param {object} textRules The text rules.
 * @param {string} sectionId A section id.
 * @param {string} cardType A card type id, or blank.
 * @returns {number} The rule's index in textRules.rules, or -1 when only global applies.
 */
export function GoverningRuleIndex(textRules, sectionId, cardType, cardId = '')
{
  const matching = MatchingRules(sectionId, cardType, textRules, cardId);
  const governing = matching.at(-1);

  return textRules.rules.indexOf(governing);
}

/**
 * A new rule that targets the selected sections, for "+ Rule for ...".
 * @param {object} textRules The text rules (targets names).
 * @param {string[]} sectionIds The selected section ids.
 * @param {string[]} cardTypes Card types to name; none means every type.
 * @returns {object} The rule, with its targets filled in.
 */
export function RuleForSections(textRules, sectionIds, cardTypes = [])
{
  const names = textRules.targets;

  return {
    targets: {
      [names.sections]: sectionIds,
      [names.cardTypes]: cardTypes,
    },
  };
}
