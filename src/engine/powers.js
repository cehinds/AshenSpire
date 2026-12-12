// The Power keyword: a played card with the power tag is exhausted, and its triggers stay in play
// on the player as a dynamic entry source, for the fight or for the turn, as the card says.
// Tunables: balance.combatRules.power.
import {
    DYNAMIC_ENTRY_SOURCES,
    RegisterDynamicEntrySource,
} from './dynamicEntryHooks.js';
import { ApplyPoolModifiersToEntity } from '../model/entityModifiers.js';

const EMPTY = [];
const ID_SEPARATOR = '#';

function rulesOf(ctx)
{
    return ctx.registries.balance.combatRules.power;
}

// A context with no balance registry holds no Powers, so a bare entity read stays empty.
function hasPowerRules(ctx)
{
    return Boolean(ctx?.registries?.balance?.combatRules?.power);
}

/** Re-reads the entity's pool modifiers so a Power's bonus follows its time in play. */
function refreshPools(ctx, entity)
{
    const check = ctx.evalPredicate
        ? pred => ctx.evalPredicate(pred, { owner: entity })
        : null;
    ApplyPoolModifiersToEntity(ctx, entity, check);
}

/** Whether the card definition carries the power tag. */
export function IsPowerCard(ctx, definition)
{
    return Array.isArray(definition?.tags) && definition.tags.includes(rulesOf(ctx).tag);
}

/** Whether a played card is exhausted by the keyword (a card of the skipped type keeps its own fate). */
export function PowerExhausts(ctx, definition)
{
    return IsPowerCard(ctx, definition) && definition.type !== rulesOf(ctx).skippedCardType;
}

function durationOf(rules, definition)
{
    const named = definition[rules.durationField];
    return Object.values(rules.durations).includes(named)
        ? named
        : rules.defaultDuration;
}

/** Installs a Power card's triggers on the entity; any other card installs nothing. */
export function InstallPower(ctx, entity, definition, instance)
{
    const triggers = definition?.triggers;
    if (!entity || !IsPowerCard(ctx, definition))
    {
        return null;
    }
    if (!Array.isArray(triggers) || triggers.length === EMPTY.length)
    {
        return null;
    }
    const rules = rulesOf(ctx);
    const power = {
        id: [definition.id, instance.instanceId].join(ID_SEPARATOR),
        cardId: definition.id,
        duration: durationOf(rules, definition),
        triggers: structuredClone(triggers),
    };
    entity[rules.stateKey] = [
        ...(entity[rules.stateKey] || EMPTY),
        power,
    ];
    refreshPools(ctx, entity);
    return power;
}

/** Drops the Powers whose duration is the turn: called when the owner's next turn starts. */
export function ExpireTurnPowers(ctx, entity)
{
    const rules = rulesOf(ctx);
    if (!entity?.[rules.stateKey])
    {
        return;
    }
    entity[rules.stateKey] = entity[rules.stateKey]
        .filter((power) => power.duration !== rules.durations.turn);
    refreshPools(ctx, entity);
}

/** The Powers an entity holds, as dynamic entries. */
export function PowersOf(ctx, entity)
{
    if (!hasPowerRules(ctx))
    {
        return EMPTY;
    }
    return entity?.[rulesOf(ctx).stateKey] || EMPTY;
}

RegisterDynamicEntrySource(
    DYNAMIC_ENTRY_SOURCES.power,
    (ctx, entity) => PowersOf(ctx, entity),
);
