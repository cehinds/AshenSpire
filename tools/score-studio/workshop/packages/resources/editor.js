import { DomAttr, DomTag } from '../../../studio/kit/dom.js';
import { Button, El } from '../../dom.js';
import { Editable, Formula } from './model.js';
import config from './resources.json' with { type: 'json' };

const { classes, words, types } = config;

function group(style, ...items)
{
    const box = El(DomTag.Div, style);
    box.append(...items);
    return box;
}

function field(label, control)
{
    const row = El(DomTag.Label, classes.field);
    control.setAttribute(DomAttr.ariaLabel, label);
    row.append(El(DomTag.Span, '', label), control);
    return row;
}

function select(options, value, update, style = '')
{
    const picker = El(DomTag.Select, style);
    for (const item of options)
    {
        const option = El(DomTag.Option, '', item.label);
        option.value = item.value;
        picker.append(option);
    }
    picker.value = value;
    picker.onchange = () => update(picker.value);
    return picker;
}

function entry(view, target, key, label, numeric = false, after)
{
    const input = El(DomTag.Input, classes.input);
    if (numeric)
    {
        input.type = types.number;
    }
    input.value = target[key] ?? '';
    input.oninput = () =>
    {
        target[key] = numeric
            ? input.valueAsNumber
            : input.value;
        after?.();
        view.commit();
    };
    return field(label, input);
}

function actionForm(view, row, action)
{
    const { keys } = config;
    const formula = El(DomTag.Strong, classes.formula);
    const paint = () =>
    {
        formula.textContent = Formula(action, action.variable);
    };
    const variable = El(DomTag.Input, classes.variable);
    view.formulas.push(() =>
    {
        variable.value = action.variable;
        paint();
    });
    variable.value = action.variable;
    variable.setAttribute(types.list, types.data);
    variable.oninput = () =>
    {
        action.variable = variable.value;
        paint();
        view.commit();
    };
    const remove = Button(words.deleteAction, classes.danger, () =>
    {
        const index = row.actions.indexOf(action);
        const issue = view.beforeRemove?.(row, index);
        if (issue)
        {
            view.warning.textContent = issue;
            return;
        }
        row.actions.splice(index, 1);
        view.redraw(row);
    });
    remove.disabled = row.actions.length === 1;
    paint();
    return group(classes.group,
        group(classes.pair, entry(view, action, keys.name, words.label),
            entry(view, action, keys.delta, words.delta, true)),
        El(DomTag.Span, classes.meta, words.formula), formula,
        group(classes.pair, entry(view, action, keys.base, words.base, true, paint),
            entry(view, action, keys.factor, words.factor, true, paint)),
        field(words.variable, variable), remove);
}

function addResource(view)
{
    let suffix = view.rows.length;
    let id;
    do
    {
        id = config.fresh.id + ++suffix;
    }
    while (view.rows.some(row => row.id === id));
    const row = structuredClone(config.fresh);
    row.id = id;
    row.name = [row.name, suffix].join(words.space);
    for (const action of row.actions)
    {
        action.variable = id;
    }
    view.rows.push(row);
    view.redraw(row);
    view.name.focus();
    view.name.select?.();
}

function identity(view, row, picker)
{
    const name = El(DomTag.Input);
    name.value = row.name;
    view.name = name;
    name.oninput = () =>
    {
        row.name = name.value;
        picker.children[view.rows.indexOf(row)].textContent = row.name;
        view.list.children[view.rows.indexOf(row)].textContent = row.name;
        view.commit();
    };
    const id = El(DomTag.Input);
    id.value = row.id;
    id.title = words.idHelp;
    id.onchange = () =>
    {
        if (view.rows.some(other => other !== row && other.id === id.value))
        {
            id.value = row.id;
            view.warning.textContent = words.nameIssue;
            return;
        }
        for (const action of view.rows.flatMap(item => item.actions))
        {
            if (action.variable === row.id)
            {
                action.variable = id.value;
            }
        }
        row.id = id.value;
        view.commit();
        const options = view.list.children;
        options[view.rows.indexOf(row)].value = row.id;
        view.formulas.forEach(refresh => refresh());
        view.warning.textContent = '';
    };
    return group(classes.pair, field(words.name, name), field(words.id, id));
}

function show(view, row)
{
    const { rows, host } = view;
    const { keys } = config;
    const options = rows.map((item, value) => ({ label: item.name, value }));
    const picker = select(options, rows.indexOf(row), value =>
    {
        show(view, rows[Number(value)]);
        view.picker.focus();
    }, classes.picker);
    view.picker = picker;
    const add = Button(words.add, classes.add, () => addResource(view));
    const remove = Button(words.remove, classes.danger, () =>
    {
        const used = rows.some(other => other !== row
            && other.actions.some(action => action.variable === row.id));
        if (used)
        {
            view.warning.textContent = words.locked;
            return;
        }
        const issue = view.beforeRemove?.(row);
        if (issue)
        {
            view.warning.textContent = issue;
            return;
        }
        rows.splice(rows.indexOf(row), 1);
        view.redraw(rows[0]);
    });
    remove.disabled = rows.length === 1;
    const controls = select(config.control, row.control, value =>
    {
        row.control = value;
        view.commit();
    });
    const overflow = select(config.overflow, row.overflow, value =>
    {
        row.overflow = value;
        view.commit();
    });
    const addAction = Button(words.addAction, classes.add, () =>
    {
        row.actions.push({ ...config.action, variable: row.id });
        view.redraw(row);
    });
    const list = El(DomTag.DataList);
    list.id = types.data;
    view.list = list;
    view.formulas = [];
    for (const item of rows)
    {
        const option = El(DomTag.Option, '', item.name);
        option.value = item.id;
        list.append(option);
    }
    view.warning.textContent = '';
    host.replaceChildren(
        field(words.select, picker), group(classes.tools, add, remove), view.warning,
        identity(view, row, picker), list,
        group(classes.triple, entry(view, row, keys.min, words.min, true),
            entry(view, row, keys.start, words.start, true),
            entry(view, row, keys.max, words.max, true)),
        group(classes.pair, field(words.control, controls), field(words.overflow, overflow)),
        El(DomTag.Strong, classes.heading, words.actions),
        El(DomTag.Span, classes.meta, [words.explain, words.formulaHelp].join(words.space)),
        ...row.actions.map(action => actionForm(view, row, action)),
        addAction,
    );
}

/** A play-stage Edit link selects the specific resource by stable ID. */
export function EditResources({
    root,
    value,
    change,
    target,
    beforeRemove,
})
{
    if (!Editable(value))
    {
        root.textContent = words.repair;
        return;
    }
    const rows = structuredClone(value);
    const host = El(DomTag.Div, classes.editor);
    const view = {
        host,
        rows,
        beforeRemove,
        warning: El(DomTag.Div, classes.error),
        commit: () => change(structuredClone(rows)),
        redraw(row)
        {
            view.commit();
            show(view, row);
        },
    };
    root.replaceChildren(host);
    show(view, rows.find(row => row.id === target) ?? rows[0]);
}
