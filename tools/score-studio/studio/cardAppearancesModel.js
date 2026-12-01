// Pure data queries and edits for per-card appearances across decks, starter decks, and pools.
import config from './cardAppearances.json' with { type: 'json' };

const {
    sharedDeckId,
    defaultTag,
    poolScopes,
    minCopies,
    maxCopies,
} = config;

function copyCountInList(entries, cardId)
{
    const found = (entries || []).find(entry => entry.card === cardId);
    return found
        ? Number(found.copies) || 0
        : 0;
}

function clampCopies(value)
{
    const numeric = Number(value) || 0;
    return Math.max(minCopies, Math.min(maxCopies, Math.round(numeric)));
}

function updateDeckEntries(entries, cardId, copies)
{
    const nextCopies = clampCopies(copies);
    const list = (entries || []).map(entry => ({ ...entry }));
    const index = list.findIndex(entry => entry.card === cardId);
    if (nextCopies <= minCopies)
    {
        if (index >= 0)
        {
            list.splice(index, 1);
        }
        return list;
    }
    if (index >= 0)
    {
        list[index].copies = nextCopies;
        return list;
    }
    list.push({
        card: cardId,
        copies: nextCopies,
    });
    return list;
}

function collectCustomDecks(cardId, customDecks)
{
    return (customDecks || [])
        .filter(deck => (deck.cardIds || []).includes(cardId))
        .map(deck => ({
            id: deck.id,
            name: deck.name,
            copies: Math.max(1, Number(deck.copies?.[cardId]) || 1),
        }));
}

function collectStarterDecks(cardId, starterDeck)
{
    if (!starterDeck)
    {
        return [];
    }
    const rows = [{
        key: sharedDeckId,
        isShared: true,
        copies: copyCountInList(starterDeck.shared, cardId),
        isSpecial: false,
    }];
    const specials = starterDeck.classSpecials || {};
    for (const [classId, entries] of Object.entries(starterDeck.classDecks || {}))
    {
        rows.push({
            key: classId,
            isShared: false,
            copies: copyCountInList(entries, cardId),
            isSpecial: specials[classId] === cardId,
        });
    }
    return rows;
}

function collectPoolEntries(cardId, cardPools)
{
    const matches = [];
    for (const [poolId, pool] of Object.entries(cardPools || {}))
    {
        for (const [tagKey, mappedId] of Object.entries(pool.byTag || {}))
        {
            if (mappedId === cardId)
            {
                matches.push({
                    poolId,
                    slot: pool.slot || '',
                    scope: poolScopes.byTag,
                    scopeKey: tagKey,
                });
            }
        }
        for (const [classKey, classMap] of Object.entries(pool.byClass || {}))
        {
            for (const [tagKey, mappedId] of Object.entries(classMap || {}))
            {
                if (mappedId === cardId)
                {
                    matches.push({
                        poolId,
                        slot: pool.slot || '',
                        scope: poolScopes.byClass,
                        scopeKey: classKey,
                        tagKey,
                    });
                }
            }
        }
    }
    return matches;
}

/** Collects every deck, starter deck, and card pool entry referencing `cardId`. */
export function CollectCardAppearances(cardId, sources)
{
    const pools = sources?.cardPools || {};
    return {
        decks: collectCustomDecks(cardId, sources?.customDecks),
        starterDecks: collectStarterDecks(cardId, sources?.starterDeck),
        cardPools: collectPoolEntries(cardId, pools),
        availablePools: Object.keys(pools),
    };
}

/** Returns a cloned starterDeck with `cardId` set to `copies` in `targetKey` (0 removes it). */
export function SetStarterDeckCopies(starterDeck, targetKey, cardId, copies)
{
    const next = structuredClone(starterDeck);
    if (targetKey === sharedDeckId)
    {
        next.shared = updateDeckEntries(next.shared, cardId, copies);
        return next;
    }
    next.classDecks = next.classDecks || {};
    next.classDecks[targetKey] = updateDeckEntries(
        next.classDecks[targetKey],
        cardId,
        copies,
    );
    return next;
}

/** Returns a cloned cardPools mapping `poolId.byTag[tagKey]` to `cardId`. */
export function SetCardPoolCard(cardPools, poolId, cardId, tagKey = defaultTag)
{
    const next = structuredClone(cardPools);
    if (!next[poolId])
    {
        return next;
    }
    next[poolId].byTag = next[poolId].byTag || {};
    next[poolId].byTag[tagKey] = cardId;
    return next;
}

/** Returns a cloned cardPools with the given pool entry removed. */
export function RemoveCardPoolCard(cardPools, poolId, scope, scopeKey, tagKey = '')
{
    const next = structuredClone(cardPools);
    const pool = next[poolId];
    if (!pool)
    {
        return next;
    }
    if (scope === poolScopes.byTag && pool.byTag)
    {
        delete pool.byTag[scopeKey];
    }
    else if (scope === poolScopes.byClass && pool.byClass?.[scopeKey])
    {
        delete pool.byClass[scopeKey][tagKey];
    }
    return next;
}
