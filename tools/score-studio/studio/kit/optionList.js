// The one builder for <select>, <option> and <optgroup> elements across Score Studio.
import optionConfig from './optionList.json' with { type: 'json' };

const OPTION_TAG = optionConfig.optionTag;
const GROUP_TAG = optionConfig.groupTag;

function normalizeEntry(entry)
{
    if (Array.isArray(entry))
    {
        return {
            value: entry[0],
            label: entry[1],
        };
    }
    return entry;
}

/** Creates one <option> element from [value, label] or { value, label, selected, disabled }. */
export function CreateOption(entry)
{
    const {
        value,
        label,
        selected,
        disabled,
    } = normalizeEntry(entry);
    const option = document.createElement(OPTION_TAG);
    option.value = String(value ?? '');
    option.textContent = String(label ?? '');
    if (selected !== undefined)
    {
        option.selected = Boolean(selected);
    }
    if (disabled !== undefined)
    {
        option.disabled = Boolean(disabled);
    }
    return option;
}

/** Creates one <optgroup> element holding options for each [value, label] or option object. */
export function CreateOptionGroup(label, entries)
{
    const group = document.createElement(GROUP_TAG);
    group.label = label;
    for (const entry of entries)
    {
        group.appendChild(CreateOption(entry));
    }
    return group;
}

/** Appends non-empty { label, options } groups to a <select> without clearing existing options. */
export function AppendOptionGroups(select, groups)
{
    for (const group of groups)
    {
        if (!group.options?.length)
        {
            continue;
        }
        select.appendChild(CreateOptionGroup(group.label, group.options));
    }
}

function applySelectValue(
    select,
    nodes,
    values,
    {
        previous,
        selected,
        keepCurrent,
        fallback,
    },
)
{
    if (selected != null)
    {
        select.value = String(selected);
        return;
    }
    if (!keepCurrent)
    {
        return;
    }
    const defaultValue = fallback != null
        ? String(fallback)
        : (nodes[0]?.value ?? '');
    select.value = values.has(previous)
        ? previous
        : defaultValue;
}

/** Replaces a <select>'s options, with optional placeholder, selection or keepCurrent logic. */
export function FillSelect(
    select,
    entries,
    {
        placeholder = null,
        selected,
        keepCurrent = false,
        fallback,
    } = {},
)
{
    const previous = select.value;
    const nodes = [];
    const values = new Set();
    if (placeholder)
    {
        const node = CreateOption(placeholder);
        nodes.push(node);
        values.add(node.value);
    }
    for (const entry of entries)
    {
        const node = CreateOption(entry);
        nodes.push(node);
        values.add(node.value);
    }
    select.replaceChildren(...nodes);
    applySelectValue(
        select,
        nodes,
        values,
        {
            previous,
            selected,
            keepCurrent,
            fallback,
        },
    );
}

/** Replaces a <select>'s contents with an optional placeholder and non-empty <optgroup>s. */
export function FillGroupedSelect(
    select,
    groups,
    {
        placeholder = null,
        selected,
    } = {},
)
{
    select.replaceChildren();
    let placeholderOption = null;
    if (placeholder)
    {
        placeholderOption = CreateOption(placeholder);
        select.appendChild(placeholderOption);
    }
    AppendOptionGroups(select, groups);
    if (selected != null)
    {
        select.value = String(selected);
    }
    return placeholderOption;
}
