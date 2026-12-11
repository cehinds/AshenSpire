// What a loadout's carriers change in a character's numbers: each relic, weapon and armour
// piece contributes its `modifiers` and the passive triggers' modifier effects, read by the
// same rules the game mounts them with (src/model/passiveTriggers.js, entityModifiers.js).
import { PassiveModifiersOf } from '../../../../../src/model/passiveTriggers.js';
import { MODIFIER_TARGET, StatModifierTarget } from '../../../../../src/model/entityModifiers.js';

const NONE = 0;
const STAT_PREFIX = StatModifierTarget('');
const POOL_KEYS = Object.freeze(
    {
        [MODIFIER_TARGET.poolHp]: 'hp',
        [MODIFIER_TARGET.poolStamina]: 'sp',
        [MODIFIER_TARGET.poolMana]: 'mp',
    },
);

function carrierModifiers(definition)
{
    const triggers = definition?.triggers ?? definition?.eventTriggers;
    return [
        ...(definition?.modifiers ?? []),
        ...PassiveModifiersOf(triggers),
    ];
}

function gearRow(registries, pieceId)
{
    const rows = registries?.gameProfile?.content?.gear ?? [];
    return rows.find((row) => (row.source?.id ?? row.id) === pieceId);
}

function relicDefinitions(loadout, registries)
{
    const ids = [
        loadout.startingRelic,
        loadout.kitRelic,
        ...(loadout.relics ?? []),
    ].filter(Boolean);
    return [...new Set(ids)]
        .filter((id) => registries.relics?.has?.(id))
        .map((id) => registries.relics.get(id));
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

/** The attributes with every stat modifier added. */
export function EffectiveAttributes(attributes, modifiers)
{
    const result = { ...attributes };
    for (const modifier of modifiers)
    {
        if (modifier.target?.startsWith(STAT_PREFIX))
        {
            const id = modifier.target.slice(STAT_PREFIX.length);
            result[id] = (Number(result[id]) || NONE) + (Number(modifier.amount) || NONE);
        }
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
