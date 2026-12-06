// src/model/validate/triggerChoices.js — effects a card or custom-tag trigger may not use.
// A trigger has no played card to ask the player a question, so the effects that need one are
// refused by name; the list is balance.combatRules.cardTriggers.refusedEffects.

import { balance } from '../../content/balance.js';

/** The refused-effect rule an effect matches ({ op, field, value? }), or null. */
export function RefusedChoiceEffect(effect, rules = balance.combatRules.cardTriggers.refusedEffects)
{
    return rules.find((rule) =>
    {
        if (effect?.op !== rule.op)
        {
            return false;
        }
        return rule.value === undefined
            ? Boolean(effect[rule.field])
            : effect[rule.field] === rule.value;
    }) ?? null;
}
