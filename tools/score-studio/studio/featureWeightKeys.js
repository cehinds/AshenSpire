// The Weights row each card feature is scored by: an effect, a status, a keyword or a tag.
import { state } from './studioState.js';
import { EFFECT_SCORE_KEYS } from './featureText.js';
import {
    WeightGroup,
    WeightKey,
} from './weightRows.js';

const EffectOp = Object.freeze({
    applyStatus: 'applyStatus',
    gainBarrier: 'gainBarrier',
});
const BARRIER_STATUS = 'barrier';

// The weight row an effect op is scored by: its EFFECT_SCORE_KEYS weight, else its own entry.
function effectWeightKey(op)
{
    const weight = EFFECT_SCORE_KEYS[op]?.weight ?? (state.scoring.effects?.[op]
        ? op
        : null);
    return weight
        ? WeightKey(WeightGroup.effects, weight)
        : null;
}

export function NamedWeightKey(part)
{
    if (state.scoring.keywords?.[part])
    {
        return WeightKey(WeightGroup.keywords, part);
    }
    if (state.scoring.tags?.[part])
    {
        return WeightKey(WeightGroup.tags, part);
    }
    return null;
}

export function EffectRowKey(effect)
{
    if (effect.op === EffectOp.applyStatus)
    {
        return WeightKey(WeightGroup.statuses, effect.status);
    }
    return effect.op === EffectOp.gainBarrier
        ? WeightKey(WeightGroup.statuses, BARRIER_STATUS)
        : effectWeightKey(effect.op);
}
