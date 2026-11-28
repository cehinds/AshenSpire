// The engine's read side of the feature catalog that content-build compiles from
// content/source/features/: one accessor for every feature, no per-feature code.
import { featureCatalog } from '../../content/generated/featureCatalog.js';
import { LookUpPath } from '../valuePath.js';

/** The compiled feature `featureId`; throws on an unknown id so a typo fails loudly. */
export function FeatureEntry(featureId, catalog = featureCatalog)
{
    const feature = catalog.features[featureId];
    if (!feature)
    {
        throw new Error(`Unknown feature '${featureId}'`);
    }
    return feature;
}

/** The value at `path` inside feature `featureId` (for example 'values.poisePerStack'). */
export function FeatureValue(featureId, path, catalog = featureCatalog)
{
    const { found, value } = LookUpPath(FeatureEntry(featureId, catalog), path);
    if (!found)
    {
        throw new Error(`Feature '${featureId}' has no '${path}'`);
    }
    return value;
}

/** True when feature `featureId` and everything it requires is switched on. */
export function FeatureIsOn(featureId, catalog = featureCatalog)
{
    return FeatureEntry(featureId, catalog).on === true;
}
