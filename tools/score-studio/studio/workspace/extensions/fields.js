import { DomAttr, DomEvent, DomTag, InputType } from '../../kit/dom.js';
import { Button, Field, Input, Select } from '../authorControls.js';
import { El } from '../kit/el.js';
import { NewField } from './model.js';
import config from './designer.json' with { type: 'json' };
import workshop from '../../../workshop/workshop.json' with { type: 'json' };

const {
    keys,
    classes,
    words,
    types,
} = config;
const div = style => El(DomTag.Div, style);
const choices = Object.entries(types).map(([value, label]) => ({ value, label }));

function line(...items)
{
    const group = div(classes.inline);
    group.append(...items);
    return group;
}

function section(text)
{
    const node = div(classes.group);
    node.append(El(
        DomTag.Heading4,
        classes.title,
        text,
    ));
    return node;
}

function onValue(
    control,
    read,
    apply,
)
{
    control.addEventListener(DomEvent.Change, () =>
    {
        try
        {
            apply(read());
            control.setCustomValidity('');
        }
        catch (error)
        {
            control.setCustomValidity(error.message);
            control.reportValidity();
        }
    });
    control.addEventListener(DomEvent.Input, () => control.setCustomValidity(''));
    return control;
}

function valueInput(
    data,
    key,
    apply,
    type = InputType.text,
)
{
    const control = Input(data[key] ?? '', type);
    const read = () =>
    {
        if (type === InputType.number)
        {
            if (!Number.isSafeInteger(control.valueAsNumber))
            {
                throw new Error(words.invalid);
            }
            return control.valueAsNumber;
        }
        return control.value;
    };
    onValue(
        control,
        read,
        value => apply(key, value),
    );
    const text = key === keys.id && data.type
        ? words.key
        : words[key];
    return Field(text, control);
}

function choiceInput(
    label,
    entries,
    current,
    apply,
)
{
    const control = Select(entries, current);
    onValue(
        control,
        () => control.value,
        apply,
    );
    return Field(label, control);
}

function textArea(
    label,
    text,
    parse,
    apply,
)
{
    const input = El(DomTag.TextArea, classes.data);
    input.value = text;
    onValue(
        input,
        () => parse(input.value),
        apply,
    );
    return Field(label, input);
}

function choiceLines(text)
{
    const lines = text.split(/\r?\n/).filter(line => line.trim());
    if (!lines.length)
    {
        throw new Error(words.invalid);
    }
    return lines.map(line =>
    {
        const [value, ...rest] = line.split(config.choiceSeparator);
        const label = rest.join(config.choiceSeparator).trim();
        return { value: value.trim(), label: label || value.trim() };
    });
}

function choiceFields(field, apply)
{
    const text = field.options.map(option =>
        [option.value, option.label].join(config.choiceSeparator)
    ).join(workshop.break);
    const options = textArea(
        words.options,
        text,
        choiceLines,
        rows =>
        {
            field.options = rows;
            if (!rows.some(row => row.value === field.default))
            {
                field.default = rows[0].value;
            }
            apply(field, true);
        },
    );
    const select = choiceInput(
        words.default,
        field.options,
        field.default,
        value =>
        {
            field.default = value;
            apply(field);
        },
    );
    return [options, select];
}

function toggleInput(field, update)
{
    const input = Input('', InputType.checkbox);
    input.checked = field.default;
    onValue(
        input,
        () => input.checked,
        next => update(keys.default, next),
    );
    return [Field(words.default, input)];
}

function defaults(field, apply)
{
    const update = (key, value) =>
    {
        field[key] = value;
        apply(field);
    };
    if (field.type === keys.boolean)
    {
        return toggleInput(field, update);
    }
    if (field.type === keys.choice)
    {
        return choiceFields(field, apply);
    }
    if (field.type === keys.json)
    {
        const text = JSON.stringify(
            field.default,
            null,
            workshop.indent,
        );
        return [textArea(
            words.default,
            text,
            JSON.parse,
            value => update(keys.default, value),
        )];
    }
    const type = field.type === keys.integer
        ? InputType.number
        : field.type;
    return [valueInput(
        field,
        keys.default,
        update,
        type,
    )];
}

function bounds(field, apply)
{
    const group = div(classes.inline);
    for (const key of [keys.min, keys.max])
    {
        const input = Input(field[key] ?? '', InputType.number);
        onValue(
            input,
            () => input.value,
            value =>
            {
                if (value)
                {
                    field[key] = input.valueAsNumber;
                }
                else
                {
                    delete field[key];
                }
                apply(field);
            },
        );
        group.append(Field(words[key], input));
    }
    return group;
}

function fieldUpdates(
    view,
    data,
    field,
)
{
    const apply = (next, redraw = false) =>
    {
        const fields = data.manifest.fields;
        fields[view.selected] = next;
        view.accept(data, redraw);
    };
    const update = (key, value) =>
    {
        if (key === keys.id && field.id === data.appearance.target)
        {
            data.appearance.target = value;
        }
        field[key] = value;
        apply(field, key !== keys.help);
    };
    return { apply, update };
}

function fieldForm(
    view,
    data,
    field,
)
{
    const form = section(words.settings);
    const { apply, update } = fieldUpdates(
        view,
        data,
        field,
    );
    const id = valueInput(
        field,
        keys.id,
        update,
    );
    const label = valueInput(
        field,
        keys.label,
        update,
    );
    form.append(line(id, label), ...defaults(field, apply));
    if (field.type === keys.integer || field.type === keys.text)
    {
        form.append(bounds(field, apply));
    }
    form.append(valueInput(
        field,
        keys.help,
        update,
    ));
    return form;
}

function move(
    view,
    data,
    offset,
)
{
    const fields = data.manifest.fields;
    const [entry] = fields.splice(view.selected, 1);
    view.selected += offset;
    fields.splice(
        view.selected,
        0,
        entry,
    );
    view.accept(data);
}

function insert(
    view,
    data,
    type,
    original,
)
{
    const fields = data.manifest.fields;
    fields.push(NewField(
        fields,
        type,
        original,
    ));
    view.selected = fields.length - 1;
    view.accept(data);
}

function removeField(
    view,
    data,
    field,
)
{
    const fields = data.manifest.fields;
    fields.splice(view.selected, 1);
    if (data.appearance.target === field.id)
    {
        data.appearance.target = '';
    }
    view.selected = Math.max(0, view.selected - 1);
    view.accept(data);
}

function orderButtons(view, data)
{
    const fields = data.manifest.fields;
    const up = Button(words.up, () =>
        move(
            view,
            data,
            -1,
        ));
    up.disabled = !view.selected;
    const down = Button(words.down, () =>
        move(
            view,
            data,
            1,
        ));
    down.disabled = view.selected === fields.length - 1;
    return { up, down };
}

function fieldActions(
    view,
    data,
    field,
)
{
    const { up, down } = orderButtons(view, data);
    const copy = Button(words.duplicate, () =>
        insert(
            view,
            data,
            field.type,
            field,
        ));
    const drop = Button(words.remove, () =>
    {
        removeField(
            view,
            data,
            field,
        );
    });
    return line(
        up,
        down,
        copy,
        drop,
    );
}

function fieldList(view, fields)
{
    const list = div(classes.fields);
    fields.forEach((field, index) =>
    {
        const row = Button(
            field.label || field.id || words.key,
            () =>
            {
                view.selected = index;
                view.draw();
            },
            classes.field,
        );
        row.append(El(
            DomTag.Span,
            classes.hint,
            types[field.type],
        ));
        row.setAttribute(DomAttr.ariaPressed, index === view.selected);
        list.append(row);
    });
    return list;
}

function addControl(view, data)
{
    const type = Select(choices, view.type);
    type.setAttribute(DomAttr.ariaLabel, words.type);
    const add = Button(words.add, () =>
    {
        view.type = type.value;
        insert(
            view,
            data,
            type.value,
        );
    });
    return { type, add };
}

function inspector(view, data)
{
    const group = section(words.fields);
    const { type, add } = addControl(view, data);
    group.append(line(type, add));
    const fields = data.manifest.fields;
    const list = fieldList(view, fields);
    group.append(list);
    const field = fields[view.selected];
    if (field)
    {
        group.append(
            fieldActions(
                view,
                data,
                field,
            ),
            fieldForm(
                view,
                data,
                field,
            ),
        );
    }
    else
    {
        group.append(El(
            DomTag.Paragraph,
            classes.hint,
            words.blank,
        ));
    }
    return group;
}

function actionTarget(data, update)
{
    const appearance = data.appearance;
    const options = data.manifest.fields
        .filter(field => field.type === keys.integer)
        .map(field => ({ value: field.id, label: field.label }));
    return choiceInput(
        words.target,
        [{
            value: '',
            label: words.none,
        }, ...options],
        appearance.target,
        value => update(keys.target, value),
    );
}

function buttonOptions(
    form,
    appearance,
    update,
)
{
    if (appearance.target)
    {
        form.append(line(
            valueInput(
                appearance,
                keys.button,
                update,
            ),
            valueInput(
                appearance,
                keys.step,
                update,
                InputType.number,
            ),
        ));
    }
    form.append(El(
        DomTag.Paragraph,
        classes.hint,
        words.actionHelp,
    ));
}

function layout(view, data)
{
    const form = section(words.layout);
    const appearance = data.appearance;
    const update = (key, value) =>
    {
        appearance[key] = value;
        view.accept(data, key === keys.target);
    };
    const target = actionTarget(data, update);
    const color = valueInput(
        appearance,
        keys.accent,
        update,
        InputType.color,
    );
    const columns = valueInput(
        appearance,
        keys.columns,
        update,
        InputType.number,
    );
    form.append(line(color, columns), target);
    buttonOptions(
        form,
        appearance,
        update,
    );
    return form;
}

function moduleLinks(
    view,
    data,
    group,
)
{
    const { requires, conflicts } = data.manifest;
    const linked = new Set([...requires.map(link => link.id), ...conflicts]);
    const available = view.installed.catalog.filter(row => !linked.has(row.id));
    if (!available.length)
    {
        return;
    }
    const entries = available.map(row => ({
        value: row.id,
        label: [row.label, row.id + config.version + row.version].join(config.separator),
    }));
    const select = Select(entries);
    select.setAttribute(DomAttr.ariaLabel, words.dependencies);
    const required = Button(words.request, () =>
    {
        const { id, version } = available.find(row => row.id === select.value);
        requires.push({ id, version });
        view.accept(data);
    });
    const exclude = Button(words.exclude, () =>
    {
        conflicts.push(select.value);
        view.accept(data);
    });
    group.append(line(
        select,
        required,
        exclude,
    ));
}

function dependencies(view, data)
{
    const group = section(words.dependencies);
    moduleLinks(
        view,
        data,
        group,
    );
    for (const key of [keys.requires, keys.conflicts])
    {
        const links = data.manifest[key];
        links.forEach((entry, index) =>
        {
            const remove = Button(words.remove, () =>
            {
                links.splice(index, 1);
                view.accept(data);
            });
            const name = key === keys.requires
                ? [entry.id, entry.version].join(config.version)
                : entry;
            const label = [words[key], name].join(config.separator);
            group.append(line(
                El(
                    DomTag.Span,
                    classes.hint,
                    label,
                ),
                remove,
            ));
        });
    }
    group.append(El(
        DomTag.Paragraph,
        classes.hint,
        words.dependsNote,
    ));
    return group;
}

function moduleFields(view, data)
{
    const heading = section(words.module);
    const { manifest } = data;
    const update = (key, value) =>
    {
        manifest[key] = value;
        view.accept(data, false);
    };
    const version = valueInput(
        manifest,
        keys.version,
        update,
        InputType.number,
    );
    heading.append(
        line(
            valueInput(
                manifest,
                keys.id,
                update,
            ),
            version,
        ),
        valueInput(
            manifest,
            keys.label,
            update,
        ),
        valueInput(
            manifest,
            keys.description,
            update,
        ),
    );
    return heading;
}

/**
 * Draws typed controls for Workshop manifests, inspector fields, actions and requirements.
 * @param {object} view Designer state.
 * @param {object} data Editable copy of the active document.
 */
export function DrawFields(view, data)
{
    const heading = moduleFields(view, data);
    view.editor.append(
        heading,
        inspector(view, data),
        layout(view, data),
        dependencies(view, data),
    );
}
