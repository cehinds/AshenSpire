// The small field controls the rule builder is made of: elements, selects, number boxes, the
// searchable picker and one editor that picks the right control for a field's type.
import rbConfig from './ruleBuilder.json' with { type: 'json' };
import { CreateSearchableDropdown } from './searchableDropdown.js';
import {
    DomEvent,
    DomTag,
    InputType,
    DomAttr,
} from './dom.js';

const {
    fieldTypes,
    classes,
    sizes,
    defaults,
    flags,
} = rbConfig;

/** A new element with a class and text. */
export function MakeElement(
    doc,
    tag,
    className,
    text = '',
)
{
    const node = doc.createElement(tag);
    if (className)
    {
        node.className = className;
    }
    if (text)
    {
        node.textContent = text;
    }
    return node;
}

/** A number input; onChange gets the number, or undefined when it is emptied. */
export function MakeNumber(
    doc,
    value,
    opts,
    onChange,
)
{
    const {
        min,
        max,
        step = defaults.step,
        placeholder = '',
        ariaLabel = '',
    } = opts;
    const input = MakeElement(doc, DomTag.Input, classes.inlineInput);
    input.type = InputType.number;
    input.style.width = sizes.numberWidth;
    if (min !== undefined)
    {
        input.min = String(min);
    }
    if (max !== undefined)
    {
        input.max = String(max);
    }
    input.step = String(step);
    input.placeholder = placeholder;
    if (ariaLabel)
    {
        input.setAttribute(DomAttr.ariaLabel, ariaLabel);
    }
    if (Number.isFinite(value))
    {
        input.value = String(value);
    }
    input.addEventListener(DomEvent.Change, () =>
    {
        if (input.value === '')
        {
            onChange(undefined);
            return;
        }
        const parsed = Number(input.value);
        onChange(Number.isFinite(parsed) ? parsed : undefined);
    });
    return input;
}

/** A searchable single-pick dropdown; create lets the author type an item that is not listed. */
export function MakeSearchPicker(
    doc,
    items,
    selectedId,
    placeholder,
    onPick,
    create = null,
)
{
    const dropdown = CreateSearchableDropdown({
        doc,
        items,
        initialIds: selectedId ? [selectedId] : [],
        texts: {
            searchPlaceholder: placeholder,
            formatCreate: create?.format,
        },
        config: {
            behavior: {
                multiSelect: flags.no,
                showChips: flags.no,
                showSelectAll: flags.no,
                allowCreate: Boolean(create),
            },
        },
        createItem: create?.item ?? null,
        onSelectionChange: ids =>
        {
            const picked = ids[ids.length - defaults.one] || '';
            onPick(picked);
        },
    });
    dropdown.node.style.minWidth = sizes.pickerMinWidth;
    return dropdown.node;
}

function withSelected(items, value)
{
    const isMissing = value && !items.some(item => item.id === value);
    return isMissing
        ? [...items, {
            id: value,
            label: value,
        }]
        : items;
}

/** The items a choice field offers: its list, or what its function reads now. */
export function FieldChoices(field)
{
    return Array.isArray(field.options)
        ? field.options
        : field.options?.() ?? [];
}

/** A searchable pick from items, at a fixed width. */
export function MakeChoicePicker({
    doc,
    items,
    value,
    label,
    width,
    onPick,
})
{
    const picker = MakeSearchPicker(doc, withSelected(items, value), value, label, onPick);
    picker.style.minWidth = width;
    picker.style.width = width;
    return picker;
}

function makeChoice(doc, field, value, onChange)
{
    const listed = FieldChoices(field);
    const create = field.allowCreate
        ? {
            item: text => (
                {
                    id: text,
                    label: text,
                }
            ),
            format: name => [name, rbConfig.labels.newMark].join(rbConfig.classJoin),
        }
        : null;
    const picker = MakeSearchPicker(
        doc,
        withSelected(listed, value ?? field.defaultValue ?? ''),
        value ?? field.defaultValue ?? '',
        field.label,
        picked => onChange(picked || undefined),
        create,
    );
    picker.style.minWidth = field.width ?? sizes.choiceWidth;
    picker.style.width = field.width ?? sizes.choiceWidth;
    return picker;
}

function makeCheckbox(doc, checked, onChange)
{
    const box = doc.createElement(DomTag.Input);
    box.type = InputType.checkbox;
    box.checked = checked;
    box.addEventListener(DomEvent.Change, () => onChange(box.checked));
    return box;
}

function makeText(doc, field, value, onChange)
{
    const input = MakeElement(doc, DomTag.Input, classes.inlineInput);
    input.type = InputType.text;
    input.placeholder = field.placeholder || '';
    input.style.width = sizes.textWidth;
    input.value = value ?? '';
    input.addEventListener(DomEvent.Change, () => onChange(input.value.trim()));
    return input;
}

/**
 * The control for one schema field by its type: select, number, boolean or text. onChange gets
 * the new value; an emptied number gives undefined.
 */
export function MakeFieldEditor({
    doc,
    field,
    value,
    onChange,
})
{
    if (field.type === fieldTypes.boolean)
    {
        return makeCheckbox(doc, value ?? field.defaultValue ?? flags.no, onChange);
    }
    if (field.type === fieldTypes.select || field.type === fieldTypes.tag)
    {
        return makeChoice(doc, field, value, onChange);
    }
    if (field.type === fieldTypes.number)
    {
        return MakeNumber(
            doc,
            value,
            {
                min: field.min,
                max: field.max,
                step: field.step ?? defaults.step,
                ariaLabel: field.label,
            },
            onChange,
        );
    }
    return makeText(doc, field, value, onChange);
}
