// Single reader for attribute IDs: reads from live registries/content when available,
// falling back to the compiled games/ashenspire/content/attributes.json list.
import { attributes as shippedAttributes } from '../content/attributes.js';

const DEFAULT_ATTRIBUTE_IDS = Object.freeze(shippedAttributes.map((row) => row.id));

function extractIds(list)
{
    if (!Array.isArray(list) || !list.length)
    {
        return null;
    }
    const ids = list.map((row) => row?.id || row).filter(Boolean);
    return ids.length
        ? ids
        : null;
}

/** The shipped attribute ID list from games/ashenspire/content/attributes.json. */
export function DefaultAttributeIds()
{
    return DEFAULT_ATTRIBUTE_IDS;
}

/** Attribute IDs from a combat context, run, registries, options, or array; falls back to shipped. */
export function AttributeIdsOf(subject = null)
{
    const registryIds = subject?.registries?.attributes?.ids?.()
        || subject?.attributes?.ids?.();
    if (Array.isArray(registryIds) && registryIds.length)
    {
        return registryIds;
    }
    return extractIds(subject?.attributeIds)
        || extractIds(subject?.attributes)
        || extractIds(subject)
        || DEFAULT_ATTRIBUTE_IDS;
}
