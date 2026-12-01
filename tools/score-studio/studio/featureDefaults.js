// What a feature added to a card starts with, from cardInspectorEdits.json's newFeature table.
// Shared by the Add feature list and the card upgrade's added changes.
import editTable from './cardInspectorEdits.json' with { type: 'json' };
import { GetCardTarget } from './cardModel.js';

const newFeature = editTable.newFeature;
const SELF_TARGET = 'self';

/** True when this effect op rejects a `target` parameter in the engine schema. */
export function IsTargetlessOp(op)
{
    return newFeature.noTargetOps.includes(op);
}

function defaultTargetFor(def, op)
{
    if (newFeature.selfTargetOps.includes(op))
    {
        return SELF_TARGET;
    }
    const cardTarget = GetCardTarget(def);
    const hostileOnFriendly = newFeature.hostileTargetOps.includes(op)
        && newFeature.friendlyTargets.includes(cardTarget);
    return hostileOnFriendly
        ? newFeature.defaultHostileTarget
        : cardTarget;
}

/** A new effect of op for the card: omits target on targetless ops and guards hostile defaults. */
export function NewEffect(def, op)
{
    const effect = { op };
    if (!IsTargetlessOp(op))
    {
        effect.target = defaultTargetFor(def, op);
    }
    if (!newFeature.noAmountOps.includes(op))
    {
        effect.amount = newFeature.effectAmounts[op] ?? newFeature.defaultEffectAmount;
    }
    return {
        ...effect,
        ...(newFeature.effectExtras[op] || {}),
    };
}

/** A new applyStatus effect with starting stacks and target from scoring config. */
export function NewStatusEffect(status, scoring)
{
    return {
        op: newFeature.applyStatusOp,
        status,
        stacks: newFeature.statusStacks[status] ?? newFeature.defaultStatusStacks,
        target: scoring?.statuses?.[status]?.target || newFeature.defaultStatusTarget,
    };
}
