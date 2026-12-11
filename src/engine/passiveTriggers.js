// Passive triggers: a trigger on the passive event is not fired by anything. Its modifier
// effects are read as entity modifiers, each gated by the trigger's own condition, so one
// Triggers editor authors both what happens on an event and what a carrier changes while held.
import { passiveRules as config } from '../content/generated/passiveRules.js';

function isPassive(trigger)
{
    return trigger?.on === config.event;
}

function targetOf(effect)
{
    return effect.modifies === config.attributeTarget
        ? `${config.statPrefix}${effect.attribute}`
        : effect.modifies;
}

function modifierOf(trigger, effect)
{
    return {
        target: targetOf(effect),
        op: config.modifierOp,
        amount: effect.amount,
        ...(trigger.if
            ? { if: trigger.if }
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
            .filter(effect => effect.op === config.effectOp)
            .map(effect => modifierOf(trigger, effect)));
}
