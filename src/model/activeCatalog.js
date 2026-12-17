// Runtime and test accessor for the auto-generated active catalog of attributes, tags,
// mechanics, statuses, damage types, acts, tiers, cards, enemies, and reward pools.
import ACTIVE_CATALOG from '../../games/ashenspire/derived/activeCatalog.json' with { type: 'json' };

/** Returns the full active catalog snapshot generated from authored JSON/CSV sources. */
export function ActiveCatalog()
{
    return ACTIVE_CATALOG;
}

/** Returns the list of currently active attribute IDs. */
export function ActiveAttributeIdsFromCatalog(catalog = ACTIVE_CATALOG)
{
    return catalog.attributes.map((item) => item.id);
}

/** Returns the list of currently active tag IDs. */
export function ActiveTagsFromCatalog(catalog = ACTIVE_CATALOG)
{
    return catalog.tags.active;
}

/** Returns the list of currently active mechanic/feature IDs. */
export function ActiveMechanicsFromCatalog(catalog = ACTIVE_CATALOG)
{
    return catalog.mechanics.active;
}

/** True when `tagId` is currently active in the catalog. */
export function IsCatalogTagActive(tagId, catalog = ACTIVE_CATALOG)
{
    return catalog.tags.active.includes(tagId);
}

/** True when `mechanicId` is currently active in the catalog. */
export function IsCatalogMechanicActive(mechanicId, catalog = ACTIVE_CATALOG)
{
    return catalog.mechanics.active.includes(mechanicId);
}
