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

/** The authored Stamina cost as written: the charged field, else the fallback field. */
export function StaminaCostOf(definition, rules = balance.cardCharge)
{
  const charged = definition?.[ChargedStaminaField(rules)];
  return charged ?? definition?.[rules.fallbackCostField];
}

/** The charged field, else the fallback field, as a number; else `missing` (an X cost is none). */
export function NumericStaminaCost(
  definition,
  missing,
  rules = balance.cardCharge,
)
{
  const charged = numberOrNull(definition?.[ChargedStaminaField(rules)]);
  const fallback = numberOrNull(definition?.[rules.fallbackCostField]);
  return charged ?? fallback ?? missing;
}

/** True when the charged field is a whole number and every other cost field holds the same. */
export function StaminaCostFieldsAgree(definition, rules = balance.cardCharge)
{
  const [charged, ...others] = StaminaCostFields(rules);
  const amount = definition?.[charged];
  if (!Number.isInteger(amount))
  {
    return false;
  }
  return others.every((field) => definition[field] === amount);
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
