// `allExceptOnly`: an All checkbox, then one dense checkbox line per option of `from`.
// With All on, unticked options go to `except`; with All off, the ticked options are `only`.
import { El } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { KitText } from './fieldChecks.js';
import { OptionGroups } from './optionGroups.js';
import {
    DomTag,
    InputType,
    DomAttr,
} from '../../studio/kit/dom.js';

const EXCEPT_LIST = 'except';
const ONLY_LIST = 'only';
const CLASS_SEPARATOR = ' ';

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

/** Ticking or unticking options edits `except` under All, else `only`. */
export function WithOptions(
    choice,
    changed,
    isTicked,
    options,
)
{
    const listKey = choice.all
        ? EXCEPT_LIST
        : ONLY_LIST;
    const isAdded = choice.all !== isTicked;
    const kept = choice[listKey].filter((value) => !changed.includes(value));
    const next = isAdded
        ? [
            ...kept,
            ...changed,
        ]
        : kept;
    return {
        ...choice,
        [listKey]: ordered(next, options),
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
        const groupRows = field.groupSource
            ? context.items(field.groupSource)
            : [];
        const shared = {
            field,
            choice,
            options,
            context,
            write,
        };
        const groupLines = OptionGroups(items, field, groupRows).flatMap((group) =>
        {
            return this.GroupLines(group, shared);
        });
        return El(DomTag.Div, { className: this.ui.mechanics.classes.lines }, [
            allLine,
            ...groupLines,
        ]);
    }

    // A group's heading line ticks or unticks all its options; its options follow it.
    GroupLines(group, shared)
    {
        const optionLines = group.items.map((entry) =>
        {
            return this.OptionLine(entry, [entry.value], shared);
        });
        if (!group.heading)
        {
            return optionLines;
        }
        const members = group.items.map((entry) => entry.value);
        const groupClass = shared.context.kit.classes.optionGroup;
        return [
            this.OptionLine(group.heading, members, shared, groupClass),
            ...optionLines,
        ];
    }

    // One option, or a group heading standing for `members`: words, hover and a checkbox.
    OptionLine(
        entry,
        members,
        { field, choice, options, context, write },
        extraClass = '',
    )
    {
        const item = entry.item || {};
        const hint = KitText(context.kit, context.kit.allExceptOnly.optionHint, {
            id: entry.value,
            description: item[field.hintKey] ?? '',
        });
        return this.CheckLine({
            text: item[field.labelKey] || entry.value,
            hint,
            isTicked: members.every((member) => IsTicked(choice, member)),
            onTick: (isOn) => write(WithOptions(
                choice,
                members,
                isOn,
                options,
            )),
            extraClass,
        });
    }

    // One dense line: the words left, the checkbox right, the hint on hover.
    CheckLine({ text, hint, isTicked, onTick, extraClass })
    {
        const classes = this.ui.mechanics.classes;
        const lineClass = [
            classes.line,
            extraClass,
        ].filter(Boolean).join(CLASS_SEPARATOR);
        const box = El(DomTag.Input, {
            className: this.classes.control,
            title: hint,
            attributes: {
                type: InputType.checkbox,
            },
            on: {
                change: () => onTick(box.checked),
            },
        });
        box.checked = isTicked;
        box.setAttribute(DomAttr.ariaLabel, text);
        const label = El(DomTag.Span, {
            className: classes.lineLabel,
            text,
            title: hint,
        });
        return El(DomTag.Div, { className: lineClass, title: hint }, [
            label,
            box,
        ]);
    }
}
