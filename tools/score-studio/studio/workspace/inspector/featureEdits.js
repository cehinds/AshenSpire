// The effect, keyword and tag edits: one table of action ids, each running Studio's own edit
// functions on the named card, so history, the draft, the tile and the score stay in step.
import editTable from '../../cardInspectorEdits.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import { state } from '../../studioState.js';
import { MutateSelectedCard } from '../../cardEdit.js';
import { AddFeatureTo } from '../../cardFeatureEdits.js';
import { AuthoredAmountForFace, DropStaleTextClauses } from '../../cardText.js';
import { NewEffect, NewStatusEffect } from '../../featureDefaults.js';
import { NextRecentFeatures } from '../../quickChips.js';
import { CommitTagWeight } from '../../tagWeightEdit.js';
import { WithCardSelected } from './cardFieldEdits.js';

const { effects, triggersSection } = inspector;
const {
    fields: effectFields,
    defaults: effectDefaults,
    opGroups,
    exhaustModes,
} = effects;
const DIRECT_STACK_OPS = Object.keys(editTable.directStackOps.tips);
const KIND_SEPARATOR = effects.kindSeparator;
const NO_COUNT = effectDefaults.noCount;
const UNSCALED_OPS = new Set(opGroups.unscaled);

/** The count the card will hold for a typed one: whole, and inside the field's range. */
export function ClampCount(field, value)
{
    const range = effects.ranges[field]
        || triggersSection.ranges[field]
        || effects.ranges.amount;
    const parsed = Number(value);
    const whole = Math.round(Number.isFinite(parsed)
        ? parsed
        : NO_COUNT);
    return Math.min(range.max, Math.max(range.min, whole));
}

function onEffect(cardId, index, change)
{
    WithCardSelected(
        cardId,
        () => MutateSelectedCard((def) => change(def.effects[index], def)),
    );
}

function setCount(cardId, index, field, value, rangeKey = field)
{
    const wanted = ClampCount(rangeKey, value);
    onEffect(cardId, index, (effect, def) =>
    {
        if (field === effects.stacksField)
        {
            effect.stacks = wanted;
            return;
        }
        if (field !== effects.amountField)
        {
            effect[field] = wanted;
            return;
        }
        effect.amount = DIRECT_STACK_OPS.includes(effect.op) || UNSCALED_OPS.has(effect.op)
            ? wanted
            : AuthoredAmountForFace(def, index, wanted);
    });
}

function replaceEffect(cardId, index, featureValue)
{
    const at = featureValue.indexOf(KIND_SEPARATOR);
    if (at < 0)
    {
        return;
    }
    const kind = featureValue.slice(0, at);
    const key = featureValue.slice(at + KIND_SEPARATOR.length);
    WithCardSelected(cardId, () => MutateSelectedCard((def) =>
    {
        const next = kind === effects.kinds.status
            ? NewStatusEffect(key, state.scoring)
            : NewEffect(def, key);
        def.effects[index] = next;
    }));
}

function setField(cardId, index, field, value)
{
    onEffect(cardId, index, (effect) =>
    {
        if (
            value === undefined
            || value === null
            || value === ''
            || (field === effectFields.thisTurn && value === false)
            || (field === effectFields.random && value === false)
            || (field === effectFields.self && value === false)
            || (field === effectFields.recurring && value === false)
        )
        {
            delete effect[field];
            return;
        }
        effect[field] = value;
    });
}

function setExhaustMode(cardId, index, mode)
{
    const defaultAmount = editTable.newFeature.effectAmounts[opGroups.exhaust]
        ?? editTable.newFeature.defaultEffectAmount;
    onEffect(cardId, index, (effect) =>
    {
        if (mode === exhaustModes.self)
        {
            effect[effectFields.self] = true;
            delete effect[effectFields.random];
            delete effect[effects.amountField];
            return;
        }
        delete effect[effectFields.self];
        if (!Number.isFinite(effect[effects.amountField]))
        {
            effect[effects.amountField] = defaultAmount;
        }
        if (mode === exhaustModes.random)
        {
            effect[effectFields.random] = true;
            return;
        }
        delete effect[effectFields.random];
    });
}

function addFeature(cardId, value)
{
    const at = value.indexOf(KIND_SEPARATOR);
    const feature = {
        kind: value.slice(0, at),
        key: value.slice(at + KIND_SEPARATOR.length),
    };
    state.recentFeatures = NextRecentFeatures(
        state.recentFeatures,
        value,
        editTable.quickAddChips.recentLimit,
    );
    WithCardSelected(cardId, () => MutateSelectedCard((def) => AddFeatureTo(def, feature)));
}

function removeEffect(cardId, index)
{
    WithCardSelected(cardId, () => MutateSelectedCard((def) =>
    {
        def.effects.splice(index, 1);
        DropStaleTextClauses(def);
    }));
}

function removeKeyword(cardId, keyword)
{
    WithCardSelected(cardId, () => MutateSelectedCard((def) =>
    {
        def.keywords = def.keywords.filter((own) => own !== keyword);
    }));
}

function removeTag(cardId, tag)
{
    WithCardSelected(cardId, () => MutateSelectedCard((def) =>
    {
        def.tags = def.tags.filter((own) => own !== tag);
    }));
}

/** Every edit the Effects and Tags sections make, by action id; each names its card. */
export const FeatureEdits = Object.freeze({
    addFeature,
    replaceEffect,
    removeEffect,
    removeKeyword,
    removeTag,
    setCount,
    setField,
    setExhaustMode,
    setStatus: (cardId, index, status) => onEffect(cardId, index, (effect) =>
    {
        effect.status = status;
    }),
    setTarget: (cardId, index, target) => onEffect(cardId, index, (effect) =>
    {
        effect.target = target;
    }),
    setTagWeight: (tag, value) => CommitTagWeight(tag, Number(value)),
});
