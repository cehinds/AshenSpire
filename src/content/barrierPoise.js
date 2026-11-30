// The Poise one Barrier stack is worth when no rules say otherwise (SPEC 4.1a). Card text that
// names a Barrier grant in Poise reads it through src/model/features/statusFace.js.
import { featureCatalog } from './generated/featureCatalog.js';

const BARRIER_FEATURE_ID = 'barrier';
const POISE_PER_STACK_KEY = 'poisePerStack';

// Read straight from the compiled catalog: content sits below src/model in the layer rank.
function BarrierPoisePerStack()
{
    const feature = featureCatalog.features[BARRIER_FEATURE_ID];
    const values = feature?.values ?? {};
    if (!Object.hasOwn(values, POISE_PER_STACK_KEY))
    {
        throw new Error(`Feature '${BARRIER_FEATURE_ID}' has no 'values.${POISE_PER_STACK_KEY}'`);
    }
    return values[POISE_PER_STACK_KEY];
}

export const DEFAULT_BARRIER_POISE_PER_STACK = BarrierPoisePerStack();
