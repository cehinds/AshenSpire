import config from './inspectorDesigner.json' with { type: 'json' };
import bar from './propertyBar.json' with { type: 'json' };
import layout from '../config/propertyLayout.json' with { type: 'json' };
import inspector from '../config/inspector.json' with { type: 'json' };
import { DomAttr, DomEvent, DomTag, InputType } from '../../kit/dom.js';
import { Button, Field, Input, Select } from '../authorControls.js';
import { El } from '../kit/el.js';
import { ConditionsFor, PlaceBefore } from './designerModel.js';
import { FieldChoices } from './cardViewModel.js';
import { InspectedCard, InspectorTarget } from './inspectorState.js';

const { classes, words } = config;
const { fields } = layout.scopes;
const options = entries => entries.map(entry => ({ value: entry.id, label: entry.label }));
const allSections = draft => [
    { id: '', label: words.defaultGroup },
    ...draft.sections,
];

function textField(entry, key)
{
    const input = Input(entry[key]);
    input.placeholder = entry.label;
    input.addEventListener(DomEvent.Input, () => entry[key] = input.value);
    return Field(words[key], input);
}

function choice(label, choices, value, change)
{
    const select = Select(choices, value);
    select.addEventListener(DomEvent.Change, () => change(select.value));
    return Field(label, select);
}

function check(text, checked, change)
{
    const label = El(DomTag.Label, classes.label);
    const input = El(DomTag.Input);
    input.type = InputType.checkbox;
    input.checked = checked;
    input.addEventListener(DomEvent.Change, () => change(input.checked));
    label.append(input, El(DomTag.Span, '', text));
    return label;
}

function comparisons(row)
{
    const form = El(DomTag.Div, classes.editor);
    if (!row.when)
    {
        return form;
    }
    const choices = FieldChoices(row.when, InspectedCard());
    if (!choices.some(option => String(option.value) === row.value) && row.value)
    {
        choices.push({ label: row.value, value: row.value });
    }
    const values = choices.length
        ? Select(choices, row.value)
        : Input(row.value);
    if (choices.length && !row.value)
    {
        row.value = String(choices[0].value);
        values.value = row.value;
    }
    values.addEventListener(DomEvent.Input, () => row.value = values.value);
    form.append(
        choice(words.test, ConditionsFor(row.when), row.test, value => row.test = value),
        Field(words.value, values),
    );
    return form;
}

function fieldOptions(view, entry)
{
    const panel = El(DomTag.Div, classes.field);
    const schema = inspector.basics.fields.find(row => row.id === entry.id);
    panel.append(...config.fields.map(key => textField(entry, key)));
    if (schema?.kind === config.number)
    {
        panel.append(choice(words.control, config.controls, entry.control, value =>
        {
            entry.control = value;
        }));
    }
    panel.append(choice(words.section, options(allSections(view.draft)), entry.section, value =>
    {
        entry.section = value;
        view.render();
    }));
    const sources = view.draft.groups[fields].filter(row => row.id !== entry.id);
    const tests = [{ value: '', label: words.always }, ...options(sources)];
    const condition = El(DomTag.Div);
    condition.append(comparisons(entry));
    panel.append(
        choice(words.when, tests, entry.when, value =>
        {
            entry.when = value;
            entry.test = config.equal;
            entry.value = '';
            condition.replaceChildren(comparisons(entry));
        }),
        condition,
        check(words.essential, entry.essential, value => entry.essential = value),
        check(words.favorite, entry.favorite, value => entry.favorite = value),
    );
    return panel;
}

function dropTarget(node, group, before)
{
    const { view, scope, section } = group;
    node.addEventListener(DomEvent.DragOver, event =>
    {
        if (view.dragging?.scope === scope)
        {
            event.preventDefault();
            event.stopPropagation();
            node.classList.add(classes.over);
        }
    });
    node.addEventListener(DomEvent.DragLeave, () => node.classList.remove(classes.over));
    node.addEventListener(DomEvent.Drop, event =>
    {
        if (view.dragging?.scope !== scope)
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        const rows = view.draft.groups[scope];
        view.draft.groups[scope] = PlaceBefore(rows, view.dragging.id, before, section);
        view.dragging = null;
        view.render();
    });
}

function gripOf(group, row)
{
    const grip = El(DomTag.Span, classes.drag, words.drag);
    grip.draggable = true;
    grip.addEventListener(DomEvent.DragStart, event =>
    {
        event.stopPropagation();
        group.view.dragging = { scope: group.scope, id: row.id };
        event.dataTransfer?.setData(config.transfer, row.id);
    });
    grip.addEventListener(DomEvent.DragEnd, () =>
    {
        group.view.dragging = null;
        for (const target of group.view.panel.querySelectorAll(config.selectors.target))
        {
            target.classList.remove(classes.over);
        }
    });
    return grip;
}

function move(group, row, delta)
{
    const { view, scope, rows } = group;
    const index = rows.indexOf(row);
    const up = delta < 0;
    const button = Button(up ? words.upIcon : words.downIcon, () =>
    {
        const all = view.draft.groups[scope];
        const other = rows[index + delta];
        const from = all.indexOf(row);
        const to = all.indexOf(other);
        [all[from], all[to]] = [other, row];
        view.render();
        const moves = view.panel.querySelectorAll(config.selectors.move);
        const own = [...moves].filter(control => control.dataset.move === row.id);
        const same = own.find(control => control.title === button.title && !control.disabled);
        (same || own.find(control => !control.disabled))?.focus();
    }, classes.button);
    button.dataset.move = row.id;
    button.title = [up ? words.up : words.down, row.label].join(config.space);
    button.setAttribute(DomAttr.ariaLabel, button.title);
    button.disabled = !rows[index + delta];
    return button;
}

function renderRow(group, row)
{
    const { view, scope } = group;
    const container = El(DomTag.Div);
    const line = El(DomTag.Div, classes.row);
    line.append(
        gripOf(group, row),
        check(row.alias || row.label, !row.hidden, visible => row.hidden = !visible),
        move(group, row, -1),
        move(group, row, 1),
    );
    container.append(line);
    if (scope === fields)
    {
        const options = Button(words.options, () =>
        {
            view.expanded = view.expanded === row.id
                ? null
                : row.id;
            view.render();
        }, classes.button);
        options.title = [words.help, row.label].join(config.space);
        options.setAttribute(DomAttr.ariaLabel, options.title);
        line.append(options);
        if (view.expanded === row.id)
        {
            container.append(fieldOptions(view, row));
        }
    }
    else
    {
        const modes = Select([config.inherit, ...config.modes], row.mode);
        modes.title = [words.modeSection, row.label].join(config.space);
        modes.setAttribute(DomAttr.ariaLabel, modes.title);
        modes.addEventListener(DomEvent.Change, () => row.mode = modes.value);
        line.append(modes);
        if (scope !== layout.scopes.character)
        {
            const defaults = bar.defaults[InspectorTarget()?.kind];
            const option = bar.categories.find(entry => defaults?.[entry.value]?.includes(row.id));
            const label = option
                ? [bar.automatic.label, option.label].join(bar.separator)
                : bar.automatic.label;
            const automatic = { ...bar.automatic, label };
            const choices = [automatic, ...bar.categories];
            const category = Select(choices, row.category ?? '');
            category.title = [bar.words.category, row.label].join(config.space);
            category.setAttribute(DomAttr.ariaLabel, category.title);
            category.addEventListener(DomEvent.Change, () => row.category = category.value);
            line.append(category);
        }
    }
    dropTarget(container, group, row.id);
    return container;
}

function sectionTools(view, entry)
{
    const name = Input(entry.label);
    name.setAttribute(DomAttr.ariaLabel, words.sectionName);
    name.addEventListener(DomEvent.Input, () => entry.label = name.value);
    const remove = Button(words.remove, () =>
    {
        const { draft } = view;
        draft.sections = draft.sections.filter(row => row.id !== entry.id);
        draft.groups[fields].filter(row => row.section === entry.id)
            .forEach(row => row.section = '');
        view.render();
    }, classes.button);
    const head = El(DomTag.Div, classes.actions);
    head.append(name, remove);
    return head;
}

function fieldGroup(view, section)
{
    const block = El(DomTag.Div, classes.scope);
    const rows = view.draft.groups[fields].filter(row => row.section === section.id);
    const group = { scope: fields, view, rows, section: section.id };
    const head = section.id
        ? sectionTools(view, section)
        : El(DomTag.Div, classes.title, words.defaultGroup);
    block.append(head, ...rows.map(row => renderRow(group, row)));
    if (!rows.length)
    {
        block.append(El(DomTag.Div, classes.note, words.drop));
    }
    dropTarget(block, group, null);
    return block;
}

function addSection(view)
{
    const name = Input('');
    name.placeholder = words.newSection;
    name.setAttribute(DomAttr.ariaLabel, words.newSection);
    const bar = El(DomTag.Div, classes.actions);
    const add = Button(words.addSection, () =>
    {
        const sections = view.draft.sections;
        let serial = sections.length + 1;
        while (sections.some(row => row.id === config.prefix + serial))
        {
            serial += 1;
        }
        sections.push({ id: config.prefix + serial, label: name.value.trim() });
        view.render();
    }, classes.button);
    add.disabled = true;
    name.addEventListener(DomEvent.Input, () => add.disabled = !name.value.trim());
    bar.append(name, add);
    return bar;
}

/** Builds editable group rows and the card field canvas for the current draft. */
export function DesignRows(view)
{
    const body = El(DomTag.Div, classes.editor);
    for (const [scope, rows] of Object.entries(view.draft.groups))
    {
        if (!rows.length || scope === fields)
        {
            continue;
        }
        const block = El(DomTag.Div, classes.scope);
        const group = { view, scope, rows };
        block.append(
            El(DomTag.Div, classes.title, layout.words[scope]),
            ...rows.map(row => renderRow(group, row)),
        );
        body.append(block);
    }
    if (view.context.columns)
    {
        const width = Input(view.draft.width, config.range);
        width.min = config.form.widthMin;
        width.max = config.form.widthMax;
        const label = El(DomTag.Span, '', String(width.value));
        width.addEventListener(DomEvent.Input, () =>
        {
            label.textContent = width.value;
            view.draft.width = Number(width.value);
        });
        const size = Field(words.width, width);
        size.append(label);
        const { choices } = view.context.columns;
        body.append(
            El(DomTag.Div, classes.title, layout.words.fields),
            choice(words.columns, choices, view.draft.columns, value => view.draft.columns = value),
            size,
            ...allSections(view.draft).map(entry => fieldGroup(view, entry)),
            addSection(view),
        );
    }
    return body;
}
