// The Triggers section's edits. Each change is a plain function of the card definition, so a
// test can drive it; the wrappers run it through Studio's own edit path (history, draft, the
// card's text and score) like the Effects section does.
import inspector from '../config/inspector.json' with { type: 'json' };
import triggerConfig from '../../config/cardTriggers.json' with { type: 'json' };
import { MutateSelectedCard } from '../../cardEdit.js';
import { AddFeatureTo } from '../../cardFeatureEdits.js';
import { WithCardSelected } from './cardFieldEdits.js';

const { triggersSection } = inspector;
const KIND_SEPARATOR = ':';
const NO_COUNT = 0;

/** The count a typed one becomes: whole, and inside the field's range. */
export function ClampTriggerCount(field, value)
{
    const { min, max } = triggersSection.ranges[field];
    const whole = Math.round(Number(value) || NO_COUNT);
    return Math.min(max, Math.max(min, whole));
}

// The effect Studio's Add feature list would add to this card, built on a copy.
function newEffectFor(def, featureValue)
{
    const at = featureValue.indexOf(KIND_SEPARATOR);
    const scratch = {
        ...def,
        effects: [...(def.effects || [])],
        keywords: [...(def.keywords || [])],
        tags: [...(def.tags || [])],
    };
    AddFeatureTo(scratch, {
        kind: featureValue.slice(0, at),
        key: featureValue.slice(at + KIND_SEPARATOR.length),
    });
    return scratch.effects.at(-1);
}

function presetFor(eventId)
{
    const preset = triggerConfig.eventIf[eventId];
    return preset
        ? { if: structuredClone(preset) }
        : {};
}

/** Adds a trigger on the event whose effect is the Add feature list's pick. */
export function AddTriggerTo(def, eventId, featureValue)
{
    def.triggers ||= [];
    def.triggers.push({
        on: eventId,
        ...presetFor(eventId),
        do: [newEffectFor(def, featureValue)],
    });
}

/** Removes a trigger; a card left with none drops the key. */
export function RemoveTriggerFrom(def, index)
{
    def.triggers.splice(index, 1);
    if (!def.triggers.length)
    {
        delete def.triggers;
    }
}

/** Points a trigger at another event and gives it that event's own preset condition. */
export function SetTriggerEvent(def, index, eventId)
{
    const trigger = def.triggers[index];
    delete trigger.if;
    Object.assign(trigger, {
        on: eventId,
        ...presetFor(eventId),
    });
}

/** Sets the count (amount or stacks) of the trigger's first effect. */
export function SetTriggerCount(def, index, field, value)
{
    def.triggers[index].do[0][field] = ClampTriggerCount(field, value);
}

/** Sets the target of the trigger's first effect. */
export function SetTriggerTarget(def, index, target)
{
    def.triggers[index].do[0].target = target;
}

/** Switches the trigger's first status effect to another status. */
export function SetTriggerStatus(def, index, status)
{
    def.triggers[index].do[0].status = status;
}

function toggleFlag(trigger, key, value)
{
    if (trigger[key] == null || trigger[key] === false)
    {
        trigger[key] = value;
        return;
    }
    delete trigger[key];
}

/** Switches once-per-combat on or off. */
export function ToggleTriggerOnce(def, index)
{
    toggleFlag(def.triggers[index], 'once', true);
}

/** Switches the per-turn limit on (the configured number) or off. */
export function ToggleTriggerPerTurn(def, index)
{
    toggleFlag(def.triggers[index], 'limitPerTurn', triggerConfig.newTrigger.limitPerTurn);
}

function onCard(cardId, change)
{
    WithCardSelected(cardId, () => MutateSelectedCard(change));
}

/** Every edit the Triggers section makes, by action id; each names its card. */
export const TriggerEdits = Object.freeze({
    add: (cardId, eventId, featureValue) =>
        onCard(cardId, (def) => AddTriggerTo(def, eventId, featureValue)),
    remove: (cardId, index) => onCard(cardId, (def) => RemoveTriggerFrom(def, index)),
    setEvent: (cardId, index, eventId) =>
        onCard(cardId, (def) => SetTriggerEvent(def, index, eventId)),
    setCount: (cardId, index, field, value) =>
        onCard(cardId, (def) => SetTriggerCount(def, index, field, value)),
    setTarget: (cardId, index, target) =>
        onCard(cardId, (def) => SetTriggerTarget(def, index, target)),
    setStatus: (cardId, index, status) =>
        onCard(cardId, (def) => SetTriggerStatus(def, index, status)),
    toggleOnce: (cardId, index) => onCard(cardId, (def) => ToggleTriggerOnce(def, index)),
    togglePerTurn: (cardId, index) => onCard(cardId, (def) => ToggleTriggerPerTurn(def, index)),
});
