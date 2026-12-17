// A weapon or armour card prints its named triggers, not a type's hidden defaults: each trigger
// that has a name and a text template becomes one line of the card.
import { FillTemplate } from './textTemplate.js';
import words from './equipmentTriggerLines.json' with { type: 'json' };

const FIRST = 0;

function valuesOf(trigger)
{
    const effect = (trigger[words.effectsField] ?? [])[FIRST] ?? {};

    return {
        ...effect,
        name: trigger[words.nameField],
    };
}

function lineOf(trigger)
{
    const text = FillTemplate(trigger[words.textField], valuesOf(trigger));

    return FillTemplate(
        words.lineTemplate,
        {
            name: trigger[words.nameField],
            text,
        },
    );
}

function isNamed(trigger)
{
    return Boolean(trigger?.[words.nameField]) && Boolean(trigger?.[words.textField]);
}

/**
 * The card lines a piece's named triggers print.
 * @param {object | undefined} piece The weapon or armour row.
 * @returns {string[]} One line per named trigger; empty when none is named.
 */
export function NamedTriggerLines(piece)
{
    return (piece?.[words.triggersField] ?? []).filter(isNamed).map(lineOf);
}
