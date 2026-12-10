// src/model/triggerRuleVocab.js — what the trigger rule text form reads and writes for one
// attribute's rules: the configured words, plus the attribute a rule's amounts and ifs name.
import { triggerRuleText } from '../content/generated/triggerRuleText.js';
import { ActionFormulaVocab } from './actionFormula.js';
import { EVENT_KEYWORDS } from './triggerRuleKeywords.js';

/**
 * The vocabulary for the rules of one attribute { id, label, shortLabel }. A formula amount may
 * name any of `attributes` (default: just this one), the level and the derived stats.
 */
export function TriggerRuleVocab(attribute, attributes = [attribute])
{
    return {
        ...triggerRuleText,
        events: EVENT_KEYWORDS,
        formula: ActionFormulaVocab(attributes),
        attribute: {
            id: attribute.id,
            label: attribute.label,
            shortLabel: attribute.shortLabel,
        },
    };
}
