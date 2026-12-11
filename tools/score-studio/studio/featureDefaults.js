import opsCatalog from '../../../engine/runtime/ops.json' with { type: 'json' };
import cardsTabText from '../studioText/cardsTab.json' with { type: 'json' };
import editTable from './cardInspectorEdits.json' with { type: 'json' };
import { GetCardTarget } from './cardModel.js';
import { CardChoices, DefaultAttributeId, StanceEntries } from './dynamicChoices.js';

const newFeature = editTable.newFeature;
const NOTE_PREFIX = newFeature.notePrefix;
const { dynamicOps } = newFeature;
const CHANGE_ATTRIBUTE_OP = dynamicOps.changeAttribute;
const ENTER_STANCE_OP = dynamicOps.enterStance;
const CARD_REF_OPS = new Set(dynamicOps.cardRef);

export const TARGET_OPTIONS = Object.freeze(
    Object.keys(cardsTabText.targets).filter(key => !key.startsWith(NOTE_PREFIX)),
);

export function TargetLabel(target)
{
    return cardsTabText.targets[target] || target;
}

export function IsTargetlessOp(op)
{
    if (newFeature.targetlessOps.includes(op))
    {
        return true;
    }
    const params = opsCatalog.ops[op]?.params;
    return Boolean(params && !Object.hasOwn(params, newFeature.targetParam));
}

/** Whether the op is one that never takes a target, so a saved one is not shown. */
export function IsTargetDropped(op)
{
    return newFeature.targetlessOps.includes(op);
}

/** Drops a saved target from every effect whose op takes none (the engine ignores it). */
export function DropIgnoredTargets(def)
{
    const dropFrom = (effects) =>
    {
        for (const effect of effects || [])
        {
            if (effect && IsTargetDropped(effect.op))
            {
                delete effect[newFeature.targetParam];
            }
            dropFrom(effect?.do);
            dropFrom(effect?.then);
            dropFrom(effect?.else);
        }
    };
    for (const trigger of def?.triggers || [])
    {
        dropFrom(trigger.do);
    }
}

function dynamicExtrasFor(op)
{
    if (op === CHANGE_ATTRIBUTE_OP)
    {
        const attribute = DefaultAttributeId();
        return attribute
            ? { attribute }
            : {};
    }
    if (op === ENTER_STANCE_OP)
    {
        const stance = StanceEntries()[0]?.id;
        return stance
            ? { stance }
            : {};
    }
    if (CARD_REF_OPS.has(op))
    {
        const card = CardChoices()[0]?.value;
        return card
            ? { card }
            : {};
    }
    return {};
}

export function NewEffect(def, op)
{
    const preset = newFeature.presetEffects?.[op];
    if (preset)
    {
        return structuredClone(preset);
    }
    const effect = { op };
    if (!IsTargetlessOp(op))
    {
        effect.target = GetCardTarget(def);
    }
    if (!newFeature.noAmountOps.includes(op))
    {
        effect.amount = newFeature.effectAmounts[op] ?? newFeature.defaultEffectAmount;
    }
    return {
        ...effect,
        ...(newFeature.effectExtras[op] || {}),
        ...dynamicExtrasFor(op),
    };
}

export function NewStatusEffect(status, scoring)
{
    return {
        op: newFeature.applyStatusOp,
        status,
        stacks: newFeature.statusStacks[status] ?? newFeature.defaultStatusStacks,
        target: scoring?.statuses?.[status]?.target || newFeature.defaultStatusTarget,
    };
}
