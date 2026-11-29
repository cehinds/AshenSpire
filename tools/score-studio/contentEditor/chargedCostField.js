// A field with `chargedCost` edits the card field the game charges, named in that file's
// charge rules, and mirrors the value to every other cost field so they stay equal.
import { ChargedStaminaLabel, StaminaCostFields } from '../../../src/model/chargedCost.js';

const CHARGED_KEY = 'chargedCost';

function isChargedField(field)
{
    return Boolean(field[CHARGED_KEY]);
}

function chargedField(field, rules)
{
    const [path, ...alsoWrites] = StaminaCostFields(rules);
    return {
        ...field,
        path,
        alsoWrites,
        label: ChargedStaminaLabel(rules),
    };
}

/** The fields with every `chargedCost` field given the charged path, mirrors and label. */
export function ResolveChargedCostFields(fields, rules)
{
    return fields.map((field) =>
    {
        return isChargedField(field)
            ? chargedField(field, rules)
            : field;
    });
}

/** Loads the charge rules a field names, then resolves the fields against them. */
export async function LoadChargedCostFields(fields, store)
{
    const named = (fields || []).find(isChargedField);
    if (!named)
    {
        return fields;
    }
    const rulesFile = named[CHARGED_KEY].file;
    await store.Load(rulesFile);
    return ResolveChargedCostFields(fields, store.Root(rulesFile));
}

/** Resolves each entry's fields, so a form drawn after a rules edit follows the new field. */
export async function ChargeEntryFields(entries, store)
{
    for (const entry of entries)
    {
        entry.fields = await LoadChargedCostFields(entry.fields, store);
    }
    return entries;
}
