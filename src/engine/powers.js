// The Power keyword: a played card with the power tag is exhausted, and its triggers stay in play
// on the player as a dynamic entry source, for the fight or for the turn, as the card says.
import { powerRules as config } from '../content/generated/powerRules.js';
import {
    DYNAMIC_ENTRY_SOURCES,
    RegisterDynamicEntrySource,
} from './dynamicEntryHooks.js';

const EMPTY = [];
const ID_SEPARATOR = '#';

/** Whether the card definition carries the power tag. */
export function IsPowerCard(definition)
{
    return Array.isArray(definition?.tags) && definition.tags.includes(config.tag);
}

/** Whether a played card is exhausted by the keyword (a card of the skipped type keeps its own fate). */
export function PowerExhausts(definition)
{
    return IsPowerCard(definition) && definition.type !== config.ownCardTypeSkipped;
}

function durationOf(definition)
{
    const named = definition[config.durationField];
    return Object.values(config.durations).includes(named)
        ? named
        : config.defaultDuration;
}

/** Installs the card's triggers on the entity; a card with none installs nothing. */
export function InstallPower(entity, definition, instance)
{
    const triggers = definition?.triggers;
    if (!entity || !Array.isArray(triggers) || triggers.length === EMPTY.length)
    {
        return null;
    }
    const power = {
        id: [definition.id, instance.instanceId].join(ID_SEPARATOR),
        cardId: definition.id,
        duration: durationOf(definition),
        triggers: structuredClone(triggers),
    };
    entity[config.stateKey] = [
        ...(entity[config.stateKey] || EMPTY),
        power,
    ];
    return power;
}

/** Drops the Powers whose duration is the turn: called when the owner's next turn starts. */
export function ExpireTurnPowers(entity)
{
    if (!entity?.[config.stateKey])
    {
        return;
    }
    entity[config.stateKey] = entity[config.stateKey]
        .filter((power) => power.duration !== config.durations.turn);
}

/** The Powers an entity holds, as dynamic entries. */
export function PowersOf(entity)
{
    return entity?.[config.stateKey] || EMPTY;
}

RegisterDynamicEntrySource(
    DYNAMIC_ENTRY_SOURCES.power,
    (ctx, entity) => PowersOf(entity),
);
