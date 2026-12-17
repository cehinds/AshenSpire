import { combatStatusRules } from '../../content/combatStatusRules.js';
import { deepFreeze } from '../../model/registries.js';

// Share only proven immutable JSON rule graphs. Custom expansion tables may be
// mutable below a frozen root, so their preview copy must stay fresh.
const provenFrozenStatusRules = new WeakSet();

function isFrozenContainer(value)
{
    const proto = Object.getPrototypeOf(value);
    if (!Object.isFrozen(value))
    {
        return false;
    }
    const plain = Array.isArray(value)
        ? proto === Array.prototype
        : proto === Object.prototype || proto === null;
    return plain && !Object.getOwnPropertySymbols(value).length;
}

function deeplyFrozenStatusRules(value, visiting)
{
    if (value === null || typeof value === 'string' || typeof value === 'boolean')
    {
        return true;
    }
    if (typeof value === 'number')
    {
        return Number.isFinite(value);
    }
    if (typeof value !== 'object')
    {
        return false;
    }
    if (provenFrozenStatusRules.has(value))
    {
        return true;
    }
    if (!isFrozenContainer(value) || visiting?.has(value))
    {
        return false;
    }
    visiting ??= new WeakSet();
    visiting.add(value);
    for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(value)))
    {
        // Frozen accessors and objects such as Date/Map/Set are not immutable JSON.
        if (
            !Object.hasOwn(descriptor, 'value')
            || !deeplyFrozenStatusRules(descriptor.value, visiting)
        )
        {
            return false;
        }
    }
    visiting.delete(value);
    provenFrozenStatusRules.add(value);
    return true;
}

/**
 * Shares proven immutable rules and isolates mutable status metadata from the live fight.
 * @param {object} combat The fight whose rules supply the card face.
 * @returns {object} Deeply frozen status rules safe for the preview reader.
 */
export function PreviewStatusRules(combat)
{
    const source = combat.combatStatusRules || combat.combatExpansionRules?.statuses
        || combatStatusRules;
    return deeplyFrozenStatusRules(source)
        ? source
        : deepFreeze(structuredClone(source));
}
