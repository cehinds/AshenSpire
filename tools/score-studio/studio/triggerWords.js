// The words a card trigger reads in: its event phrase and the once / per-turn tail, from
// studioText/cardTriggers.json. Shared by the card text and the Triggers section.
import triggerConfig from './config/cardTriggers.json' with { type: 'json' };
import inspector from './workspace/config/inspector.json' with { type: 'json' };
import { ExpandCustomTags } from '../../../src/model/customTags.js';
import { tokenRe } from '../../../src/model/tokens.js';
import { StudioText } from '../studioText.js';

const { text, flags } = triggerConfig;
const { words, tokens } = text;
const camelBoundary = new RegExp(text.camel.pattern, text.camel.flags);

function path(...parts)
{
    return parts.join(text.pathSeparator);
}

function sentenceWord(wordId, wordTokens)
{
    return StudioText(path(text.sentencePath, wordId), wordTokens);
}

function splitIdWords(eventId)
{
    return String(eventId)
        .replace(camelBoundary, text.camel.replacement)
        .toLowerCase();
}

/** The phrase that follows "When" for an engine event id; unlabelled ids read as words. */
export function TriggerEventPhrase(eventId)
{
    const key = path(text.eventsPath, eventId);
    const phrase = StudioText(key);
    return phrase === key
        ? splitIdWords(eventId)
        : phrase;
}

/** The words that close a trigger's sentence: once per combat, per-turn limit; empty for neither. */
export function TriggerLimitWords(trigger)
{
    const closing = [];
    if (trigger[flags.once])
    {
        closing.push(sentenceWord(words.once));
    }
    if (trigger[flags.perTurn] != null)
    {
        closing.push(sentenceWord(words.limitPerTurn, { [tokens.count]: trigger[flags.perTurn] }));
    }
    return closing.join(sentenceWord(words.joiner));
}

/** A trigger's sentence from its event words and its already-written effect clauses. */
export function TriggerSentence(trigger, effectsText)
{
    const sentence = sentenceWord(
        words.when,
        {
            [tokens.event]: TriggerEventPhrase(trigger.on),
            [tokens.effects]: effectsText,
        },
    );
    return [
        sentence,
        TriggerLimitWords(trigger),
    ].filter(Boolean).join(sentenceWord(words.joiner));
}

// A trigger's effects read with their own numbers, since the card's tokens bind to its effects.
function literalClause(effect, clauseOf)
{
    const value = effect.op === inspector.effects.statusOp
        ? effect.stacks
        : effect.amount;
    const shown = Number.isFinite(value)
        ? value
        : text.defaultAmount;
    return clauseOf(effect, text.noArea).replace(tokenRe(), shown);
}

/** One sentence per trigger a card carries, its own and its custom tags'; clauseOf(effect, area) is the effect text builder's clause. */
export function TriggerSentences(def, clauseOf)
{
    const joiner = sentenceWord(words.joiner);
    return (ExpandCustomTags(def).triggers || []).map((trigger) =>
    {
        const effectsText = (trigger.do || [])
            .map((effect) => literalClause(effect, clauseOf))
            .join(joiner);
        return TriggerSentence(trigger, effectsText);
    });
}
