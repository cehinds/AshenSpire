const ORIGIN_REGISTRIES = Object.freeze({
    card: 'cards',
    relic: 'relics',
    status: 'statuses',
    stance: 'stances',
    enemy: 'enemies',
});

export function EventOriginMatches(event, origin)
{
    if (!origin || typeof origin.id !== 'string')
    {
        return false;
    }
    if (origin.kind === 'card')
    {
        return event.cardId === origin.id;
    }
    if (origin.kind === 'move')
    {
        return event.moveId === origin.id;
    }
    if (origin.kind === 'relic' && event.type === 'relicTriggered')
    {
        return event.relicId === origin.id;
    }
    return event.triggeredBy?.kind === origin.kind && event.triggeredBy.id === origin.id;
}

export function EventOriginReferenceExists(origin, bundle)
{
    const registry = ORIGIN_REGISTRIES[origin?.kind];
    const rows = registry ? bundle[registry] : bundle.enemyMoves;
    if (!registry && origin?.kind !== 'move')
    {
        return false;
    }
    return rows instanceof Set
        ? rows.has(origin.id)
        : (rows || []).some((entry) => entry.id === origin.id);
}
