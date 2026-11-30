// src/model/scoringLayers.js — scoring layers the owner switches on and off (scoring.layers).
//
// Pure and headless. A layer that is off has each of its whenOff paths set to its value before
// scoring; the game and Score Studio both read scoring through WithScoringLayers.
import { METADATA_KEY_PREFIX } from '../content/noteKeys.js';

export const SCORING_LAYERS_KEY = 'layers';
export const SCORING_LAYER_PATH_SEPARATOR = '.';
export const SCORING_LAYER_WILDCARD = '*';

const LAYERED_MARKER = Symbol('ashenspire.scoringLayersApplied');
const SIGNATURE_SEPARATOR = '|';

// The last layered copy of each table, with the layer signature it was built for.
const layeredCopies = new WeakMap();

function IsContainer(value)
{
  return value !== null && typeof value === 'object';
}

function IsDataKey(key)
{
  return !key.startsWith(METADATA_KEY_PREFIX);
}

function LayerEntries(scoring)
{
  const layers = scoring?.[SCORING_LAYERS_KEY];
  if (!IsContainer(layers))
  {
    return [];
  }
  return Object.entries(layers).filter(([id, layer]) => IsDataKey(id) && IsContainer(layer));
}

function IsLayerEntryOn(layer)
{
  return layer?.enabled !== false;
}

// The keys of `node` one path step names: every data key for the wildcard, else the key if present.
function StepKeys(node, step)
{
  if (step === SCORING_LAYER_WILDCARD)
  {
    return Object.keys(node).filter(IsDataKey);
  }
  return Object.hasOwn(node, step)
    ? [step]
    : [];
}

// Whether the path below `node` reaches at least one existing, non-container field.
function PathReachesField(node, steps)
{
  if (!IsContainer(node))
  {
    return false;
  }
  const [step, ...rest] = steps;
  return StepKeys(node, step).some((key) =>
  {
    const child = node[key];
    return rest.length
      ? PathReachesField(child, rest)
      : !IsContainer(child);
  });
}

function OwnedCopy(value, owned)
{
  if (owned.has(value))
  {
    return value;
  }
  const copy = Array.isArray(value)
    ? [...value]
    : { ...value };
  owned.add(copy);
  return copy;
}

// Sets every field the path reaches in `node` (a copy this call owns), copying each object on the way.
function PatchPath(node, steps, value, owned)
{
  const [step, ...rest] = steps;
  for (const key of StepKeys(node, step))
  {
    const child = node[key];
    if (!rest.length)
    {
      if (!IsContainer(child))
      {
        node[key] = value;
      }
      continue;
    }
    if (!PathReachesField(child, rest))
    {
      continue;
    }
    node[key] = OwnedCopy(child, owned);
    PatchPath(node[key], rest, value, owned);
  }
}

function ApplyWhenOff(patched, whenOff, owned)
{
  for (const [path, value] of Object.entries(whenOff || {}))
  {
    if (!IsDataKey(path))
    {
      continue;
    }
    PatchPath(patched, path.split(SCORING_LAYER_PATH_SEPARATOR), value, owned);
  }
}

// Which layers are off and what they set; a flipped flag or edited whenOff gives a new signature.
function OffLayersSignature(offLayers)
{
  return offLayers
    .map(([id, layer]) => `${id}=${JSON.stringify(layer.whenOff ?? null)}`)
    .join(SIGNATURE_SEPARATOR);
}

function BuildLayeredCopy(scoring, offLayers)
{
  const owned = new WeakSet();
  const patched = OwnedCopy(scoring, owned);
  for (const [, layer] of offLayers)
  {
    ApplyWhenOff(patched, layer.whenOff, owned);
  }
  Object.defineProperty(patched, LAYERED_MARKER, { value: true });
  return patched;
}

/** The ids of the scoring layers a table defines, in file order. */
export function ScoringLayerIds(scoring)
{
  return LayerEntries(scoring).map(([id]) => id);
}

/** Whether a layer is on; a missing layer or a missing `enabled` counts as on. */
export function IsScoringLayerOn(scoring, id)
{
  const layers = scoring?.[SCORING_LAYERS_KEY];
  const layer = IsContainer(layers)
    ? layers[id]
    : null;
  return IsLayerEntryOn(layer);
}

/**
 * The scoring table with every off layer applied. Returns `scoring` itself when every layer is on;
 * otherwise a copy that shares every object no whenOff path touches. Calling it on its own result is a no-op.
 */
export function WithScoringLayers(scoring)
{
  if (!IsContainer(scoring) || scoring[LAYERED_MARKER])
  {
    return scoring;
  }
  const offLayers = LayerEntries(scoring).filter(([, layer]) => !IsLayerEntryOn(layer));
  if (!offLayers.length)
  {
    return scoring;
  }
  const signature = OffLayersSignature(offLayers);
  const cached = layeredCopies.get(scoring);
  if (cached?.signature === signature)
  {
    return cached.patched;
  }
  const patched = BuildLayeredCopy(scoring, offLayers);
  layeredCopies.set(scoring, {
    signature,
    patched,
  });
  return patched;
}
