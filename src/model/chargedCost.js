// Which card field the game charges for Stamina, read from balance.cardCharge
// (content/source/balanceCardCharge.json), so the engine and Score Studio name one field.
import { balance } from '../content/balance.js';

const STAMINA_SIDE = 'sp';
const METADATA_PREFIX = '$';
const NUMBER_TYPE = 'number';

function isCostField(name)
{
    return !name.startsWith(METADATA_PREFIX);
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

/** The authored Stamina cost as written: the charged field, else the fallback field. */
export function StaminaCostOf(definition, rules = balance.cardCharge)
{
    const charged = definition?.[ChargedStaminaField(rules)];
    return charged ?? definition?.[rules.fallbackCostField];
}

/** The charged field, else a numeric fallback field, else `missing` (an X cost is not a number). */
export function NumericStaminaCost(
    definition,
    missing,
    rules = balance.cardCharge,
)
{
    const charged = definition?.[ChargedStaminaField(rules)];
    if (charged != null)
    {
        return charged;
    }
    const fallback = definition?.[rules.fallbackCostField];
    return typeof fallback === NUMBER_TYPE
        ? fallback
        : missing;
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
