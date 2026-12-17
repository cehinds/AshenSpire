// src/model/validate/triggerChoices.js — effects a card or custom-tag trigger may not use.
// A trigger has no played card to ask the player a question, so the effects that need one are
// refused by name; each action's vocabulary entry lists its refused choosing forms.

import { VOCAB_KINDS, VocabEntry } from '../ruleVocab.js';

const REFUSED_FIELD = 'refusedInTriggers';

/** The refused-effect rule an effect matches ({ op, field, value? }), or null. */
export function RefusedChoiceEffect(effect, vocab)
{
    const rules = VocabEntry(VOCAB_KINDS.actions, effect?.op, vocab)?.[REFUSED_FIELD] ?? [];
    const rule = rules.find((candidate) =>
    {
        return candidate.value === undefined
            ? Boolean(effect[candidate.field])
            : effect[candidate.field] === candidate.value;
    });
    return rule
        ? { op: effect.op, ...rule }
        : null;
}
