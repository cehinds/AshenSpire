// How cards, intents and logs print a status grant: a status whose feature has a `parts.face`
// part reads as another feature (Bonus Poise as Poise), times its per-stack value.
import { featureCatalog } from '../../content/generated/featureCatalog.js';
import { LookUpPath } from '../valuePath.js';

const APPLY_STATUS_OP = 'applyStatus';
const NO_SCALE = 1;
const FACE_PART = 'face';

function faceFeatures(catalog)
{
    return Object.values(catalog.features).filter(feature => feature.parts?.[FACE_PART]);
}

function faceForStatus(statusId, catalog)
{
    const feature = faceFeatures(catalog).find(entry => entry.statusId === statusId);
    return feature?.parts[FACE_PART] ?? null;
}

function statusOfEffect(effect, catalog)
{
    if (effect?.op === APPLY_STATUS_OP)
    {
        return effect.status;
    }
    const granting = faceFeatures(catalog)
        .find(feature => feature.parts[FACE_PART].grantOps?.includes(effect?.op));
    return granting?.statusId ?? null;
}

// The first positive number a fight or the registries set for this face, else the feature's own.
function sourcedPerStack(face, source)
{
    for (const path of face.ruleSources ?? [])
    {
        const value = LookUpPath(source ?? {}, path).value;
        if (Number.isFinite(value) && value > 0)
        {
            return value;
        }
    }
    return face.perStack;
}

// True when a grant of `statusId` prints as another feature (its feature has `parts.face`).
export function StatusHasFace(statusId, catalog = featureCatalog)
{
    return faceForStatus(statusId, catalog) !== null;
}

// The word a grant of `statusId` prints as: the name of the feature its face names, or null.
export function StatusFaceWord(statusId, catalog = featureCatalog)
{
    const face = faceForStatus(statusId, catalog);
    return face
        ? catalog.features[face.asFeature]?.name ?? null
        : null;
}

// The number one stack of `statusId` prints as (Bonus Poise: its Poise per stack), else 1.
export function StatusFaceScale(statusId, source, catalog = featureCatalog)
{
    const face = faceForStatus(statusId, catalog);
    return face
        ? sourcedPerStack(face, source)
        : NO_SCALE;
}

// The scale for an effect that grants a status (applyStatus, or an op the face lists), else 1.
export function EffectFaceScale(effect, source, catalog = featureCatalog)
{
    const statusId = statusOfEffect(effect, catalog);
    return statusId
        ? StatusFaceScale(statusId, source, catalog)
        : NO_SCALE;
}
