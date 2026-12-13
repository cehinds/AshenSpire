import { DomAttr, DomTag, InputType } from '../../../studio/kit/dom.js';
import { Button, El } from '../../dom.js';
import { EditResources } from '../resources/editor.js';
import config from './expedition.json' with { type: 'json' };

const {
    classes,
    words,
    editor,
    spaces,
} = config;
const {
    labels,
    keys,
    tabs,
} = editor;
const box = style => El(DomTag.Div, style);
const text = value =>
    El(
        DomTag.Span,
        classes.caption,
        value,
    );
const button = (label, action) =>
    Button(
        label,
        classes.edit,
        action,
    );

function group(...items)
{
    const node = box(classes.flex);
    node.append(...items);
    return node;
}

function field(name, input)
{
    const row = El(DomTag.Label, classes.field);
    row.append(text(name), input);
    return row;
}

function input(
    view,
    target,
    key,
    number = false,
)
{
    const control = El(DomTag.Input);
    control.type = number
        ? InputType.number
        : InputType.text;
    control.value = target[key];
    control.oninput = () =>
    {
        target[key] = number
            ? control.valueAsNumber
            : control.value;
        view.commit();
        if (key === keys.name || key === keys.title)
        {
            view.picker.options[view.picker.selectedIndex].textContent = control.value;
        }
    };
    return field(labels[key], control);
}

function selector(
    name,
    choices,
    index,
    apply,
)
{
    const control = El(DomTag.Select);
    for (const label of choices)
    {
        control.append(El(
            DomTag.Option,
            '',
            label,
        ));
    }
    control.selectedIndex = index;
    control.setAttribute(DomAttr.ariaLabel, name);
    control.onchange = () => apply(control.selectedIndex);
    return control;
}

function resource(
    view,
    row,
    changed,
)
{
    const rows = view.rules.definitions;
    const choices = rows.map(item => item.name);
    const index = rows.findIndex(item => item.id === row.resource);
    const control = selector(
        labels.resource,
        choices,
        index,
        selected =>
        {
            const next = rows[selected];
            row.resource = next.id;
            changed(next);
            view.redraw();
        },
    );
    if (index < 0)
    {
        control.setAttribute(DomAttr.ariaInvalid, true);
    }
    return field(labels.resource, control);
}

function remove(
    view,
    list,
    index,
    done,
)
{
    const drop = button(words.remove, () =>
    {
        list.splice(index, 1);
        done?.();
        view.redraw();
    });
    drop.disabled = list.length <= 1;
    return drop;
}

function freshRole(rules)
{
    const first = rules.definitions[0];
    let index = rules.classes.length;
    let name;
    do
    {
        name = [editor.newClass, ++index].join(spaces.space);
    }
    while (rules.classes.some(row => row.name === name));
    return {
        name,
        story: editor.newStory,
        resource: first.id,
        start: first.start,
        bonus: 0,
    };
}

function collection(view, spec)
{
    const {
        list,
        key,
        indexKey,
        add,
        create,
    } = spec;
    const index = view[indexKey];
    const picker = selector(
        labels[key],
        list.map(row => row[key]),
        index,
        next =>
        {
            view[indexKey] = next;
            draw(view);
        },
    );
    view.picker = picker;
    const insert = button(add, () =>
    {
        view[indexKey] = list.length;
        list.push(create());
        view.redraw();
    });
    const drop = remove(
        view,
        list,
        index,
        () =>
        {
            view[indexKey] = Math.max(0, index - 1);
        },
    );
    view.panel.append(picker, group(insert, drop));
    return list[index];
}

function roleValues(view, entry)
{
    const start = input(
        view,
        entry,
        keys.start,
        true,
    );
    const bonus = input(
        view,
        entry,
        keys.bonus,
        true,
    );
    return group(start, bonus);
}

function roles(view)
{
    const entry = collection(view, {
        list: view.rules.classes,
        key: keys.name,
        indexKey: keys.role,
        add: words.addClass,
        create: () => freshRole(view.rules),
    });
    const pick = resource(
        view,
        entry,
        row =>
        {
            entry.start = row.start;
        },
    );
    const values = roleValues(view, entry);
    view.panel.append(
        input(
            view,
            entry,
            keys.name,
        ),
        input(
            view,
            entry,
            keys.story,
        ),
        pick,
        values,
        text(words.detail),
    );
}

function freshChoice(view)
{
    return {
        label: editor.newChoice,
        resource: view.rules.definitions[0].id,
        action: 0,
        result: editor.newResult,
    };
}

function actionPicker(view, choice)
{
    const source = view.rules.definitions.find(item => item.id === choice.resource);
    const names = (source?.actions ?? []).map(action => action.name);
    const action = selector(
        labels.action,
        names,
        choice.action,
        next =>
        {
            choice.action = next;
            view.commit();
        },
    );
    return action;
}

function choiceRow(
    view,
    choices,
    index,
)
{
    const choice = choices[index];
    const row = box(classes.block);
    const pick = resource(
        view,
        choice,
        () =>
        {
            choice.action = 0;
        },
    );
    const action = actionPicker(view, choice);
    row.append(
        input(
            view,
            choice,
            keys.label,
        ),
        pick,
        field(labels.action, action),
        input(
            view,
            choice,
            keys.result,
        ),
        remove(
            view,
            choices,
            index,
        ),
    );
    return row;
}

function move(
    view,
    offset,
    label,
)
{
    const list = view.rules.stages;
    const target = view.stage + offset;
    const control = button(label, () =>
    {
        const [item] = list.splice(view.stage, 1);
        list.splice(
            target,
            0,
            item,
        );
        view.stage = target;
        view.redraw();
    });
    control.disabled = !list[target];
    return control;
}

function stagePicker(view)
{
    return collection(view, {
        list: view.rules.stages,
        key: keys.title,
        indexKey: keys.stage,
        add: words.addScene,
        create: () => ({
            title: editor.newScene,
            story: editor.newPrompt,
            choices: [freshChoice(view)],
        }),
    });
}

function stageControls(view)
{
    const earlier = move(
        view,
        -1,
        words.up,
    );
    const later = move(
        view,
        1,
        words.down,
    );
    return group(earlier, later);
}

function stages(view)
{
    const stage = stagePicker(view);
    const controls = stageControls(view);
    const add = button(words.addChoice, () =>
    {
        stage.choices.push(freshChoice(view));
        view.redraw();
    });
    view.panel.append(
        controls,
        input(
            view,
            stage,
            keys.title,
        ),
        input(
            view,
            stage,
            keys.story,
        ),
        text(words.hint),
        ...stage.choices.map((choice, index) =>
            choiceRow(
                view,
                stage.choices,
                index,
            )
        ),
        add,
    );
}

function checkRemoval(
    rules,
    row,
    index,
)
{
    const references = rules.stages.flatMap(stage => stage.choices)
        .filter(choice => choice.resource === row.id);
    if (index === undefined)
    {
        const used = references.length || rules.classes.some(role => role.resource === row.id);
        return used
            ? words.linked
            : '';
    }
    if (references.some(choice => choice.action === index))
    {
        return words.linked;
    }
    for (const choice of references)
    {
        if (choice.action > index)
        {
            choice.action--;
        }
    }
    return '';
}

function supplies(view)
{
    EditResources({
        root: view.panel,
        value: view.rules.definitions,
        beforeRemove: (row, index) =>
            checkRemoval(
                view.rules,
                row,
                index,
            ),
        change: next =>
        {
            const previous = view.rules.definitions;
            if (next.length === previous.length)
            {
                const links = new Map(previous.map((row, index) => [row.id, next[index].id]));
                const choices = view.rules.stages.flatMap(stage => stage.choices);
                for (const entry of [...view.rules.classes, ...choices])
                {
                    entry.resource = links.get(entry.resource) ?? entry.resource;
                }
            }
            view.rules.definitions = next;
            view.commit();
        },
    });
}

const screens = new Map([
    [tabs.classes, roles],
    [tabs.resources, supplies],
    [tabs.stages, stages],
]);

function draw(view)
{
    const nav = box(classes.tabs);
    for (const tab of screens.keys())
    {
        const select = button(tab, () =>
        {
            view.tab = tab;
            draw(view);
        });
        select.setAttribute(DomAttr.ariaPressed, view.tab === tab);
        nav.append(select);
    }
    view.panel = box(classes.editor);
    view.root.replaceChildren(nav, view.panel);
    screens.get(view.tab)(view);
}

/**
 * Edits one rules transaction at a time through Workshop's validation and undo stack.
 * @param {object} context Native Workshop JSON inspector context.
 */
export function EditJourney({
    root,
    value,
    change,
    target,
})
{
    const view = {
        root,
        rules: structuredClone(value),
        role: 0,
        stage: 0,
        tab: screens.has(target)
            ? target
            : tabs.classes,
        commit: () => change(structuredClone(view.rules)),
        redraw()
        {
            view.commit();
            draw(view);
        },
    };
    draw(view);
}
