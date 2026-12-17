// The engine's read side of the feature catalog that content-build compiles from
// games/ashenspire/content/features/: one accessor for every feature, no per-feature code.
import { featureCatalog } from '../../content/generated/featureCatalog.js';
import { LookUpPath } from '../valuePath.js';

const DAMAGE_STAGE_KIND = 'damageStage';
const CORE_STATUS_PART = 'coreStatus';
const TURN_START_EVENT = 'ownerTurnStart';
const LOSE_STACKS_METHOD = 'loseStacks';

// The compiled feature `featureId`; throws on an unknown id so a typo fails loudly.
export function FeatureEntry(featureId, catalog = featureCatalog)
{
    const feature = catalog.features[featureId];
    if (!feature)
    {
        throw new Error(`Unknown feature '${featureId}'`);
    }
    return feature;
}

// The value at `path` inside feature `featureId` (for example 'values.poisePerStack').
export function FeatureValue(featureId, path, catalog = featureCatalog)
{
    const { found, value } = LookUpPath(FeatureEntry(featureId, catalog), path);
    if (!found)
    {
        throw new Error(`Feature '${featureId}' has no '${path}'`);
    }
    return value;
}

// Every status id a feature file defines.
export function FeatureStatusIds(catalog = featureCatalog)
{
    const ids = Object.values(catalog.features)
        .map(feature => feature.statusId)
        .filter(Boolean);
    return new Set(ids);
}

// Status id to the `parts.coreStatus` of its feature: how the Core rules word that status.
export function FeatureCoreStatusParts(catalog = featureCatalog)
{
    const parts = new Map();
    for (const feature of Object.values(catalog.features))
    {
        const part = feature.parts?.[CORE_STATUS_PART];
        if (feature.statusId && part)
        {
            parts.set(feature.statusId, part);
        }
    }
    return parts;
}

// Stacks each feature status loses at the start of its holder's turn (its loseStacks rule).
export function TurnStartStackLosses(catalog = featureCatalog)
{
    const losses = new Map();
    for (const feature of Object.values(catalog.features))
    {
        const steps = (feature.rules ?? [])
            .filter(rule => rule.on === TURN_START_EVENT)
            .flatMap(rule => rule.do ?? []);
        const loss = steps.find(step => step.method === LOSE_STACKS_METHOD);
        if (feature.statusId && Number.isFinite(loss?.amount))
        {
            losses.set(feature.statusId, loss.amount);
        }
    }
    return losses;
}

// True when feature `featureId` and everything it requires is switched on.
export function FeatureIsOn(featureId, catalog = featureCatalog)
{
    return FeatureEntry(featureId, catalog).on === true;
}


// A feature whose switch rides in the game profile is left to each fight's profile.
function profileSwitched(feature, catalog)
{
    const part = catalog.parent.switches?.profilePart;
    return Boolean(part && feature.parts?.[part]);
}

// Off at build time: switched off in its own file, or needing a feature that is. A profile
// switch never counts, so a fight whose profile turns Poise on keeps Staggered.
function offAtBuild(featureId, catalog, path = [])
{
    const feature = catalog.features[featureId];
    if (!feature || path.includes(featureId) || profileSwitched(feature, catalog))
    {
        return false;
    }
    if (feature.enabled === false)
    {
        return true;
    }
    const nextPath = [
        ...path,
        featureId,
    ];
    return (feature.requires ?? []).some(required => offAtBuild(required, catalog, nextPath));
}

function offFeatures(catalog)
{
    return Object.values(catalog.features).filter(feature => offAtBuild(feature.id, catalog));
}

function stageMethodsOf(feature, catalog)
{
    const steps = (feature.rules ?? []).flatMap(rule => rule.do ?? []);
    return steps
        .map(step => step.method)
        .filter(method => catalog.methods.methods[method]?.kind === DAMAGE_STAGE_KIND);
}

// Status ids whose feature is switched off: applying one does nothing.
export function SwitchedOffStatusIds(catalog = featureCatalog)
{
    const ids = offFeatures(catalog)
        .map(feature => feature.statusId)
        .filter(Boolean);
    return new Set(ids);
}

// Damage stages run by a switched-off feature: the protection pipeline skips them.
export function SwitchedOffDamageStages(catalog = featureCatalog)
{
    const stages = offFeatures(catalog).flatMap(feature => stageMethodsOf(feature, catalog));
    return new Set(stages);
}
