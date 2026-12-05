// The words a card trigger reads in: its event phrase and the once / per-turn tail, from
// studioText/cardTriggers.json. Shared by the card text and the Triggers section.
import { tokenRe } from '../../../src/model/tokens.js';
import { StudioText } from '../studioText.js';

const SENTENCE_TEXT = 'cardTriggers.sentence';
const EVENT_TEXT = 'cardTriggers.events.labels';
const APPLY_STATUS_OP = 'applyStatus';
const DEFAULT_AMOUNT = 1;
const NO_AREA = '';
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

// A trigger's effects read with their own numbers, since the card's tokens bind to its effects.
function literalClause(effect, clauseOf)
{
    const value = effect.op === APPLY_STATUS_OP
        ? effect.stacks
        : effect.amount;
    const shown = typeof value === 'number'
        ? value
        : DEFAULT_AMOUNT;
    return clauseOf(effect, NO_AREA).replace(tokenRe(), shown);
}

/** One sentence per card trigger; clauseOf(effect, area) is the effect text builder's clause. */
export function TriggerSentences(def, clauseOf)
{
    const joiner = StudioText(`${SENTENCE_TEXT}.joiner`);
    return (def.triggers || []).map((trigger) =>
    {
        const effectsText = (trigger.do || [])
            .map((effect) => literalClause(effect, clauseOf))
            .join(joiner);
        return TriggerSentence(trigger, effectsText);
    });
}
