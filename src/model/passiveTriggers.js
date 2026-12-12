// Passive triggers: a trigger on the passive event is not fired by anything. Its modifier
// effects are read as entity modifiers, each gated by the trigger's own condition, so one
// Triggers editor authors both what happens on an event and what a carrier changes while held.
// The event, op and field names are the vocabulary's contract codes (rules/vocab).

import { attributeTriggersConfig } from '../content/generated/attributeTriggersConfig.js';
import { effectGrammarConfig } from '../content/generated/effectGrammarConfig.js';
import { VOCAB_KINDS, VocabEntry } from './ruleVocab.js';

const PASSIVE_EVENT = 'passive';
const MODIFIER_OP = 'modifier';
const ADD_OPERATOR = 'add';
const ATTRIBUTE_TARGET = 'attribute';
const STAT_PREFIX = 'stat.';

const FIRST_FIELD = 0;
const PREDICATE_KEY = effectGrammarConfig.fields.predicateKey;
const ALL_ID = attributeTriggersConfig.combinators.all;
const ALL_LIST_FIELD = VocabEntry(VOCAB_KINDS.conditions, ALL_ID).fields[FIRST_FIELD];

function isPassive(trigger)
{
    return trigger?.on === PASSIVE_EVENT;
}

function targetOf(effect)
{
    return effect.modifies === ATTRIBUTE_TARGET
        ? `${STAT_PREFIX}${effect.attribute}`
        : effect.modifies;
}

// A modifier that names no combine mode keeps the older add op, so existing carriers read as before.
function stackingOf(effect)
{
    return {
        ...(effect.combine
            ? { combine: effect.combine }
            : { op: ADD_OPERATOR }),
        ...(effect.priority === undefined
            ? {}
            : { priority: effect.priority }),
    };
}

// The trigger's condition and the effect's own both gate the modifier; the grammar's all joins them.
function conditionOf(trigger, effect)
{
    const conditions = [trigger.if, effect.if].filter(Boolean);
    return conditions.length > 1
        ? { [PREDICATE_KEY]: ALL_ID, [ALL_LIST_FIELD]: conditions }
        : conditions[FIRST_FIELD];
}

function modifierOf(trigger, effect)
{
    const condition = conditionOf(trigger, effect);
    return {
        target: targetOf(effect),
        ...stackingOf(effect),
        amount: effect.amount,
        ...(condition
            ? { if: condition }
            : {}),
    };
}

/** The triggers that listen on the event bus: everything but the passive ones. */
export function BusTriggersOf(triggers)
{
    return (triggers || []).filter(trigger => !isPassive(trigger));
}

/** The entity modifiers the passive triggers' modifier effects stand for. */
export function PassiveModifiersOf(triggers)
{
    return (triggers || [])
        .filter(isPassive)
        .flatMap(trigger => (trigger.do || [])
            .filter(effect => effect.op === MODIFIER_OP)
            .map(effect => modifierOf(trigger, effect)));
}
