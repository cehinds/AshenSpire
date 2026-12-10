// src/model/triggerRuleVocab.js — what the trigger rule text form reads and writes for one
// attribute's rules: the configured words, plus the attribute a rule's amounts and ifs name.
import { triggerRuleText } from '../content/generated/triggerRuleText.js';
import { AttributeTriggerEvents } from './attributeTriggerEvents.js';

const {
    breakPattern: BREAK_PATTERN,
    breakFlags: BREAK_FLAGS,
    breakReplacement: BREAK_REPLACEMENT,
    separator: WORD_SEPARATOR,
} = triggerRuleText.eventWords;
const WORD_BREAK = new RegExp(BREAK_PATTERN, BREAK_FLAGS);
const WORD_START = 0;
const WORD_REST = 1;

// An event with no keyword in config reads as its id spaced out: hpLost -> Hp Lost.
function EventKeyword(eventId)
{
    return eventId
        .replace(WORD_BREAK, BREAK_REPLACEMENT)
        .split(WORD_SEPARATOR)
        .map(word => word.charAt(WORD_START).toUpperCase() + word.slice(WORD_REST))
        .join(WORD_SEPARATOR);
}

function EventKeywords()
{
    const derived = Object.fromEntries(
        AttributeTriggerEvents().map(eventId => [eventId, EventKeyword(eventId)]),
    );
    return {
        ...derived,
        ...triggerRuleText.events,
    };
}

/** The vocabulary for the rules of one attribute { id, label, shortLabel }. */
export function TriggerRuleVocab(attribute)
{
    return {
        ...triggerRuleText,
        events: EventKeywords(),
        attribute: {
            id: attribute.id,
            label: attribute.label,
            shortLabel: attribute.shortLabel,
        },
    };
}
