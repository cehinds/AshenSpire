// The Triggers editor's edits. Each change is a plain function of the record's definition (a
// card, a custom tag), so tests and Undo/Apply drive it cleanly through one mutation path.
import triggerConfig from '../../config/cardTriggers.json' with { type: 'json' };
import { AddFeatureTo } from '../../cardFeatureEdits.js';
import {
    AttributeLabel,
    DefaultAttributeId,
} from '../../dynamicChoices.js';
import {
    EffectiveCombatLimit,
    EffectiveTurnLimit,
    EventCardPreset,
    IfCombinator,
    IfPredicates,
    UnwrapPredicate,
} from '../../triggerWords.js';
import inspector from '../config/inspector.json' with { type: 'json' };

const { triggersSection } = inspector;
const { cadenceModes, flags, featureSeparator, tagFilters, filterPredicates } = triggerConfig;
const MIN_LIMIT = triggersSection.ranges.limit.min;

/** The count a typed value becomes: whole, and inside the field's range. */
export function ClampTriggerCount(field, value)
{
    const range = triggersSection.ranges[field] || triggersSection.ranges.amount;
    const typed = Number(value);
    const whole = Math.round(Number.isFinite(typed)
        ? typed
        : range.min);
    return Math.min(range.max, Math.max(range.min, whole));
}

// The effect Studio's Add feature list would add to this record, built on a copy.
function newEffectFor(def, featureValue)
{
    const [kind, ...keyParts] = featureValue.split(featureSeparator);
    const own = def?.effects || [];
    const scratch = {
        ...(def || {}),
        effects: [...own],
        keywords: [...(def?.keywords || [])],
        tags: [...(def?.tags || [])],
    };
    AddFeatureTo(scratch, {
        kind,
        key: keyParts.join(featureSeparator),
    });
    const [added] = scratch.effects.slice(own.length);
    return added;
}

function presetFor(eventId)
{
    const preset = EventCardPreset(eventId);
    return preset
        ? { if: structuredClone(preset) }
        : {};
}

/** 1-click trigger preset templates using dynamic attributes from attributes.json. */
export function TriggerTemplateChoices()
{
    const attrId = DefaultAttributeId();
    const attrName = attrId ? AttributeLabel(attrId) : 'Attribute';
    return [
        {
            value: 'turnEndBlock',
            label: 'End of turn → Gain 4 Block (1/turn)',
            tip: 'When your turn ends: Gain 4 Block. Once per turn.',
        },
        {
            value: 'cardPlayDraw',
            label: 'On card played → Draw 1 (1/turn)',
            tip: 'When you play a card: Draw 1. Once per turn.',
        },
        ...(attrId
            ? [
                {
                    value: 'damageAttr',
                    label: `On damage dealt → Gain +1 ${attrName} (2/combat)`,
                    tip: `When you deal damage: Gain +1 ${attrName} for the fight. Up to 2 times per combat.`,
                },
            ]
            : []),
        {
            value: 'blockCounter',
            label: 'On block gained → Deal 4 Random Enemy (2/turn)',
            tip: 'When you gain Block: Deal 4 damage to a random enemy. Up to 2 times per turn.',
        },
        {
            value: 'turnStartMana',
            label: 'Start of turn → Restore 1 Mana (Once/combat)',
            tip: 'When your turn starts: Restore 1 Mana. Once per combat.',
        },
    ];
}

function buildTriggerTemplate(templateId)
{
    const attrId = DefaultAttributeId();
    if (templateId === 'turnEndBlock')
    {
        return {
            on: 'playerTurnEnd',
            limitPerTurn: 1,
            do: [{ op: 'block', target: 'self', amount: 4 }],
        };
    }
    if (templateId === 'cardPlayDraw')
    {
        return {
            on: 'cardPlayed',
            limitPerTurn: 1,
            do: [{ op: 'draw', amount: 1 }],
        };
    }
    if (templateId === 'damageAttr' && attrId)
    {
        return {
            on: 'damageDealt',
            if: { p: 'actorIsOwner' },
            limitPerCombat: 2,
            do: [{ op: 'changeAttribute', target: 'self', attribute: attrId, amount: 1, thisTurn: false }],
        };
    }
    if (templateId === 'blockCounter')
    {
        return {
            on: 'blockGained',
            limitPerTurn: 2,
            do: [{ op: 'damage', target: 'randomEnemy', amount: 4 }],
        };
    }
    if (templateId === 'turnStartMana')
    {
        return {
            on: 'playerTurnStart',
            once: true,
            do: [{ op: 'restoreMana', target: 'self', amount: 1 }],
        };
    }
    return null;
}

/** Appends a pre-configured trigger template to def.triggers; returns true if added. */
export function AddTriggerTemplateTo(def, templateId)
{
    const entry = buildTriggerTemplate(templateId);
    if (!entry)
    {
        return false;
    }
    def.triggers ||= [];
    def.triggers.push(entry);
    return true;
}

/** Adds a trigger on the event whose initial effect is the picked feature. */
export function AddTriggerTo(def, eventId, featureValue)
{
    def.triggers ||= [];
    def.triggers.push({
        on: eventId,
        ...presetFor(eventId),
        do: [newEffectFor(def, featureValue)],
    });
}

/** Removes a trigger; a record left with none drops the key. */
export function RemoveTriggerFrom(def, index)
{
    def.triggers = def.triggers.filter((own, at) => at !== index);
    if (!def.triggers.length)
    {
        delete def.triggers;
    }
}

/** Duplicates a trigger right after itself. */
export function DuplicateTriggerIn(def, index)
{
    if (!def.triggers?.[index])
    {
        return;
    }
    const copy = structuredClone(def.triggers[index]);
    def.triggers.splice(index + 1, 0, copy);
}

/** Moves a trigger up or down by delta (-1 or +1) within the triggers list. */
export function MoveTriggerIn(def, index, delta)
{
    const list = def.triggers;
    const nextIndex = index + delta;
    if (!list || nextIndex < 0 || nextIndex >= list.length)
    {
        return;
    }
    const [item] = list.splice(index, 1);
    list.splice(nextIndex, 0, item);
}

/** Appends another effect to a trigger's DO list. */
export function AddTriggerEffect(def, index, featureValue)
{
    const trigger = def.triggers[index];
    trigger.do ||= [];
    trigger.do.push(newEffectFor(def, featureValue));
}

/** Replaces an existing effect inside a trigger with a newly selected effect or status. */
export function ReplaceTriggerEffect(def, index, doIndex, featureValue)
{
    const trigger = def.triggers[index];
    const next = newEffectFor(def, featureValue);
    if (!next)
    {
        return;
    }
    trigger.do[doIndex] = next;
}

/** Duplicates one effect inside a trigger right after itself. */
export function DuplicateTriggerEffect(def, index, doIndex)
{
    const trigger = def.triggers[index];
    if (!trigger?.do?.[doIndex])
    {
        return;
    }
    trigger.do.splice(doIndex + 1, 0, structuredClone(trigger.do[doIndex]));
}

/** Moves one effect up or down inside a trigger's DO list. */
export function MoveTriggerEffect(def, index, doIndex, delta)
{
    const list = def.triggers?.[index]?.do;
    const nextIndex = doIndex + delta;
    if (!list || nextIndex < 0 || nextIndex >= list.length)
    {
        return;
    }
    const [item] = list.splice(doIndex, 1);
    list.splice(nextIndex, 0, item);
}

/** Removes one effect of a trigger. */
export function RemoveTriggerEffect(def, index, doIndex)
{
    const trigger = def.triggers[index];
    trigger.do = trigger.do.filter((own, at) => at !== doIndex);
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

/** Sets the numeric count field (amount, stacks, count, bands, hits) of one trigger effect. */
export function SetTriggerCount(def, index, doIndex, field, value, rangeKey = field)
{
    const clamped = ClampTriggerCount(rangeKey, value);
    const effect = def.triggers[index].do[doIndex];
    if (field === 'hits' && clamped <= 1)
    {
        delete effect.hits;
        return;
    }
    effect[field] = clamped;
}

/** Sets the target of one effect of the trigger. */
export function SetTriggerTarget(def, index, doIndex, target)
{
    def.triggers[index].do[doIndex].target = target;
}

/** Switches one status effect of the trigger to another status. */
export function SetTriggerStatus(def, index, doIndex, status)
{
    def.triggers[index].do[doIndex].status = status;
}

/** Sets an effect-specific parameter (attribute, thisTurn, stance, card, pile, random, etc.). */
export function SetTriggerEffectField(def, index, doIndex, field, value)
{
    const effect = def.triggers[index].do[doIndex];
    if (value === undefined || value === null || value === '' || (field === 'thisTurn' && value === false) || (field === 'random' && value === false))
    {
        delete effect[field];
        return;
    }
    effect[field] = value;
}

function clearLimitFields(trigger)
{
    delete trigger[flags.once];
    delete trigger[flags.perTurn];
    delete trigger[flags.perCombat];
}

/**
 * Sets a trigger's frequency cadence cleanly with zero contradictions:
 * unlimited, perTurn, perCombat, or both (enforcing limitPerCombat > limitPerTurn).
 */
export function SetTriggerCadence(def, index, mode, counts = {})
{
    const trigger = def.triggers[index];
    const currentTurn = EffectiveTurnLimit(trigger) ?? triggerConfig.newTrigger.limitPerTurn;
    const currentCombat = EffectiveCombatLimit(trigger) ?? triggerConfig.newTrigger.limitPerCombat;
    clearLimitFields(trigger);
    if (mode === cadenceModes.perTurn)
    {
        trigger[flags.perTurn] = ClampTriggerCount('limit', counts.perTurn ?? currentTurn);
        return;
    }
    if (mode === cadenceModes.perCombat)
    {
        trigger[flags.perCombat] = ClampTriggerCount('limit', counts.perCombat ?? currentCombat);
        return;
    }
    if (mode === cadenceModes.both)
    {
        const perTurn = ClampTriggerCount('limit', counts.perTurn ?? currentTurn);
        const rawCombat = ClampTriggerCount('limit', counts.perCombat ?? Math.max(currentCombat, perTurn + 1));
        const perCombat = rawCombat > perTurn
            ? rawCombat
            : ClampTriggerCount('limit', perTurn + 1);
        trigger[flags.perTurn] = perTurn;
        trigger[flags.perCombat] = perCombat;
    }
}

/** Updates a numeric limit count (limitPerTurn or limitPerCombat), maintaining Y > X when both exist. */
export function SetTriggerLimitCount(def, index, field, value)
{
    const trigger = def.triggers[index];
    const clamped = ClampTriggerCount('limit', value);
    delete trigger[flags.once];
    if (field === flags.perTurn)
    {
        trigger[flags.perTurn] = clamped;
        if (trigger[flags.perCombat] != null && trigger[flags.perCombat] <= clamped)
        {
            trigger[flags.perCombat] = ClampTriggerCount('limit', clamped + 1);
        }
        return;
    }
    if (field === flags.perCombat)
    {
        trigger[flags.perCombat] = clamped;
        if (trigger[flags.perTurn] != null && trigger[flags.perTurn] >= clamped)
        {
            if (clamped <= MIN_LIMIT)
            {
                delete trigger[flags.perTurn];
            }
            else
            {
                trigger[flags.perTurn] = clamped - 1;
            }
        }
    }
}

/** Legacy helper: toggles once-per-combat cleanly without contradicting per-turn limits. */
export function ToggleTriggerOnce(def, index)
{
    const trigger = def.triggers[index];
    const isOnce = EffectiveCombatLimit(trigger) === 1 && EffectiveTurnLimit(trigger) === null;
    if (isOnce)
    {
        clearLimitFields(trigger);
        return;
    }
    clearLimitFields(trigger);
    trigger[flags.once] = true;
}

/** Legacy helper: toggles per-turn limit cleanly without contradicting per-combat limits. */
export function ToggleTriggerPerTurn(def, index)
{
    const trigger = def.triggers[index];
    if (EffectiveTurnLimit(trigger) !== null)
    {
        delete trigger[flags.perTurn];
        return;
    }
    clearLimitFields(trigger);
    trigger[flags.perTurn] = triggerConfig.newTrigger.limitPerTurn;
}

// A trigger's condition from its list of predicates: none, the one, or an all/any of them.
function setIfPredicates(trigger, predicates, combinator = IfCombinator(trigger))
{
    if (!predicates.length)
    {
        delete trigger.if;
        return;
    }
    trigger.if = predicates.length === 1
        ? predicates[0]
        : {
            p: combinator === 'any'
                ? 'any'
                : filterPredicates.join,
            [filterPredicates.list]: predicates,
        };
}

/** Adds a tag filter (config tagFilters kind) to a trigger's condition. */
export function AddTagFilter(def, index, kind, tag)
{
    const trigger = def.triggers[index];
    setIfPredicates(trigger, [
        ...IfPredicates(trigger),
        {
            ...tagFilters[kind],
            tag,
        },
    ]);
}

/** Adds any structured predicate to a trigger's IF condition list. */
export function AddConditionPredicate(def, index, predicate)
{
    const trigger = def.triggers[index];
    setIfPredicates(trigger, [
        ...IfPredicates(trigger),
        structuredClone(predicate),
    ]);
}

/** Switches a multi-condition trigger's top-level combinator between 'all' (AND) and 'any' (OR). */
export function SetIfCombinator(def, index, combinator)
{
    const trigger = def.triggers[index];
    const predicates = IfPredicates(trigger);
    if (predicates.length < 2)
    {
        return;
    }
    setIfPredicates(trigger, predicates, combinator);
}

/** Wraps or unwraps the predicate at `position` in a `{ p: 'not', pred }` negation. */
export function ToggleIfPredicateNegation(def, index, position)
{
    const trigger = def.triggers[index];
    const predicates = IfPredicates(trigger).map((predicate, at) =>
    {
        if (at !== position)
        {
            return predicate;
        }
        const { negated, inner } = UnwrapPredicate(predicate);
        return negated
            ? inner
            : { p: 'not', pred: inner };
    });
    setIfPredicates(trigger, predicates);
}

/** Sets or clears an optional advanced trigger field (chance, limitPerAction, priority). */
export function SetTriggerAdvancedField(def, index, field, value)
{
    const trigger = def.triggers[index];
    if (field === 'chance')
    {
        const pct = Math.round(Number(value));
        if (!Number.isFinite(pct) || pct >= 100)
        {
            delete trigger.chance;
            return;
        }
        trigger.chance = Math.max(1, Math.min(99, pct)) / 100;
        return;
    }
    if (field === 'limitPerAction')
    {
        const num = Math.round(Number(value));
        if (!Number.isFinite(num) || num < 1)
        {
            delete trigger.limitPerAction;
            return;
        }
        trigger.limitPerAction = Math.min(20, num);
        return;
    }
    if (field === 'priority')
    {
        const num = Math.round(Number(value));
        if (!Number.isFinite(num) || num === 0)
        {
            delete trigger.priority;
            return;
        }
        trigger.priority = Math.max(-10, Math.min(10, num));
    }
}

/** Updates fields inside the condition predicate at `position`, preserving any NOT wrapper. */
export function UpdateIfPredicateField(def, index, position, patch)
{
    const trigger = def.triggers[index];
    const predicates = IfPredicates(trigger).map((predicate, at) =>
    {
        if (at !== position)
        {
            return predicate;
        }
        const { negated, inner } = UnwrapPredicate(predicate);
        const updated = { ...inner };
        for (const [key, value] of Object.entries(patch))
        {
            if (value === undefined || value === null || value === '' || (key === 'atLeast' && value <= 1))
            {
                delete updated[key];
            }
            else
            {
                updated[key] = value;
            }
        }
        return negated
            ? { p: 'not', pred: updated }
            : updated;
    });
    setIfPredicates(trigger, predicates);
}

/** Removes the predicate at the position of the trigger's condition list. */
export function RemoveIfPredicate(def, index, position)
{
    const trigger = def.triggers[index];
    setIfPredicates(
        trigger,
        IfPredicates(trigger).filter((own, at) => at !== position),
    );
}
