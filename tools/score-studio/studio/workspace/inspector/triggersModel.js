// The adapter for the Triggers section: the card's own triggers as the rows the section draws
// (event, its first effect, amount, target, the once and per-turn switches). It reads the card
// and changes nothing.
import inspector from '../config/inspector.json' with { type: 'json' };
import triggerConfig from '../../config/cardTriggers.json' with { type: 'json' };
import { Capitalise } from '../../studioCore.js';
import { VOCAB_KINDS, VocabEntries } from '../../../../../src/model/ruleVocab.js';
import { IfPredicates, TagFilterKind, TriggerEventPhrase } from '../../triggerWords.js';
import { EffectName, StatusName, TargetName } from './effectsViewModel.js';

const { effects } = inspector;
const { flags, text } = triggerConfig;

/** The events + Add offers, as { value, label }, in the events vocabulary's picker order. */
export function TriggerEventChoices()
{
    return VocabEntries(VOCAB_KINDS.events)
        .filter((entry) => entry.pickerOrder !== undefined)
        .sort((first, second) => first.pickerOrder - second.pickerOrder)
        .map((entry) => (
            {
                value: entry.id,
                label: Capitalise(TriggerEventPhrase(entry.id)),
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
    const isNumber = Number.isFinite(raw);
    return {
        field,
        value: isNumber
            ? raw
            : null,
        text: String(raw),
        editable: isNumber,
    };
}

function effectPart(effect, doIndex)
{
    const isStatus = effect.op === effects.statusOp;
    const hasTarget = effect.target !== undefined;
    return {
        doIndex,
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
            : text.noArea,
    };
}

// The tag filters among a trigger's conditions, with where each sits in the condition list.
function filtersOf(trigger)
{
    return IfPredicates(trigger)
        .map((predicate, position) => (
            {
                position,
                kind: TagFilterKind(predicate),
                tag: predicate.tag,
            }
        ))
        .filter((filter) => filter.kind !== undefined);
}

function rowOf(trigger, index)
{
    return {
        index,
        eventId: trigger.on,
        eventText: Capitalise(TriggerEventPhrase(trigger.on)),
        effects: (trigger.do || []).map(effectPart),
        filters: filtersOf(trigger),
        once: Boolean(trigger[flags.once]),
        perTurn: trigger[flags.perTurn] != null,
    };
}

/** One row per trigger the card carries; none for no card. */
export function TriggerRows(def)
{
    return (def?.triggers || []).map(rowOf);
}
