// The card form fields a card's category hides, read from its flags so a category states them as
// data: a flag that is off hides its fields, and the category's hide list names any others.
import { CardCategoryFlags } from '../../../engine/kernel/cardCategory.js';
import config from './cardCategoryForm.json' with { type: 'json' };
import { CardTypeRegistry } from './liveCardTypes.js';

const FLAG_OFF = false;

/** The form field ids the card's category hides. */
export function HiddenFormFieldIds(card)
{
    const flags = CardCategoryFlags(CardTypeRegistry(), card);
    const fromFlags = Object.entries(config.flagFields)
        .filter(([flag]) => flags[flag] === FLAG_OFF)
        .flatMap(([, fieldIds]) => fieldIds);

    return [...fromFlags, ...(flags[config.listFlag] ?? [])];
}

/** The field ids the card form shows for the card: the given ids minus its category's hidden. */
export function ShownFormFieldIds(card, fieldIds)
{
    const hidden = new Set(HiddenFormFieldIds(card));

    return fieldIds.filter((fieldId) => !hidden.has(fieldId));
}
