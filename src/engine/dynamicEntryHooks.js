// Generic, data-driven runtime hooks for dynamically authored combat entries
// (stances, custom tags, or any future authored effect/trigger source).
// Source prefixes, origin kinds, meta flags, and target tokens live in
// games/ashenspire/content/dynamicEntryHooks.json.
import { dynamicEntryHooks as config } from '../content/generated/dynamicEntryHooks.js';
import { ActiveStanceEntriesFor } from '../model/stanceList.js';
import { TriangleRules } from '../model/simpleCombatFlags.js';
import { PassiveModifiersOf } from '../model/passiveTriggers.js';

export const DYNAMIC_ENTRY_SOURCES = Object.freeze(
    Object.fromEntries(Object.keys(config.sources || {}).map(id => [id, id])),
);
const registeredSources = new Map();

function sourceSpec(sourceId)
{
    return {
        ...config.defaults,
        ...(config.sources?.[sourceId] || {}),
    };
}

function buildTriggerKey(spec, ownerKey, entryId, index, suffix)
{
    const parts = [
        spec.keyPrefix,
        ownerKey,
        entryId,
        index,
    ];
    if (suffix)
    {
        parts.push(suffix);
    }
    return parts.join(config.keySeparator);
}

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

/** Filters an entry's `effects` to structured combat effect objects (`{ op, ... }`). */
export function StructuredEntryEffects(entry)
{
    if (!Array.isArray(entry?.effects))
    {
        return [];
    }
    return entry.effects.filter(effect =>
        effect !== null && typeof effect === 'object' && typeof effect.op === 'string' && effect.op);
}

/** Collects `{ key, trigger, origin }` rows from all registered dynamic entry sources. */
export function DynamicEntryTriggers(ctx, entity, ownerKey, suffix = '')
{
    if (!entity)
    {
        return [];
    }
    const rows = [];
    for (const [sourceId, resolveEntries] of registeredSources)
    {
        const entries = resolveEntries(ctx, entity) || [];
        if (!entries.length)
        {
            continue;
        }
        const spec = sourceSpec(sourceId);
        for (const entry of entries)
        {
            const triggers = Array.isArray(entry?.triggers)
                ? entry.triggers
                : [];
            triggers.forEach((trigger, index) => rows.push({
                key: buildTriggerKey(spec, ownerKey, entry.id, index, suffix),
                trigger,
                origin: {
                    kind: spec.originKind,
                    id: entry.id,
                },
            }));
        }
    }
    return rows;
}

/** True when any dynamic entry trigger on `entity` passes `listens`. */
export function HasDynamicEntryTriggers(ctx, entity, listens)
{
    const rows = DynamicEntryTriggers(ctx, entity, entity?.id || '');
    return rows.length > 0 && listens(rows.map(row => row.trigger));
}

/**
 * Enqueues all structured combat effects on `entries` for `entity` using the
 * JSON-configured origin kind, meta flag, and self-target token for `sourceId`.
 */
export function EnqueueDynamicEntryEffects(ctx, entity, entries, sourceId)
{
    if (!entity || !Array.isArray(entries) || typeof ctx?.enqueue !== 'function')
    {
        return;
    }
    const spec = sourceSpec(sourceId);
    for (const entry of entries)
    {
        for (const effect of StructuredEntryEffects(entry))
        {
            const target = effect.target === config.selfTarget
                ? entity
                : null;
            const meta = {
                ...(spec.metaFlag ? { [spec.metaFlag]: true } : {}),
                triggeredBy: {
                    kind: spec.originKind,
                    id: entry.id,
                    ownerId: entity.id,
                },
            };
            ctx.enqueue({
                effect: structuredClone(effect),
                source: entity,
                owner: entity,
                target,
                meta,
            });
        }
    }
}

RegisterDynamicEntrySource(
    DYNAMIC_ENTRY_SOURCES.stance,
    (ctx, entity) => ActiveStanceEntriesFor(TriangleRules(ctx), entity?.combatStance),
);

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
