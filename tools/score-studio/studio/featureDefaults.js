// What a feature added to a card starts with, from cardInspectorEdits.json's newFeature table.
// Shared by the Add feature list and the card upgrade's added changes.
import editTable from './cardInspectorEdits.json' with { type: 'json' };
import { GetCardTarget } from './cardModel.js';

const newFeature = editTable.newFeature;
const SELF_TARGET = 'self';

/** A new effect of op for the card: it targets self for self ops, else the card's target. */
export function NewEffect(def, op)
{
    const target = newFeature.selfTargetOps.includes(op)
        ? SELF_TARGET
        : GetCardTarget(def);
    return {
        op,
        target,
        amount: newFeature.effectAmounts[op] ?? newFeature.defaultEffectAmount,
        ...(newFeature.effectExtras[op] || {}),
    };
}
