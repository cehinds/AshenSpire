// src/model/triggerRuleVocab.js — what the trigger rule text form reads and writes for one
// attribute's rules: the configured words, plus the attribute a rule's amounts and ifs name.
import { triggerRuleText } from '../content/generated/triggerRuleText.js';
import { EVENT_KEYWORDS } from './triggerRuleKeywords.js';

/** The vocabulary for the rules of one attribute { id, label, shortLabel }. */
export function TriggerRuleVocab(attribute)
{
    return {
        ...triggerRuleText,
        events: EVENT_KEYWORDS,
        attribute: {
            id: attribute.id,
            label: attribute.label,
            shortLabel: attribute.shortLabel,
        },
    };
}
