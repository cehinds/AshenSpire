import { balance } from '../content/balance.js';

const WILDCARD = '*';
export const TAG_NOT_MATCHED = -1;

// Studio sets this while it previews an unsaved edit; null means the shipped config.
let previewDocument = null;

function isPlainObject(value)
{
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** The overrides laid over the base: objects merge key by key, anything else replaces. */
export function MergeRailSettings(base, overrides)
{
  if (!isPlainObject(base) || !isPlainObject(overrides))
  {
    return overrides === undefined ? base : overrides;
  }
  const merged = { ...base };
  for (const [key, value] of Object.entries(overrides))
  {
    merged[key] = MergeRailSettings(base[key], value);
  }
  return merged;
}

/** The settings one template gives: the base with that template's overrides on top. */
export function ResolveRailConfig(railDocument, templateId = railDocument.activeTemplate)
{
  const template = railDocument.templates?.[templateId];
  return MergeRailSettings(railDocument.base, template?.overrides || {});
}

/** The settings card faces use now: the preview document if Studio set one, else the game's. */
export function ActiveRailConfig()
{
  return ResolveRailConfig(previewDocument || balance.cardIconRail);
}

/** Studio hands in the rail's base settings (box, size, gap, placement) as the editor holds them. */
export function SetRailMarkBoxPreview(base)
{
  const { markBox, sizeCqw, gapCqw, placement } = base;
  Object.assign(balance.cardIconRail.base, { markBox, sizeCqw, gapCqw, placement });
}

/** Studio hands in the document it is editing, or null to go back to the game's. */
export function SetRailPreviewDocument(railDocument)
{
  previewDocument = railDocument || null;
}

/** True when the pattern is the tag id, or ends in * and the tag id starts with the rest. */
export function MatchesTagPattern(pattern, tagId)
{
  if (!pattern.endsWith(WILDCARD))
  {
    return pattern === tagId;
  }
  return tagId.startsWith(pattern.slice(0, -WILDCARD.length));
}

/** The place of the first pattern that matches the tag id, or -1 when none does. */
export function TagPatternIndex(patterns, tagId)
{
  return (patterns || []).findIndex(pattern => MatchesTagPattern(pattern, tagId));
}
