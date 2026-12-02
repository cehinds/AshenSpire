// The Weights row each card feature is scored by: an effect, a status, a keyword or a tag.
import config from './featureWeightKeys.json' with { type: 'json' };
import { state } from './studioState.js';
import { EFFECT_SCORE_KEYS } from './featureText.js';
import {
    WeightGroup,
    WeightKey,
} from './weightRows.js';

const {
    attribute,
    barrierStatus,
    effectOps,
} = config;

export const WEIGHT_KEY_ATTRIBUTE = attribute;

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
    if (effect.op === effectOps.applyStatus)
    {
        return WeightKey(WeightGroup.statuses, effect.status);
    }
    return effect.op === effectOps.gainBarrier
        ? WeightKey(WeightGroup.statuses, barrierStatus)
        : effectWeightKey(effect.op);
}
