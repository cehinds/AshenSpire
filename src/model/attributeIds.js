// Single reader for attribute IDs: reads from live registries/content when available,
// falling back to the compiled content/source/attributes.json list.
import { attributes as shippedAttributes } from '../content/attributes.js';

const DEFAULT_ATTRIBUTE_IDS = Object.freeze(shippedAttributes.map((row) => row.id));

/** The shipped attribute ID list from content/source/attributes.json. */
export function DefaultAttributeIds()
{
    return DEFAULT_ATTRIBUTE_IDS;
}

/** Attribute IDs from a combat context, run, registries object, or array; falls back to shipped. */
export function AttributeIdsOf(subject = null)
{
    const registryIds = subject?.registries?.attributes?.ids?.()
        || subject?.attributes?.ids?.();
    if (Array.isArray(registryIds) && registryIds.length)
    {
        return registryIds;
    }
    if (Array.isArray(subject?.attributes) && subject.attributes.length)
    {
        return subject.attributes.map((row) => row.id).filter(Boolean);
    }
    if (Array.isArray(subject) && subject.length)
    {
        return subject.map((row) => row?.id || row).filter(Boolean);
    }
    return DEFAULT_ATTRIBUTE_IDS;
}
