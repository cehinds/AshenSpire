// A formula-priced card's cost fields show what the game charges, under their own labels.
// Typing a cost pins the card with its section's `formulaPricing` rules, so the pin is visible.
import { FieldShownValue, FieldWritePaths, SetFieldValue } from './fieldPaths.js';
import {
    ChargedCosts,
    IsFormulaPriced,
    LastChargedCosts,
    ShownValue,
} from './gamePrice.js';

const FORMULA_KEY = 'formulaPrice';
const PRICED_FLAG = 'formulaPriced';
const PRICE_INPUT = 'input';

export { IsFormulaPriced };

/** The cost the game charges the card for the field's `charge` (stamina or mana). */
export function FormulaPrice(card, field, pricing)
{
    const costs = ChargedCosts(card, pricing.referenceFight);
    return costs[field[FORMULA_KEY].charge];
}

/** The field as the card's form draws it: a formula-priced card gets the formula variant. */
export function FieldForCard(field, card, pricing)
{
    const variant = field[FORMULA_KEY];
    if (!variant || !pricing || !IsFormulaPriced(card))
    {
        return field;
    }
    return {
        ...field,
        label: variant.label,
        [PRICED_FLAG]: true,
    };
}

/** The value a field shows for the card: the charged cost on a formula variant. */
export function ShownValueForCard(field, card, pricing)
{
    return field[PRICED_FLAG]
        ? FormulaPrice(card, field, pricing)
        : FieldShownValue(card, field);
}

// The kept cost keys the typed field does not write get what the game charged before the edit.
function pinCard(field, card, pricing)
{
    const written = FieldWritePaths(field);
    const charged = LastChargedCosts(card) ?? ChargedCosts(card, pricing.referenceFight);
    Object.entries(pricing.keeps)
        .filter(([path]) => !written.includes(path))
        .forEach(([path, charge]) => SetFieldValue(card, path, charged[charge]));
    SetFieldValue(card, pricing.pin.path, pricing.pin.value);
}

// An emptied field clears some keys and puts others back as the row first showed them.
function applyEmptyRules(field, card)
{
    (field.clearsWhenEmpty || []).forEach((path) => SetFieldValue(card, path, undefined));
    (field.restoresWhenEmpty || []).forEach((path) =>
    {
        SetFieldValue(card, path, ShownValue(card, path));
    });
}

/** Applies the price rules after `value` was written; true when the form must be redrawn. */
export function ApplyPriceRules(field, card, value, pricing)
{
    if (field[PRICED_FLAG])
    {
        pinCard(field, card, pricing);
    }
    if (value === undefined)
    {
        applyEmptyRules(field, card);
    }
    return Boolean(field[PRICED_FLAG] || field.redrawsForm);
}

/** The input a formula field's line draws, with its field, to refresh after other edits. */
export function FormulaPriceControl(field, line)
{
    if (!field[PRICED_FLAG])
    {
        return null;
    }
    return {
        field,
        input: line.querySelector(PRICE_INPUT),
    };
}

/** Shows the card's charged costs in each formula control, except one being typed in. */
export function RefreshFormulaPrices(controls, card, pricing)
{
    if (controls.length === 0 || !pricing)
    {
        return;
    }
    const costs = ChargedCosts(card, pricing.referenceFight);
    const typing = globalThis.document?.activeElement;
    controls
        .filter((control) => control.input !== typing)
        .forEach((control) =>
        {
            control.input.value = String(costs[control.field[FORMULA_KEY].charge]);
        });
}

/** True when an emptied formula field should leave the card as it is. */
export function IgnoresEmpty(field, value)
{
    return Boolean(field[PRICED_FLAG]) && value === undefined;
}
