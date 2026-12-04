// The effect, keyword and tag edits: one table of action ids, each running Studio's own edit
// functions on the named card, so history, the draft, the tile and the score stay in step.
import editTable from '../../cardInspectorEdits.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import { state } from '../../studioState.js';
import { MutateSelectedCard } from '../../cardEdit.js';
import { AddFeatureTo } from '../../cardFeatureEdits.js';
import { AuthoredAmountForFace, DropStaleTextClauses } from '../../cardText.js';
import { NextRecentFeatures } from '../../quickChips.js';
import { CommitTagWeight } from '../../tagWeightEdit.js';
import { WithCardSelected } from './cardFieldEdits.js';

const { effects } = inspector;
const DIRECT_STACK_OPS = Object.keys(editTable.directStackOps.tips);
const KIND_SEPARATOR = ':';
const MIN_STACKS = 1;
const MIN_AMOUNT = 0;

function onEffect(cardId, index, change)
{
    WithCardSelected(
        cardId,
        () => MutateSelectedCard((def) => change(def.effects[index], def)),
    );
}

function setCount(cardId, index, field, value)
{
    const wanted = Number(value) || MIN_AMOUNT;
    onEffect(cardId, index, (effect, def) =>
    {
        if (field === effects.stacksField)
        {
            effect.stacks = Math.max(MIN_STACKS, wanted);
            return;
        }
        effect.amount = DIRECT_STACK_OPS.includes(effect.op)
            ? wanted
            : AuthoredAmountForFace(def, index, wanted);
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
    removeEffect,
    removeKeyword,
    removeTag,
    setCount,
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
