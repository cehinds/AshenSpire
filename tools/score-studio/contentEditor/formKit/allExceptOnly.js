// `allExceptOnly`: an All checkbox, then one dense checkbox line per option of `from`.
// With All on, unticked options go to `except`; with All off, the ticked options are `only`.
import { El } from '../dom.js';
import { ARIA_LABEL, FieldRenderer } from '../fieldRenderer.js';
import { KitText } from './fieldChecks.js';

const CHECKBOX_TYPE = 'checkbox';

function listOf(value)
{
    return Array.isArray(value)
        ? value
        : [];
}

// Listed options keep the option order; a stored value no longer listed stays at the end.
function ordered(chosen, options)
{
    const wanted = new Set(chosen);
    const listed = options.filter((option) => wanted.has(option));
    const unlisted = chosen.filter((value) => !options.includes(value));
    return [
        ...listed,
        ...unlisted,
    ];
}

function toggled(list, option, isAdded)
{
    const without = list.filter((value) => value !== option);
    return isAdded
        ? [
            ...without,
            option,
        ]
        : without;
}

/** The stored choice read as { all, except, only }; a missing key takes the config default. */
export function ReadAllExceptOnly(value, setup)
{
    const isObject = value !== null && typeof value === 'object';
    const stored = isObject
        ? value
        : {};
    const all = stored[setup.keys.all];
    return {
        all: typeof all === 'boolean'
            ? all
            : setup.allByDefault,
        except: listOf(stored[setup.keys.except]),
        only: listOf(stored[setup.keys.only]),
    };
}

/** True when the option shows ticked: All minus `except`, or the `only` list. */
export function IsTicked(choice, option)
{
    return choice.all
        ? !choice.except.includes(option)
        : choice.only.includes(option);
}

/** All on clears both lists; All off copies the ticked options into `only`. */
export function WithAll(choice, isOn, options)
{
    const only = isOn
        ? []
        : options.filter((option) => IsTicked(choice, option));
    return {
        all: isOn,
        except: [],
        only,
    };
}

/** Ticking or unticking one option edits `except` under All, else `only`. */
export function WithOption(
    choice,
    option,
    isTicked,
    options,
)
{
    if (choice.all)
    {
        const except = toggled(choice.except, option, !isTicked);
        return {
            ...choice,
            except: ordered(except, options),
        };
    }
    const only = toggled(choice.only, option, isTicked);
    return {
        ...choice,
        only: ordered(only, options),
    };
}

/** The choice as the JSON stores it, under the configured key names. */
export function StoredAllExceptOnly(choice, setup)
{
    return {
        [setup.keys.all]: choice.all,
        [setup.keys.except]: choice.except,
        [setup.keys.only]: choice.only,
    };
}

export class AllExceptOnlyRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const setup = context.kit.allExceptOnly;
        const items = context.items(field.from);
        const options = items.map((entry) => entry.value);
        const choice = ReadAllExceptOnly(value, setup);
        const write = (next) =>
        {
            context.onChange(StoredAllExceptOnly(next, setup));
            context.refresh();
        };
        const allLine = this.CheckLine({
            text: KitText(context.kit, setup.allText),
            hint: field.hint || '',
            isTicked: choice.all,
            onTick: (isOn) => write(WithAll(choice, isOn, options)),
        });
        const optionLines = items.map((entry) => this.OptionLine({
            field,
            entry,
            choice,
            options,
            context,
            write,
        }));
        return El('div', { className: this.ui.mechanics.classes.lines }, [
            allLine,
            ...optionLines,
        ]);
    }

    OptionLine({ field, entry, choice, options, context, write })
    {
        const item = entry.item || {};
        const hint = KitText(context.kit, context.kit.allExceptOnly.optionHint, {
            id: entry.value,
            description: item[field.hintKey] ?? '',
        });
        return this.CheckLine({
            text: item[field.labelKey] || entry.value,
            hint,
            isTicked: IsTicked(choice, entry.value),
            onTick: (isOn) => write(WithOption(
                choice,
                entry.value,
                isOn,
                options,
            )),
        });
    }

    // One dense line: the words left, the checkbox right, the hint on hover.
    CheckLine({ text, hint, isTicked, onTick })
    {
        const classes = this.ui.mechanics.classes;
        const box = El('input', {
            className: this.classes.control,
            title: hint,
            attributes: {
                type: CHECKBOX_TYPE,
            },
            on: {
                change: () => onTick(box.checked),
            },
        });
        box.checked = isTicked;
        box.setAttribute(ARIA_LABEL, text);
        const label = El('span', {
            className: classes.lineLabel,
            text,
            title: hint,
        });
        return El('div', { className: classes.line, title: hint }, [
            label,
            box,
        ]);
    }
}
