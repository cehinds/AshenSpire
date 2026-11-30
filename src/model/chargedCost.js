// Which card field the game charges for Stamina, read from balance.cardCharge.
// The engine and Score Studio both read it, so they always name the same field.
import { balance } from '../content/balance.js';

const STAMINA_SIDE = 'sp';
const METADATA_PREFIX = '$';
const NUMBER_TYPE = 'number';

function isCostField(name)
{
    return !name.startsWith(METADATA_PREFIX);
}

function numberOrNull(value)
{
    return typeof value === NUMBER_TYPE
        ? value
        : null;
}

/** The charge rules the caller's registries carry, else the authored ones. */
export function CardChargeRules(registries)
{
    const configured = registries?.balance?.cardCharge;
    return configured ?? balance.cardCharge;
}

/** The card field the game charges for Stamina. */
export function ChargedStaminaField(rules = balance.cardCharge)
{
    return rules.chargedCostField[STAMINA_SIDE];
}

/** The charged field first, then every other field that holds the same Stamina cost. */
export function StaminaCostFields(rules = balance.cardCharge)
{
    const charged = ChargedStaminaField(rules);
    const others = Object.keys(rules.costFields)
        .filter(isCostField)
        .filter((name) => name !== charged);
    return [
        charged,
        ...others,
    ];
}

/** The name Studio shows for the charged field. */
export function ChargedStaminaLabel(rules = balance.cardCharge)
{
    return rules.costFields[ChargedStaminaField(rules)];
}

/** The authored Stamina cost: the charged field, else the fallback field, else the action price. */
export function StaminaCostOf(definition, rules = balance.cardCharge)
{
    const charged = definition?.[ChargedStaminaField(rules)];
    const fallback = definition?.[rules.fallbackCostField];
    return charged ?? fallback ?? definition?.[rules.actionCostField];
}

/** True when a cost field or the action-price field holds a variable (X) price. */
export function IsVariableCost(definition, rules = balance.cardCharge)
{
    const fields = [
        ...StaminaCostFields(rules),
        rules.actionCostField,
    ];
    return fields.some((field) =>
    {
        const value = definition?.[field];
        return value !== undefined && value !== null && typeof value !== NUMBER_TYPE;
    });
}

/** The same price chain as a number; else `missing` (an X cost is none). */
export function NumericStaminaCost(
    definition,
    missing,
    rules = balance.cardCharge,
)
{
    const charged = numberOrNull(definition?.[ChargedStaminaField(rules)]);
    const fallback = numberOrNull(definition?.[rules.fallbackCostField]);
    const action = numberOrNull(definition?.[rules.actionCostField]);
    return charged ?? fallback ?? action ?? missing;
}

/** The effective price (charged field, else fallback) when it is a whole number, else 0. */
export function WholeChargedStaminaCost(definition, rules = balance.cardCharge)
{
    const price = StaminaCostOf(definition, rules);
    return Number.isInteger(price)
        ? price
        : 0;
}

/** True when the effective price is a number and no cost field holds a variable (X) cost. */
export function HasNumericStaminaCost(definition, rules = balance.cardCharge)
{
    if (typeof StaminaCostOf(definition, rules) !== NUMBER_TYPE)
    {
        return false;
    }
    return StaminaCostFields(rules).every((field) =>
    {
        const value = definition[field];
        return value === undefined || typeof value === NUMBER_TYPE;
    });
}

/** True when the effective price is a whole number and every cost field that is set holds it. */
export function StaminaCostFieldsAgree(definition, rules = balance.cardCharge)
{
    const amount = StaminaCostOf(definition, rules);
    if (!Number.isInteger(amount))
    {
        return false;
    }
    return StaminaCostFields(rules)
        .filter((field) => definition[field] !== undefined)
        .every((field) => definition[field] === amount);
}

/** Writes one Stamina cost to every cost field, so the fields never disagree. */
export function WriteStaminaCost(
    definition,
    amount,
    rules = balance.cardCharge,
)
{
    StaminaCostFields(rules).forEach((field) =>
    {
        definition[field] = amount;
    });
    return definition;
}

/** Sets each other cost field to `mirrorOf(field)` (undefined skips it), then the charged field. */
export function SetStaminaCostWith(
    definition,
    amount,
    mirrorOf,
    rules = balance.cardCharge,
)
{
    const [charged, ...mirrors] = StaminaCostFields(rules);
    mirrors.forEach((field) =>
    {
        const mirrored = mirrorOf(field);
        if (mirrored !== undefined)
        {
            definition[field] = mirrored;
        }
    });
    definition[charged] = amount;
    return definition;
}

/** Writes the Stamina cost to the charged field only. */
export function WriteChargedStaminaCost(
    definition,
    amount,
    rules = balance.cardCharge,
)
{
    definition[ChargedStaminaField(rules)] = amount;
    return definition;
}
