// The Poise one Barrier stack is worth when no rules say otherwise (SPEC 4.1a). Card text that
// names a Barrier grant in Poise reads it through src/model/features/statusFace.js.
import { FeatureValue } from '../model/features/featureValues.js';

const BARRIER_FEATURE_ID = 'barrier';
const POISE_PER_STACK_PATH = 'values.poisePerStack';

export const DEFAULT_BARRIER_POISE_PER_STACK = FeatureValue(
    BARRIER_FEATURE_ID,
    POISE_PER_STACK_PATH,
);
