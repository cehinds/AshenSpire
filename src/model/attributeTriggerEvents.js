// src/model/attributeTriggerEvents.js — the events an attribute's triggered rule may wait for:
// the game's closed trigger events (SPEC §3.10) narrowed by the selection in config.
import { attributeTriggersConfig } from '../content/generated/attributeTriggersConfig.js';
import { VOCAB_KINDS, VocabEntries } from './ruleVocab.js';

const {
    sources: ALLOWED_SOURCES,
    refusedFlags: REFUSED_FLAGS,
} = attributeTriggersConfig.eventSelection;

function isAllowed(entry)
{
    const refused = REFUSED_FLAGS.some(flag => entry.flags?.[flag] === true);
    return ALLOWED_SOURCES.includes(entry.source) && !refused;
}

/** The event ids an attribute rule may name in a WHEN, in the vocabulary's order. */
export function AttributeTriggerEvents()
{
    return VocabEntries(VOCAB_KINDS.events)
        .filter(isAllowed)
        .map(entry => entry.id);
}
