// Moves each deck's item keys into a loadout, so a deck holds cards only. Pure and browser-safe:
// the Studio entry points and tools/deploy-lists-migrate.mjs both run it, with the deploy config.

const ITEM_KEYS_FIELD = 'itemKeys';

function loadoutIdFor(deck, config)
{
    const bareId = deck.id.startsWith(config.deckIdPrefix)
        ? deck.id.slice(config.deckIdPrefix.length)
        : deck.id;
    return config.loadoutIdPrefix + bareId;
}

function buildLoadout(deck, config, nowIso)
{
    return {
        id: loadoutIdFor(deck, config),
        kind: config.loadoutKind,
        name: deck.name,
        assignedClassId: deck.assignedClassId ?? null,
        itemKeys: [...deck.itemKeys],
        deployMode: config.loadoutDeployMode,
        notes: deck.notes ?? '',
        createdAt: nowIso,
        updatedAt: nowIso,
    };
}

function hasItemKeys(deck)
{
    return Array.isArray(deck[ITEM_KEYS_FIELD]) && deck[ITEM_KEYS_FIELD].length > 0;
}

function withoutItemKeys(deck)
{
    const { [ITEM_KEYS_FIELD]: removed, ...rest } = deck;
    return rest;
}

/**
 * Decks without itemKeys, and the loadouts they need that `loadouts` lacks (same id means done).
 * Neither input changes.
 */
export function MigrateDeckItems(decks, loadouts, config, nowIso)
{
    const knownIds = new Set(loadouts.map((loadout) => loadout.id));
    const added = [];
    for (const deck of decks)
    {
        const loadoutId = loadoutIdFor(deck, config);
        if (hasItemKeys(deck) && !knownIds.has(loadoutId))
        {
            added.push(buildLoadout(deck, config, nowIso));
            knownIds.add(loadoutId);
        }
    }
    return {
        decks: decks.map(withoutItemKeys),
        addedLoadouts: added,
    };
}
