// The adapter for the Triggers section: the card's own triggers as the rows the section draws
// (event, its first effect, amount, target, the once and per-turn switches). It reads the card
// and changes nothing.
import inspector from '../config/inspector.json' with { type: 'json' };
import triggerConfig from '../../config/cardTriggers.json' with { type: 'json' };
import { Capitalise } from '../../studioCore.js';
import { TriggerEventPhrase } from '../../triggerWords.js';
import { EffectName, StatusName, TargetName } from './effectsViewModel.js';

const { effects } = inspector;
const FIRST = 0;
const NO_EXTRA = 0;

/** The events + Add offers, as { value, label } in the config's order. */
export function TriggerEventChoices()
{
    return triggerConfig.pickerOrder.map((eventId) => (
        {
            value: eventId,
            label: Capitalise(TriggerEventPhrase(eventId)),
        }
    ));
}

function countOf(effect)
{
    const isStatus = effect.op === effects.statusOp;
    const field = isStatus
        ? effects.stacksField
        : effects.amountField;
    const raw = effect[field];
    if (raw === undefined)
    {
        return null;
    }
    const isNumber = typeof raw === 'number' && Number.isFinite(raw);
    return {
        field,
        value: isNumber
            ? raw
            : null,
        text: String(raw),
        editable: isNumber,
    };
}

function effectPart(effect)
{
    if (!effect)
    {
        return null;
    }
    const isStatus = effect.op === effects.statusOp;
    const hasTarget = effect.target !== undefined;
    return {
        id: isStatus
            ? effect.status
            : effect.op,
        isStatus,
        name: isStatus
            ? StatusName(effect.status)
            : EffectName(effect.op),
        count: countOf(effect),
        target: hasTarget
            ? effect.target
            : null,
        targetText: hasTarget
            ? TargetName(effect.target)
            : '',
    };
}

function rowOf(trigger, index)
{
    const effectList = trigger.do || [];
    return {
        index,
        eventId: trigger.on,
        eventText: Capitalise(TriggerEventPhrase(trigger.on)),
        effect: effectPart(effectList[FIRST]),
        extra: Math.max(NO_EXTRA, effectList.length - 1),
        once: Boolean(trigger.once),
        perTurn: trigger.limitPerTurn != null,
    };
}

/** One row per trigger the card carries; none for no card. */
export function TriggerRows(def)
{
    return (def?.triggers || []).map(rowOf);
}
