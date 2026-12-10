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

function registeredName(registry, id)
{
    if (!registry?.has?.(id))
    {
        return null;
    }
    return registry.get(id)?.name || null;
}

function featureEntry(id)
{
    const features = featureCatalog.features;
    if (!features || !Object.hasOwn(features, id))
    {
        return null;
    }
    return features[id];
}

/** The game's own display name for a status id, from statuses.json and features/*.json. */
export function StatusDisplayName(statusId)
{
    if (!statusId)
    {
        return '';
    }
    const fromStatuses = registeredName(registries.statuses, statusId);
    const fromFeature = featureEntry(statusId)?.name;
    return fromStatuses || fromFeature || Capitalise(String(statusId));
}

/** A status's display name, adding " (id)" when the authored name differs from the id. */
export function StatusLabel(statusId)
{
    if (!statusId)
    {
        return '';
    }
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
    if (!keywordId)
    {
        return '';
    }
    return registeredName(registries.keywords, keywordId) || Capitalise(String(keywordId));
}

/** Reads a numeric value authored in games/ashenspire/content/features/<family>/<featureId>.json. */
export function FeatureValue(featureId, valueName)
{
    const values = featureEntry(featureId)?.values;
    if (!values || !Object.hasOwn(values, valueName))
    {
        const path = `${featureId}${labelConfig.keySeparator}${valueName}`;
        throw new Error(`${labelConfig.missingFeatureValueError}${path}`);
    }
    return values[valueName];
}

/** Bonus Poise's poisePerStack from features/defense/barrier.json, never copied into code. */
export function BarrierPoisePerStack()
{
    return FeatureValue(labelConfig.barrierFeatureId, labelConfig.poisePerStackValue);
}
