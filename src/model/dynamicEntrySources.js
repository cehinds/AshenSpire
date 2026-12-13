import { PassiveModifiersOf } from './passiveTriggers.js';

const registeredSources = new Map();

/**
 * Registers a dynamic entry source resolver `(ctx, entity) => entry[]`.
 * Returns an unregister callback so modular features and tests can clean up.
 */
export function RegisterDynamicEntrySource(sourceId, resolveEntries)
{
    registeredSources.set(sourceId, resolveEntries);
    return () =>
    {
        if (registeredSources.get(sourceId) === resolveEntries)
        {
            registeredSources.delete(sourceId);
        }
    };
}

/** The passive modifiers of every entry the registered sources give `entity`. */
export function DynamicEntryModifiers(ctx, entity)
{
    if (!entity)
    {
        return [];
    }
    return [...registeredSources.values()].flatMap(resolveEntries => (resolveEntries(ctx, entity) || [])
        .flatMap(entry => PassiveModifiersOf(entry?.triggers)));
}

export function EntrySources()
{
    return registeredSources.entries();
}
