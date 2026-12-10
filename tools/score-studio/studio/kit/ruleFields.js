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

/** A select of { id, label } options. */
export function MakeSelect(
    doc,
    options,
    value,
    onChange,
    ariaLabel,
)
{
    const select = MakeElement(doc, DomTag.Select, classes.inlineInput);
    if (ariaLabel)
    {
        select.setAttribute(DomAttr.ariaLabel, ariaLabel);
    }
    for (const option of options)
    {
        const optNode = doc.createElement(DomTag.Option);
        optNode.value = option.id;
        optNode.textContent = option.label;
        optNode.selected = option.id === value;
        select.append(optNode);
    }
    select.addEventListener(DomEvent.Change, () => onChange(select.value));
    return select;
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

/** A searchable single-pick dropdown. */
export function MakeSearchPicker(
    doc,
    items,
    selectedId,
    placeholder,
    onPick,
)
{
    const dropdown = CreateSearchableDropdown({
        doc,
        items,
        initialIds: selectedId ? [selectedId] : [],
        texts: { searchPlaceholder: placeholder },
        config: {
            behavior: {
                multiSelect: flags.no,
                showChips: flags.no,
                showSelectAll: flags.no,
            },
        },
        onSelectionChange: ids =>
        {
            const picked = ids[defaults.zero] || '';
            onPick(picked);
        },
    });
    dropdown.node.style.minWidth = sizes.pickerMinWidth;
    return dropdown.node;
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
    if (field.type === fieldTypes.select)
    {
        return MakeSelect(doc, field.options || [], value ?? field.defaultValue ?? '', onChange, field.label);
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
