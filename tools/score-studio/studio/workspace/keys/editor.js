import mouse from './gestures.json' with { type: 'json' };
import { MouseBindings } from './gestures.js';
import config from './preferences.json' with { type: 'json' };
import table from '../config/keys.json' with { type: 'json' };
import { BindingConflict, CaptureChord, PreferredKeys, SaveBindings } from './preferences.js';
import { Button, Feedback, Group, Input, Report, Select } from '../authorControls.js';
import { El } from '../kit/el.js';
import { CustomModal } from '../kit/modal.js';

function shortcutName(entry)
{
    return [
        config.labels[entry.action],
        config.scopes[entry.scope],
        entry.keys,
    ].join(config.join);
}

function updateBinding(
    view,
    index,
    keys,
)
{
    const conflict = keys
        ? BindingConflict(
            view.entries,
            index,
            keys,
        )
        : config.invalid;
    if (!conflict)
    {
        view.entries[index].keys = keys;
    }
    Report(
        view.status,
        conflict,
        Boolean(conflict),
    );
}

function assign(
    view,
    button,
    index,
)
{
    const entry = view.entries[index];
    const end = () =>
    {
        button.onkeydown = null;
        button.onblur = null;
        button.textContent = entry.keys;
        button.setAttribute(config.attributes.aria, shortcutName(entry));
        button.setAttribute(config.attributes.pressed, false);
    };
    button.textContent = config.record;
    button.setAttribute(config.attributes.pressed, true);
    button.onblur = end;
    button.onkeydown = event =>
    {
        event.preventDefault();
        event.stopPropagation();
        if (event.key === config.escape)
        {
            end();
            return;
        }
        const keys = CaptureChord(event);
        if (keys !== null)
        {
            updateBinding(
                view,
                index,
                keys,
            );
            end();
        }
    };
}

function shortcutRow(view, index)
{
    const entry = view.entries[index];
    const row = El(config.tag, config.line);
    const button = Button(entry.keys, () =>
        assign(
            view,
            button,
            index,
        ));
    button.setAttribute(config.attributes.aria, shortcutName(entry));
    button.title = [config.default, table.entries[index].keys].join(config.join);
    button.disabled = config.fixed.includes(entry.action);
    row.append(
        El(
            config.titleTag,
            '',
            config.labels[entry.action],
        ),
        El(
            config.labelTag,
            '',
            config.scopes[entry.scope],
        ),
        button,
    );
    return row;
}

function mouseRows(view, query)
{
    const choices = Object.entries(mouse.actions).map(([value, label]) => ({ value, label }));
    const selects = [];
    mouse.bindings.forEach((entry, index) =>
    {
        const current = view.gestures[index];
        const title = [
            entry.label,
            mouse.scope,
            mouse.actions[current],
        ].join(config.join);
        if (!title.toLowerCase().includes(query))
        {
            return;
        }
        const select = Select(choices, current);
        selects[index] = select;
        select.setAttribute(config.attributes.aria, entry.label);
        select.title = [config.default, mouse.actions[entry.action]].join(config.join);
        select.onchange = () =>
        {
            const other = view.gestures.indexOf(select.value);
            view.gestures[other] = view.gestures[index];
            view.gestures[index] = select.value;
            if (selects[other])
            {
                selects[other].value = view.gestures[other];
            }
            Report(
                view.status,
                [mouse.bindings[other].label, mouse.actions[view.gestures[other]]].join(
                    config.join,
                ),
            );
        };
        const row = El(config.tag, config.line);
        row.append(
            El(
                config.titleTag,
                '',
                entry.label,
            ),
            El(
                config.labelTag,
                '',
                mouse.scope,
            ),
            select,
        );
        view.list.append(row);
    });
}

function draw(view)
{
    const query = view.search.value.toLowerCase().trim();
    view.list.replaceChildren();
    view.entries.forEach((entry, index) =>
    {
        if (shortcutName(entry).toLowerCase().includes(query))
        {
            view.list.append(shortcutRow(view, index));
        }
    });
    mouseRows(view, query);
    for (const parts of config.references)
    {
        if (parts.join(config.join).toLowerCase().includes(query))
        {
            const row = El(config.tag, config.line);
            const [name, scope, chord] = parts;
            row.append(
                El(config.titleTag, '', name),
                El(config.labelTag, '', scope),
                El(config.titleTag, '', chord),
            );
            view.list.append(row);
        }
    }
    if (!view.list.childElementCount)
    {
        view.list.textContent = config.empty;
    }
}

function fill(box)
{
    const view = {
        list: El(config.tag, config.container),
        status: Feedback(),
        search: Input(''),
        entries: PreferredKeys(),
        gestures: MouseBindings(),
    };
    const reset = Button(config.reset, () =>
    {
        view.gestures = MouseBindings(true);
        view.entries = structuredClone(table.entries);
        Report(view.status, '');
        draw(view);
    });
    box.classList.add(config.editor);
    view.search.placeholder = config.filter;
    view.search.setAttribute(config.attributes.aria, config.filter);
    view.search.oninput = () => draw(view);
    box.append(Group(view.search, reset), view.list);
    draw(view);
    return {
        feedback: view.status,
        focus: () => view.search.focus(),
        read: () => true,
        canClose: answer =>
        {
            if (!answer || SaveBindings(view.entries, view.gestures))
            {
                return true;
            }
            Report(
                view.status,
                config.failed,
                true,
            );
            return false;
        },
    };
}

/**
 * Configure the active workspace key table without requiring a reload.
 * @returns {Promise} Modal completion.
 */
export function OpenShortcuts()
{
    return CustomModal({
        title: config.title,
        text: config.instructions,
        confirm: config.save,
        cancelLabel: config.cancel,
        fill,
    }).then(async saved =>
    {
        if (saved)
        {
            (await import('../desk/desk.js')).RefreshDesk();
        }
        return saved;
    });
}
