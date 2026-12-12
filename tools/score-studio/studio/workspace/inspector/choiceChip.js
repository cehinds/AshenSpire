// A value shown as a small picker chip: a click opens the searchable list under it, picking calls
// onPick(value). The one chip every one-line row uses for a choice (kind, target, tag, stance).
import inspector from '../config/inspector.json' with { type: 'json' };
import { ValuePicker } from '../kit/valuePicker.js';
import { ValueButton } from './inspectorUi.js';

const { classes } = inspector;

function isBlank(value)
{
    return value === '' || value === undefined || value === null;
}

/** The label of the choice holding `value`, or the value itself when the list lacks it. */
export function LabelOfChoice(choices, value)
{
    return choices.find((choice) => choice.value === value)?.label ?? String(value);
}

/**
 * options: { choices, current, shown, tip, placeholder, withCaret, onPick }.
 * `shown` overrides the label when the current value is blank.
 */
export function ChoiceChip(options)
{
    const {
        choices,
        current,
        shown,
        tip,
        placeholder,
        withCaret = false,
        blankClass = '',
        create = undefined,
        onPick,
    } = options;
    const label = isBlank(current)
        ? shown
        : LabelOfChoice(choices, current);
    const chip = ValueButton(
        label,
        tip,
        (anchor) => ValuePicker(
            anchor,
            choices,
            current,
            onPick,
            {
                placeholder,
                create,
            },
        ),
        withCaret,
    );
    chip.classList.add(classes.chip);
    if (isBlank(current) && blankClass)
    {
        chip.classList.add(blankClass);
    }
    return chip;
}
