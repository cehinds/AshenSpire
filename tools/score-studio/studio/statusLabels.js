// One shared reader for status names, keyword names and feature values from game content.
// Replaces per-module status-label tables and hardcoded game numbers like "+5 Poise".
import labelConfig from './statusLabels.json' with { type: 'json' };
import {
    Capitalise,
    featureCatalog,
    registries,
} from './studioCore.js';
import { TextGroup } from './kit/text.js';

const withIdText = TextGroup(labelConfig.withIdTextGroup);

/** The game's own display name for a status id, from statuses.json and features/*.json. */
export function StatusDisplayName(statusId)
{
    const fromStatuses = registries.statuses?.get?.(statusId)?.name;
    const fromFeature = featureCatalog.features?.[statusId]?.name;
    return fromStatuses || fromFeature || Capitalise(statusId);
}

/** A status's display name, adding " (id)" when the authored name differs from the id. */
export function StatusLabel(statusId)
{
    const name = StatusDisplayName(statusId);
    if (name.toLowerCase() === String(statusId).toLowerCase())
    {
        return name;
    }
    return withIdText.withKey({
        name,
        key: statusId,
    });
}

/** The game's own display name for a keyword id, from keywords.json. */
export function KeywordDisplayName(keywordId)
{
    return registries.keywords?.get?.(keywordId)?.name || Capitalise(keywordId);
}

/** Reads a numeric value authored in content/source/features/<family>/<featureId>.json. */
export function FeatureValue(featureId, valueName)
{
    const values = featureCatalog.features?.[featureId]?.values;
    if (!values || !Object.hasOwn(values, valueName))
    {
        throw new Error(`${labelConfig.missingFeatureValueError}${featureId}.${valueName}`);
    }
    return values[valueName];
}

/** Bonus Poise's poisePerStack from features/defense/barrier.json, never copied into code. */
export function BarrierPoisePerStack()
{
    return FeatureValue(labelConfig.barrierFeatureId, labelConfig.poisePerStackValue);
}
