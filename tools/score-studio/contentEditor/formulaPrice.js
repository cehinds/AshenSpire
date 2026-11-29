// The SP field of a card the cost formula prices: it shows the formula price under its own label,
// and typing an SP pins the card (its `pin` rule), so a fixed price is always a visible choice.
import { applyActionCosts, isCostOptOut } from '../../../src/model/actionCosts.js';
import { registries } from '../studio/studioCore.js';
import { FieldShownValue, SetFieldValue } from './fieldPaths.js';

const FORMULA_KEY = 'formulaPrice';
const PRICED_FLAG = 'formulaPriced';
const PRICE_INPUT = 'input';
// The card fields the game joins on from tagging.csv; the formula reads its tags from them.
const DERIVED_TAG_KEYS = [
    'cardTags',
    'tags',
];

/** True when the cost formula prices the card: not pinned, not a curse or status, a number cost. */
export function IsFormulaPriced(card)
{
    return !isCostOptOut(card);
}

/** The SP the formula charges for a card row, read with the tags the game joins onto it. */
export function FormulaPrice(card)
{
    const known = registries.cards.has(card.id)
        ? registries.cards.get(card.id)
        : {};
    const tagged = Object.fromEntries(
        DERIVED_TAG_KEYS.map((key) => [
            key,
            known[key],
        ]).filter(([, value]) => value !== undefined),
    );
    const priced = applyActionCosts({
        ...card,
        ...tagged,
    });
    return priced.cost;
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

// A typed SP pins the card; an emptied field clears the keys it names (a pin's SP, say).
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
