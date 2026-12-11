// What a loadout's carriers change in a character's numbers: each relic, weapon and armour
// piece contributes its `modifiers` and the passive triggers' modifier effects, read by the
// same rules the game mounts them with (src/model/passiveTriggers.js, entityModifiers.js).
import {
    MODIFIER_TARGET,
    PassiveModifiersOf,
    ResolveModifierStack,
    StatModifierTarget,
} from '../../../engineAdapter.js';
import words from './characterClassCard.json' with { type: 'json' };

const NONE = 0;
const STAT_PREFIX = StatModifierTarget('');
const POOL_KEYS = Object.freeze(
    {
        [MODIFIER_TARGET.poolHp]: 'hp',
        [MODIFIER_TARGET.poolStamina]: 'sp',
        [MODIFIER_TARGET.poolMana]: 'mp',
    },
);

let projectCarrierSource = () => undefined;

/** Lets the live Studio hand over the open project's own relic and gear rows. */
export function UseProjectCarriers(source)
{
    projectCarrierSource = source;
}

function carrierModifiers(definition)
{
    const triggers = definition?.triggers ?? definition?.eventTriggers;
    const source = definition?.name ?? definition?.id;
    return [
        ...(definition?.modifiers ?? []),
        ...PassiveModifiersOf(triggers),
    ].map((modifier) => ({ source, ...modifier }));
}

function gearRow(registries, pieceId)
{
    const rows = registries?.gameProfile?.content?.gear ?? [];
    return projectCarrierSource(words.carrierKinds.gear, pieceId)
        ?? rows.find((row) => (row.source?.id ?? row.id) === pieceId);
}

function relicDefinitions(loadout, registries)
{
    const ids = [
        loadout.startingRelic,
        loadout.kitRelic,
        ...(loadout.relics ?? []),
    ].filter(Boolean);
    return [...new Set(ids)]
        .map((id) => projectCarrierSource(words.carrierKinds.relics, id)
            ?? (registries.relics?.has?.(id) ? registries.relics.get(id) : undefined))
        .filter(Boolean);
}

/** Every unconditional modifier the character's relics and worn gear carry. */
export function LoadoutModifiers(hydrated, registries)
{
    const loadout = hydrated?.loadout;
    if (!loadout || !registries)
    {
        return [];
    }
    const gearIds = [
        loadout.mainHand,
        loadout.offHand,
        loadout.equipSlot,
        loadout.armor,
    ].filter(Boolean);
    const carriers = [
        ...relicDefinitions(loadout, registries),
        ...gearIds.map((id) => gearRow(registries, id)),
    ];
    return carriers
        .flatMap(carrierModifiers)
        .filter((modifier) => !modifier.if);
}

/** One attribute's base resolved through the stack: { base, value, steps }. */
export function AttributeStack(modifiers, attributeId, base)
{
    return ResolveModifierStack(modifiers, StatModifierTarget(attributeId), Number(base) || NONE);
}

/** The attributes with every stat modifier resolved by the stack. */
export function EffectiveAttributes(attributes, modifiers)
{
    const result = { ...attributes };
    const ids = new Set(modifiers
        .filter((modifier) => modifier.target?.startsWith(STAT_PREFIX))
        .map((modifier) => modifier.target.slice(STAT_PREFIX.length)));
    for (const id of ids)
    {
        result[id] = AttributeStack(modifiers, id, result[id]).value;
    }
    return result;
}

/** The pool changes (hp, sp, mp) the modifiers make, as bonus amounts. */
export function PoolChanges(modifiers)
{
    const changes = {};
    for (const modifier of modifiers)
    {
        const key = POOL_KEYS[modifier.target];
        if (key)
        {
            changes[key] = (changes[key] ?? NONE) + (Number(modifier.amount) || NONE);
        }
    }
    return changes;
}
