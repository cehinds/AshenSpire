import config from './macros.json' with { type: 'json' };
import finder from './finder.json' with { type: 'json' };
import desk from './desk.json' with { type: 'json' };
import { Button, Feedback, Field, Group, Input, Report, Select } from '../authorControls.js';
import { ReadStoredJson, WriteStoredJson } from '../../studioEnv.js';
import { DomTag } from '../../kit/dom.js';
import { CustomModal, Modal } from '../kit/modal.js';
import { El } from '../kit/el.js';

function read(project)
{
    const actions = ReadStoredJson(config.storage + project, []);
    return Array.isArray(actions)
        ? actions.filter(item =>
            typeof item?.name === typeof '' && item.key?.startsWith?.(finder.prefix)
            && Array.isArray(item.steps) && item.steps.length <= config.max
            && item.steps.every(step => typeof step === typeof '')
        )
        : [];
}

/** Expose project-scoped recipes to Search, Recent and Favorites. */
export function ActionRows(
    project,
    manage,
    run,
)
{
    const manager = {
        key: finder.manager,
        label: finder.create,
        fields: finder.description,
        name: finder.label,
        group: config.new,
        macro: true,
        run: manage,
    };
    const rows = read(project).map(item => ({
        key: item.key,
        label: item.name,
        name: finder.label,
        macro: true,
        group: [item.steps.length, config.steps].join(desk.space),
        run: () => run(item.steps),
    }));
    return [manager, ...rows];
}

function recipeStep(value)
{
    return value.startsWith(config.filter)
        ? config.filter
        : value;
}

/** Resolve every step before running any. Only registered navigation commands are eligible. */
export async function PlaySteps(steps, commands)
{
    const selected = steps.map(value => commands.get(recipeStep(value)));
    if (!selected.length || selected.some(item => !item))
    {
        throw new Error(config.missing);
    }
    for (const [index, item] of selected.entries())
    {
        await item.run(steps[index].slice(config.filter.length));
    }
}

function renderSteps(view, focus)
{
    const {
        steps,
        choices,
        list,
    } = view;
    list.replaceChildren();
    view.add.disabled = steps.length >= config.max;
    steps.forEach((value, index) =>
    {
        const key = recipeStep(value);
        const items = [{
            value: '',
            label: config.empty,
        }, ...choices];
        if (!view.commands.has(key) && value)
        {
            items.push({ value, label: config.unknown });
        }
        const select = Select(items, key);
        select.setAttribute(desk.attrs.label, [config.step, index + 1].join(desk.space));
        select.onchange = () =>
        {
            steps[index] = select.value;
            renderSteps(view, index);
        };
        const row = El(DomTag.Div, config.row);
        const move = delta =>
        {
            const [moved] = steps.splice(index, 1);
            if (delta)
            {
                steps.splice(
                    index + delta,
                    0,
                    moved,
                );
            }
            renderSteps(view, Math.min(index + delta, steps.length - 1));
        };
        const up = Button(desk.words.earlier, () => move(-1));
        const down = Button(desk.words.later, () => move(1));
        const remove = Button(desk.words.hide, () => move(0));
        up.disabled = !index;
        down.disabled = index === steps.length - 1;
        up.title = config.up;
        down.title = config.down;
        remove.title = config.remove;
        for (
            const button of [
                up,
                down,
                remove,
            ]
        )
        {
            button.setAttribute(desk.attrs.label, [button.title, index + 1].join(desk.space));
        }
        row.append(
            select,
            up,
            down,
            remove,
        );
        list.append(row);
        if (key === config.filter)
        {
            const text = Input(value.slice(key.length));
            text.placeholder = config.filterHint;
            text.setAttribute(desk.attrs.label, config.filterLabel);
            text.oninput = () =>
            {
                steps[index] = key + text.value;
            };
            row.append(text);
        }
        if (focus === index)
        {
            select.focus();
        }
    });
    if (focus === -1)
    {
        view.add.focus();
    }
}

function persist(view, result)
{
    if (!result)
    {
        return true;
    }
    const {
        steps,
        name,
        key,
        deleted,
    } = result;
    const rest = read(view.project).filter(item => item.key !== key);
    if (!deleted)
    {
        if (
            !name || !steps.length || steps.some(value => !view.commands.has(recipeStep(value)))
            || rest.some(item => item.name.toLowerCase() === name.toLowerCase())
        )
        {
            Report(
                view.status,
                config.invalid,
                true,
            );
            return false;
        }
        rest.push({
            name,
            key,
            steps,
        });
    }
    WriteStoredJson(config.storage + view.project, rest);
    if (JSON.stringify(read(view.project)) !== JSON.stringify(rest))
    {
        Report(
            view.status,
            config.failed,
            true,
        );
        return false;
    }
    return true;
}

function fill(view, box)
{
    const saved = read(view.project);
    const select = Select([
        {
            value: '',
            label: config.new,
        },
        ...saved.map(item => ({ value: item.key, label: item.name })),
    ]);
    const name = Input('');
    const remove = Button(config.delete, async () =>
    {
        if (
            await Modal({
                title: config.question,
                confirm: config.confirm,
                danger: true,
            })
        )
        {
            view.deleted = true;
            view.confirm.click();
        }
    });
    view.add = Button(config.add, () =>
    {
        view.steps.push('');
        renderSteps(view, view.steps.length - 1);
    });
    select.onchange = () =>
    {
        const item = saved.find(action => action.key === select.value);
        name.value = item?.name ?? '';
        view.steps = item
            ? [...item.steps]
            : [''];
        remove.disabled = !item;
        renderSteps(view);
    };
    box.classList.add(config.dialog);
    box.append(
        Field(config.action, select),
        Field(config.name, name),
        view.list,
        Group(view.add, remove),
    );
    select.onchange();
    return {
        feedback: view.status,
        focus: confirm =>
        {
            view.confirm = confirm;
            name.focus();
        },
        read: () => ({
            steps: view.steps,
            name: name.value.trim(),
            deleted: view.deleted,
            key: select.value || finder.prefix + crypto.randomUUID(),
        }),
        canClose: result => persist(view, result),
    };
}

/** Create, change or remove a named quick action for this project. */
export function EditActions(project, commands)
{
    const view = {
        project,
        commands,
        status: Feedback(),
        list: El(DomTag.Div, config.list),
        choices: [...commands].map(([value, item]) => ({ value, label: item.label })),
    };
    return CustomModal({
        title: config.title,
        text: config.intro,
        confirm: config.save,
        fill: box => fill(view, box),
    });
}
