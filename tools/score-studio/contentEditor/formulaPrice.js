// A formula-priced card's SP field shows the formula price under its own label.
// Typing an SP pins the card with the field's `pin` rule, so a fixed price is a visible choice.
import { FieldShownValue, SetFieldValue } from './fieldPaths.js';
import { GamePrice, IsFormulaPriced, ShownValue } from './gamePrice.js';

const FORMULA_KEY = 'formulaPrice';
const PRICED_FLAG = 'formulaPriced';
const PRICE_INPUT = 'input';

export { IsFormulaPriced };

/** The SP the game charges a formula-priced card, as the form shows it. */
export function FormulaPrice(card)
{
    return GamePrice(card);
}

/** The field as the card's form draws it: a formula-priced card gets the formula variant. */
export function FieldForCard(field, card)
{
    const variant = field[FORMULA_KEY];
    if (!variant || !IsFormulaPriced(card))
    {
        return field;
    }
    return {
        ...field,
        label: variant.label,
        [PRICED_FLAG]: true,
    };
}

/** The value a field shows for the card: the formula price on a formula variant. */
export function ShownValueForCard(field, card)
{
    return field[PRICED_FLAG]
        ? FormulaPrice(card)
        : FieldShownValue(card, field);
}

// A typed SP pins the card; an emptied field clears some keys and puts others back as first shown.
function applyRules(field, card, value)
{
    if (field[PRICED_FLAG])
    {
        const { path, value: pinnedValue } = field[FORMULA_KEY].pin;
        SetFieldValue(card, path, pinnedValue);
    }
    if (value === undefined)
    {
        (field.clearsWhenEmpty || []).forEach((path) => SetFieldValue(card, path, undefined));
        (field.restoresWhenEmpty || []).forEach((path) =>
        {
            SetFieldValue(card, path, ShownValue(card, path));
        });
    }
}

/** Applies the price rules after `value` was written; true when the form must be redrawn. */
export function ApplyPriceRules(field, card, value)
{
    applyRules(field, card, value);
    return Boolean(field[PRICED_FLAG] || field.redrawsForm);
}

/** The input a formula field's line draws, to refresh after other edits; null for any other. */
export function FormulaPriceControl(field, line)
{
    return field[PRICED_FLAG]
        ? line.querySelector(PRICE_INPUT)
        : null;
}

/** Shows the card's current formula price in each control, except one being typed in. */
export function RefreshFormulaPrices(controls, card)
{
    if (controls.length === 0)
    {
        return;
    }
    const price = String(FormulaPrice(card));
    const typing = globalThis.document?.activeElement;
    controls
        .filter((control) => control !== typing)
        .forEach((control) =>
        {
            control.value = price;
        });
}

/** True when an emptied formula field should leave the card as it is. */
export function IgnoresEmpty(field, value)
{
    return Boolean(field[PRICED_FLAG]) && value === undefined;
}
