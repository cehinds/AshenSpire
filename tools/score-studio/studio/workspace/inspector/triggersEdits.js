// The Triggers editor's edits. Each change is a plain function of the record's definition (a
// card, a custom tag), so tests and Undo/Apply drive it cleanly through one mutation path.
import triggerConfig from '../../config/cardTriggers.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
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

const { effects, triggersSection } = inspector;
const {
    fields: effectFieldNames,
    exhaustModes,
} = effects;
const UNTARGETED_EVENTS = new Set(triggersSection.untargetedEvents || []);
const { warningConfig } = triggersSection;
const {
    text,
    cadenceModes,
    flags,
    featureSeparator,
    tagFilters,
    filterPredicates,
    advanced,
    effectFields,
    templates,
} = triggerConfig;
const MIN_LIMIT = triggersSection.ranges[effectFields.limitRangeKey].min;
const CLEAR_WHEN_FALSE = new Set(effectFields.clearWhenFalse);
const OBJECT_TYPE = text.types.object;
const PATH_SEP = text.pathSeparator;
const FIRST_INDEX = 0;

// An effect is addressed by a path: its place in the trigger's do list ("2"), or inside a nested
// list ("2.then.0", "3.options.1.do.0"). A bare number is a place in the do list.
function pathParts(path)
{
    return String(path).split(PATH_SEP);
}

function walk(root, parts)
{
    return parts.reduce((node, part) => node?.[part], root);
}

/** The list that holds the effect at the path, and its place in that list. */
export function EffectPlace(trigger, path)
{
    const parts = pathParts(path);
    const position = Number(parts.pop());
    const list = parts.length
        ? walk(trigger.do, parts)
        : trigger.do;
    return {
        list,
        position,
    };
}

function effectAt(trigger, path)
{
    const { list, position } = EffectPlace(trigger, path);
    return list?.[position];
}

/** The effect list at the path: the do list for none, or a nested list such as "2.then". */
export function EffectListAt(trigger, listPath)
{
    if (listPath === undefined || listPath === null || listPath === '')
    {
        trigger.do ||= [];
        return trigger.do;
    }
    const parts = pathParts(listPath);
    const key = parts.pop();
    const owner = walk(trigger.do, parts);
    owner[key] ||= [];
    return owner[key];
}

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

function templateWords(id, field, tokens)
{
    const key = [
        templates.textPath,
        id,
        field,
    ].join(PATH_SEP);
    return StudioText(key, tokens);
}

function resolveTemplatePlaceholders(node, attrId)
{
    if (Array.isArray(node))
    {
        return node.map((item) => resolveTemplatePlaceholders(item, attrId));
    }
    if (node && typeof node === OBJECT_TYPE)
    {
        return Object.fromEntries(
            Object.entries(node).map(([key, value]) => [
                key,
                resolveTemplatePlaceholders(value, attrId),
            ]),
        );
    }
    return node === effectFields.attributePlaceholder
        ? attrId
        : node;
}

/** 1-click trigger preset templates loaded from config/cardTriggers.json with dynamic attributes. */
export function TriggerTemplateChoices()
{
    const attrId = DefaultAttributeId();
    const fallbackKey = [
        templates.textPath,
        templates.fallbackAttributeWordKey,
    ].join(PATH_SEP);
    const attrName = attrId
        ? AttributeLabel(attrId)
        : StudioText(fallbackKey);
    const tokens = { [templates.attributeToken]: attrName };
    return templates.list
        .filter((entry) => !entry.requiresAttribute || Boolean(attrId))
        .map((entry) => (
            {
                value: entry.id,
                label: templateWords(entry.id, templates.labelField, tokens),
                tip: templateWords(entry.id, templates.tipField, tokens),
            }
        ));
}

function buildTriggerTemplate(templateId)
{
    const entry = templates.list.find((candidate) => candidate.id === templateId);
    if (!entry)
    {
        return null;
    }
    const attrId = DefaultAttributeId();
    if (entry.requiresAttribute && !attrId)
    {
        return null;
    }
    return resolveTemplatePlaceholders(structuredClone(entry.trigger), attrId);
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

function syncEffectTargetForEvent(eventId, effect)
{
    if (!effect || !UNTARGETED_EVENTS.has(eventId))
    {
        return effect;
    }
    if (effect.target === warningConfig.enemyTarget)
    {
        effect.target = warningConfig.fallbackEnemyTarget;
    }
    return effect;
}

function syncTriggerTargets(trigger)
{
    if (!trigger?.do?.length)
    {
        return;
    }
    for (const effect of trigger.do)
    {
        syncEffectTargetForEvent(trigger.on, effect);
    }
}

/** Adds a trigger on the event whose initial effect is the picked feature. */
export function AddTriggerTo(def, eventId, featureValue)
{
    def.triggers ||= [];
    const created = newEffectFor(def, featureValue);
    syncEffectTargetForEvent(eventId, created);
    def.triggers.push({
        on: eventId,
        ...presetFor(eventId),
        do: [created],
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

/** Appends another effect to a trigger's DO list, or to a nested list when one is named. */
export function AddTriggerEffect(def, index, featureValue, listPath)
{
    const trigger = def.triggers[index];
    const created = newEffectFor(def, featureValue);
    syncEffectTargetForEvent(trigger.on, created);
    EffectListAt(trigger, listPath).push(created);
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
    syncEffectTargetForEvent(trigger.on, next);
    const { list, position } = EffectPlace(trigger, doIndex);
    list[position] = next;
}

/** Duplicates one effect inside a trigger right after itself. */
export function DuplicateTriggerEffect(def, index, doIndex)
{
    const trigger = def.triggers[index];
    const { list, position } = EffectPlace(trigger, doIndex);
    if (!list?.[position])
    {
        return;
    }
    list.splice(position + 1, 0, structuredClone(list[position]));
}

/** Moves one effect up or down inside a trigger's DO list. */
export function MoveTriggerEffect(def, index, doIndex, delta)
{
    const { list, position } = EffectPlace(def.triggers[index], doIndex);
    const nextIndex = position + delta;
    if (!list || nextIndex < FIRST_INDEX || nextIndex >= list.length)
    {
        return;
    }
    const [item] = list.splice(position, 1);
    list.splice(nextIndex, 0, item);
}

/** Removes one effect of a trigger. */
export function RemoveTriggerEffect(def, index, doIndex)
{
    const { list, position } = EffectPlace(def.triggers[index], doIndex);
    list.splice(position, 1);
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
    syncTriggerTargets(trigger);
}

/** Sets the numeric count field (amount, stacks, count, bands, hits) of one trigger effect. */
export function SetTriggerCount(def, index, doIndex, field, value, rangeKey = field)
{
    const clamped = ClampTriggerCount(rangeKey, value);
    const effect = effectAt(def.triggers[index], doIndex);
    if (field === effectFields.hits && clamped <= effectFields.hitsDefault)
    {
        delete effect[effectFields.hits];
        return;
    }
    effect[field] = clamped;
}

/** Sets the target of one effect of the trigger. */
export function SetTriggerTarget(def, index, doIndex, target)
{
    effectAt(def.triggers[index], doIndex).target = target;
}

/** Switches one status effect of the trigger to another status. */
export function SetTriggerStatus(def, index, doIndex, status)
{
    effectAt(def.triggers[index], doIndex).status = status;
}

/** Sets an effect-specific parameter (attribute, thisTurn, stance, card, pile, random, etc.). */
export function SetTriggerEffectField(def, index, doIndex, field, value)
{
    const effect = effectAt(def.triggers[index], doIndex);
    if (
        value === undefined
        || value === null
        || value === ''
        || (CLEAR_WHEN_FALSE.has(field) && value === false)
    )
    {
        delete effect[field];
        return;
    }
    effect[field] = value;
}

/** Sets or clears one condition field (when, where) of a combining effect. */
export function SetEffectCondition(def, index, doIndex, field, predicate)
{
    const effect = effectAt(def.triggers[index], doIndex);
    if (!predicate)
    {
        delete effect[field];
        return;
    }
    effect[field] = structuredClone(predicate);
}

/** Sets exhaust mode (hand, random, or self) on a trigger's exhaust effect. */
export function SetTriggerExhaustMode(def, index, doIndex, mode)
{
    const effect = effectAt(def.triggers[index], doIndex);
    if (mode === exhaustModes.self)
    {
        effect[effectFieldNames.self] = true;
        delete effect[effectFieldNames.random];
        delete effect[effects.amountField];
        return;
    }
    delete effect[effectFieldNames.self];
    if (!Number.isFinite(effect[effects.amountField]))
    {
        effect[effects.amountField] = text.defaultAmount;
    }
    if (mode === exhaustModes.random)
    {
        effect[effectFieldNames.random] = true;
        return;
    }
    delete effect[effectFieldNames.random];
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
    const limitKey = effectFields.limitRangeKey;
    const currentTurn = EffectiveTurnLimit(trigger) ?? triggerConfig.newTrigger.limitPerTurn;
    const currentCombat = EffectiveCombatLimit(trigger) ?? triggerConfig.newTrigger.limitPerCombat;
    clearLimitFields(trigger);
    if (mode === cadenceModes.perTurn)
    {
        trigger[flags.perTurn] = ClampTriggerCount(limitKey, counts.perTurn ?? currentTurn);
        return;
    }
    if (mode === cadenceModes.perCombat)
    {
        trigger[flags.perCombat] = ClampTriggerCount(limitKey, counts.perCombat ?? currentCombat);
        return;
    }
    if (mode === cadenceModes.both)
    {
        const perTurn = ClampTriggerCount(limitKey, counts.perTurn ?? currentTurn);
        const defaultCombat = Math.max(currentCombat, perTurn + MIN_LIMIT);
        const rawCombat = ClampTriggerCount(limitKey, counts.perCombat ?? defaultCombat);
        const perCombat = rawCombat > perTurn
            ? rawCombat
            : ClampTriggerCount(limitKey, perTurn + MIN_LIMIT);
        trigger[flags.perTurn] = perTurn;
        trigger[flags.perCombat] = perCombat;
    }
}

/** Updates a numeric limit count (limitPerTurn or limitPerCombat), maintaining Y > X when both exist. */
export function SetTriggerLimitCount(def, index, field, value)
{
    const trigger = def.triggers[index];
    const limitKey = effectFields.limitRangeKey;
    const clamped = ClampTriggerCount(limitKey, value);
    delete trigger[flags.once];
    if (field === flags.perTurn)
    {
        trigger[flags.perTurn] = clamped;
        if (trigger[flags.perCombat] != null && trigger[flags.perCombat] <= clamped)
        {
            trigger[flags.perCombat] = ClampTriggerCount(limitKey, clamped + MIN_LIMIT);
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
                trigger[flags.perTurn] = clamped - MIN_LIMIT;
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
    trigger.if = predicates.length === MIN_LIMIT
        ? predicates[0]
        : {
            p: combinator === filterPredicates.any
                ? filterPredicates.any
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
    if (predicates.length < filterPredicates.minCombinatorCount)
    {
        return;
    }
    setIfPredicates(trigger, predicates, combinator);
}

/** Wraps or unwraps the predicate at `position` in a negation predicate. */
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
            : {
                p: filterPredicates.not,
                [filterPredicates.notInner]: inner,
            };
    });
    setIfPredicates(trigger, predicates);
}

/** Sets or clears an optional advanced trigger field (chance, limitPerAction, priority). */
export function SetTriggerAdvancedField(def, index, field, value)
{
    const trigger = def.triggers[index];
    const {
        fields,
        chance,
        limitPerAction,
        priority,
    } = advanced;
    if (field === fields.chance)
    {
        const pct = Math.round(Number(value));
        if (!Number.isFinite(pct) || pct >= chance.fullPct)
        {
            delete trigger[fields.chance];
            return;
        }
        const bounded = Math.max(chance.minPct, Math.min(chance.maxPct, pct));
        trigger[fields.chance] = bounded / chance.fullPct;
        return;
    }
    if (field === fields.name || field === fields.textTemplate)
    {
        const text = String(value ?? '').trim();
        if (text)
        {
            trigger[field] = text;
            return;
        }
        delete trigger[field];
        return;
    }
    if (field === fields.highlight)
    {
        if (value === true)
        {
            trigger[fields.highlight] = true;
            return;
        }
        delete trigger[fields.highlight];
        return;
    }
    if (field === fields.limitPerAction)
    {
        const num = Math.round(Number(value));
        if (!Number.isFinite(num) || num < limitPerAction.min)
        {
            delete trigger[fields.limitPerAction];
            return;
        }
        trigger[fields.limitPerAction] = Math.min(limitPerAction.max, num);
        return;
    }
    if (field === fields.priority)
    {
        const num = Math.round(Number(value));
        if (!Number.isFinite(num) || num === priority.default)
        {
            delete trigger[fields.priority];
            return;
        }
        trigger[fields.priority] = Math.max(priority.min, Math.min(priority.max, num));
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
            if (
                value === undefined
                || value === null
                || value === ''
                || (key === filterPredicates.atLeastField && value <= filterPredicates.atLeastMin)
            )
            {
                delete updated[key];
            }
            else
            {
                updated[key] = value;
            }
        }
        return negated
            ? {
                p: filterPredicates.not,
                [filterPredicates.notInner]: updated,
            }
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
