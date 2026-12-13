import { DomTag } from '../studio/kit/dom.js';
import { Button, El } from './dom.js';
import config from './workshop.json' with { type: 'json' };

const { classes, types, words, attrs } = config;

function inputFor(field, value, update)
{
    if (field.type === types.choice)
    {
        const select = El(DomTag.Select);
        for (const option of field.options)
        {
            const node = El(DomTag.Option, '', option.label);
            node.selected = option.value === value;
            select.append(node);
        }
        select.onchange = () => update(field.options[select.selectedIndex].value);
        return select;
    }
    if (field.type === types.json)
    {
        const area = El(DomTag.TextArea);
        area.value = JSON.stringify(value, null, config.indent);
        area.oninput = () =>
        {
            try
            {
                update(JSON.parse(area.value));
            }
            catch (error)
            {
                update(undefined, error.message);
            }
        };
        return area;
    }
    const input = El(DomTag.Input);
    if (field.type === types.boolean)
    {
        input.type = types.check;
        input.checked = value;
        input.onchange = () => update(input.checked);
        return input;
    }
    if (field.type === types.integer)
    {
        input.type = types.number;
        input.min = field.min ?? '';
        input.max = field.max ?? '';
        input.required = true;
    }
    else
    {
        input.type = field.type;
    }
    input.value = value;
    input.oninput = () => update(field.type === types.integer ? input.valueAsNumber : input.value);
    return input;
}

function drawField(view, item, record, field, target)
{
    const container = El(DomTag.Div, classes.field);
    const label = El(DomTag.Span, '', field.label);
    const overridden = Object.hasOwn(record.settings, field.id);
    const value = overridden ? record.settings[field.id] : field.default;
    const reset = Button(words.reset, classes.reset, () => view.reset(field.id));
    reset.disabled = !overridden;
    reset.title = [words.reset, field.label].join(config.space);
    reset.setAttribute(attrs.label, reset.title);
    const row = El(DomTag.Div, classes.row);
    row.append(label, reset);
    container.append(row);
    const update = (next, error) =>
    {
        reset.disabled = false;
        const valid = view.change(field.id, next, error);
        container.setAttribute(attrs.invalid, String(!valid));
    };
    const editor = view.host.packages.get(item.id).editors?.[field.id];
    if (editor)
    {
        const root = El(DomTag.Div, config.selectors.custom);
        container.append(root);
        const dispose = editor({ root, value: structuredClone(value), change: update, target });
        if (dispose)
        {
            view.editors.push(dispose);
        }
    }
    else
    {
        const control = inputFor(field, value, update);
        control.setAttribute(attrs.label, field.label);
        control.dataset.field = field.id;
        container.append(control);
    }
    if (field.help)
    {
        container.append(El(DomTag.Paragraph, classes.help, field.help));
    }
    return container;
}

function dependencies(view, item, active)
{
    const links = El(DomTag.Div, classes.dependencies);
    const needs = item.requires ?? [];
    const referenced = view.host.catalog.filter(other =>
        active.has(other.id) && other.requires?.some(ref => ref.id === item.id));
    for (const [label, group] of [[words.needs, needs], [words.unlocks, referenced]])
    {
        if (!group.length)
        {
            continue;
        }
        const line = El(DomTag.Div, classes.options);
        line.append(El(DomTag.Span, classes.meta, label));
        for (const { id } of group)
        {
            const name = view.host.packages.get(id).manifest.label;
            line.append(Button(name, classes.secondary, () => view.select(id)));
        }
        links.append(line);
    }
    return links;
}

export function DrawInspector(view, target)
{
    const { form, version } = view.ui;
    view.editors.splice(0).forEach(dispose => dispose());
    form.replaceChildren();
    const item = view.host.catalog.find(current => current.id === view.selected);
    if (!item)
    {
        version.textContent = '';
        form.append(El(DomTag.Paragraph, classes.help, words.empty));
        return;
    }
    const record = view.draft.modules.find(row => row.id === item.id);
    const on = record?.enabled;
    version.textContent = config.versionPrefix + item.version;
    form.append(
        El(DomTag.Heading3, '', item.label),
        El(DomTag.Paragraph, classes.help, item.description),
        dependencies(view, item, view.compiled.modules),
    );
    const toggle = Button(on ? words.disable : words.enable, on ? classes.toggle : classes.primary,
        () => view.toggle(item.id));
    toggle.dataset.toggle = item.id;
    form.append(toggle);
    if (!on)
    {
        return;
    }
    for (const field of item.fields ?? [])
    {
        form.append(drawField(view, item, record, field, target));
    }
    if (item.fields?.length)
    {
        form.append(Button(words.restore, classes.secondary, () => view.reset()));
    }
    else
    {
        form.append(El(DomTag.Paragraph, classes.help, words.noSettings));
    }
}

export function DrawLibrary(view)
{
    const { list, filter, count } = view.ui;
    const active = view.compiled.modules;
    count.textContent = [active.size, view.host.catalog.length].join(config.sep);
    const query = filter.value.trim().toLowerCase();
    const seen = new Map();
    for (const item of view.host.catalog)
    {
        const group = view.host.groups.get(item.id);
        if (![group, item.label, item.id].some(text => text.toLowerCase().includes(query)))
        {
            continue;
        }
        if (!seen.has(group))
        {
            const section = El(DomTag.Section);
            section.append(El(DomTag.Heading4, classes.section, group));
            seen.set(group, section);
        }
        const button = Button(item.label, classes.item, () => view.select(item.id));
        button.dataset.module = item.id;
        button.setAttribute(attrs.selected, String(view.selected === item.id));
        const badge = El(DomTag.Span, classes.badge, active.has(item.id) ? words.enabled : words.disabled);
        badge.classList.toggle(classes.active, active.has(item.id));
        button.append(badge);
        seen.get(group).append(button);
    }
    list.replaceChildren(...seen.values());
    if (!seen.size)
    {
        list.append(El(DomTag.Paragraph, classes.help, words.noMatches));
    }
}
