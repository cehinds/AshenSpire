// A formula-priced card's cost fields show what the game charges, under their own labels.
// Typing a cost pins the card with its section's `formulaPricing` rules, so the pin is visible.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { El } from './dom.js';
import { FieldShownValue, FieldWritePaths, SetFieldValue } from './fieldPaths.js';
import {
    ChargedCosts,
    ComposedValue,
    IsFormulaPriced,
    IsGradePriced,
    LastChargedCosts,
    ShownValue,
} from './gamePrice.js';
import { DomTag } from '../studio/kit/dom.js';

const FORMULA_KEY = 'formulaPrice';
const PRICED_FLAG = 'formulaPriced';
const GRADED_FLAG = 'gradePriced';
const PRICE_CONTROLS = 'input, select';
const SELECT_TAG = 'SELECT';

export { IsFormulaPriced };

/** The cost the game charges the card for the field's `charge` (stamina or mana). */
export function FormulaPrice(card, field, pricing)
{
    const costs = ChargedCosts(card, pricing.referenceFight);
    return costs[field[FORMULA_KEY].charge];
}

// A cost field on a card its ability grades price: it shows the charged cost and takes no edit.
function gradedField(field, pricing)
{
    const { file, note } = pricing.gradedBy;
    return {
        ...field,
        hint: FillTemplate(note, { file }),
        [GRADED_FLAG]: true,
    };
}

// True when the field writes a key the pricing rules name: the pin's key or a kept cost key.
function namedByPricing(field, pricing)
{
    const priceKeys = [
        pricing.pin.path,
        ...Object.keys(pricing.keeps),
    ];
    return FieldWritePaths(field).some((path) => priceKeys.includes(path));
}

/** The field as the card's form draws it: a graded or formula-priced card gets its variant. */
export function FieldForCard(field, card, pricing)
{
    if (!pricing)
    {
        return field;
    }
    if (namedByPricing(field, pricing) && IsGradePriced(card, pricing.gradedBy.key))
    {
        return gradedField(field, pricing);
    }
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

/** The value a field shows: the charged cost, or what play reads on a graded card's field. */
export function ShownValueForCard(field, card, pricing)
{
    if (field[PRICED_FLAG] || (field[GRADED_FLAG] && field[FORMULA_KEY]))
    {
        return FormulaPrice(card, field, pricing);
    }
    return field[GRADED_FLAG]
        ? ComposedValue(card, field.path)
        : FieldShownValue(card, field);
}

/** True when the field takes no edit: its card's ability grades set the price. */
export function RefusesEdit(field)
{
    return Boolean(field[GRADED_FLAG]);
}

/** Makes a graded price field read-only and shows under it which file sets the price. */
export function MarkGradedLine(field, line, pricing)
{
    if (!field[GRADED_FLAG])
    {
        return;
    }
    // The note shares the control's cell, so the form's label and control columns stay aligned.
    const control = line.querySelector(PRICE_CONTROLS);
    const cell = El(DomTag.Div);
    control.readOnly = true;
    control.disabled = control.tagName === SELECT_TAG;
    control.replaceWith(cell);
    cell.append(control, El(
        DomTag.Div,
        {
            className: pricing.gradedBy.noteClass,
            text: field.hint,
        },
    ));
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
        input: line.querySelector(DomTag.Input),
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
