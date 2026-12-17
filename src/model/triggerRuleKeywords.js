// src/model/triggerRuleKeywords.js — the {keyword} each event, predicate and effect of the closed
// trigger vocabulary has in the one-sentence text form. A keyword set in config wins; any other
// reads as its id spaced out (hasStatus -> Has Status), so a new entry needs no word list.
import { triggerRuleText } from '../content/generated/triggerRuleText.js';
import { AttributeTriggerEvents } from './attributeTriggerEvents.js';
import {
    TriggerEffectRows,
    TriggerPredicateRows,
} from './triggerVocabulary.js';

const {
    breakPattern: BREAK_PATTERN,
    breakFlags: BREAK_FLAGS,
    breakReplacement: BREAK_REPLACEMENT,
    separator: WORD_SEPARATOR,
} = triggerRuleText.eventWords;
const WORD_BREAK = new RegExp(BREAK_PATTERN, BREAK_FLAGS);
const WORD_START = 0;
const WORD_REST = 1;

/** An id read as words: hpLost -> Hp Lost. */
export function KeywordOfId(id)
{
    return id
        .replace(WORD_BREAK, BREAK_REPLACEMENT)
        .split(WORD_SEPARATOR)
        .map(word => word.charAt(WORD_START).toUpperCase() + word.slice(WORD_REST))
        .join(WORD_SEPARATOR);
}

function keywordMap(ids, configured = {})
{
    const derived = ids
        .filter(id => !Object.hasOwn(configured, id))
        .map(id => [id, KeywordOfId(id)]);
    return Object.freeze({
        ...configured,
        ...Object.fromEntries(derived),
    });
}

/** Event id to keyword, for every event a rule may wait for and every alias. */
export const EVENT_KEYWORDS = keywordMap(AttributeTriggerEvents(), triggerRuleText.events);

/** Predicate id to keyword. */
export const PREDICATE_KEYWORDS = keywordMap(TriggerPredicateRows().map(row => row.id));

/** Effect opcode to keyword. */
export const EFFECT_KEYWORDS = keywordMap(TriggerEffectRows().map(row => row.id));
