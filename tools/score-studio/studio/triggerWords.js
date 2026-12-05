// The words a card trigger reads in: its event phrase and the once / per-turn tail, from
// studioText/cardTriggers.json. Shared by the card text and the Triggers section.
import { StudioText } from '../studioText.js';

const SENTENCE_TEXT = 'cardTriggers.sentence';
const EVENT_TEXT = 'cardTriggers.events.labels';
const CAMEL_BOUNDARY = /([a-z0-9])([A-Z])/g;
const WORD_GAP = '$1 $2';

function splitIdWords(eventId)
{
    return String(eventId)
        .replace(CAMEL_BOUNDARY, WORD_GAP)
        .toLowerCase();
}

/** The phrase that follows "When" for an engine event id; unlabelled ids read as words. */
export function TriggerEventPhrase(eventId)
{
    const phrase = StudioText(`${EVENT_TEXT}.${eventId}`);
    return phrase === `${EVENT_TEXT}.${eventId}`
        ? splitIdWords(eventId)
        : phrase;
}

/** The words that close a trigger's sentence: once per combat, per-turn limit; '' for neither. */
export function TriggerLimitWords(trigger)
{
    const words = [];
    if (trigger.once)
    {
        words.push(StudioText(`${SENTENCE_TEXT}.once`));
    }
    if (trigger.limitPerTurn != null)
    {
        words.push(StudioText(`${SENTENCE_TEXT}.limitPerTurn`, { count: trigger.limitPerTurn }));
    }
    return words.join(StudioText(`${SENTENCE_TEXT}.joiner`));
}

/** A trigger's sentence from its event words and its already-written effect clauses. */
export function TriggerSentence(trigger, effectsText)
{
    const sentence = StudioText(
        `${SENTENCE_TEXT}.when`,
        {
            event: TriggerEventPhrase(trigger.on),
            effects: effectsText,
        },
    );
    return [
        sentence,
        TriggerLimitWords(trigger),
    ].filter(Boolean).join(StudioText(`${SENTENCE_TEXT}.joiner`));
}
