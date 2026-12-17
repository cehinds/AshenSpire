// A live view of the author's tools. The menu owns the actions and their availability.
import config from './toolFinder.json' with { type: 'json' };
import { ReadStoredJson, WriteStoredJson } from '../../studioEnv.js';
import { DomEvent, DomTag, KeyName } from '../../kit/dom.js';
import { El, Highlight } from '../kit/el.js';
import { CustomModal, IsModalOpen } from '../kit/modal.js';
import { FindTools } from './toolIndex.js';

const {
    words,
    classes,
    attrs,
} = config;

const observers = new Set();

export function OnFavoritesChange(listener)
{
    observers.add(listener);
    return () => observers.delete(listener);
}

function preferences()
{
    const saved = ReadStoredJson(config.storageKey, {}) ?? {};
    return {
        pins: new Set(Array.isArray(saved.pins) ? saved.pins : []),
        compact: saved.compact ?? config.compact,
    };
}

function save(view)
{
    WriteStoredJson(config.storageKey, { pins: [...view.pins], compact: view.compact });
    observers.forEach(listener => listener());
}

function pinButton(view, tool)
{
    const pinned = view.pins.has(tool.key);
    const label = pinned ? words.unpin : words.pin;
    const button = El(DomTag.Button, classes.pin, pinned ? words.star : words.emptyStar);
    button.title = label + config.space + tool.label;
    button.setAttribute(attrs.label, button.title);
    button.setAttribute(attrs.pressed, pinned);
    button.addEventListener(DomEvent.Click, () =>
    {
        if (pinned)
        {
            view.pins.delete(tool.key);
        }
        else
        {
            view.pins.add(tool.key);
        }
        save(view);
        redraw(view);
        (view.buttons.get(tool.key) ?? view.search).focus();
    });
    view.buttons.set(tool.key, button);
    return button;
}

function choose(view, tool)
{
    if (tool?.run && !tool.unavailable)
    {
        view.choice = tool;
        view.confirm.click();
    }
}

function addResult(view, tool)
{
    const row = El(DomTag.Div, classes.row);
    const action = El(DomTag.Button, classes.action);
    action.disabled = !tool.run || Boolean(tool.unavailable);
    action.title = tool.unavailable || tool.stateTip || tool.tip || tool.label;
    action.append(Highlight(tool.label, view.search.value));
    const hint = action.disabled
        ? tool.unavailable || tool.stateTip || words.unavailable
        : tool.hint || tool.icon;
    if (hint)
    {
        action.append(El(DomTag.Span, classes.hint, hint));
    }
    action.addEventListener(DomEvent.Click, () => choose(view, tool));
    if (!action.disabled)
    {
        view.actions.push(action);
    }
    row.append(action, pinButton(view, tool));
    view.list.append(row);
}

function redraw(view)
{
    view.actions = [];
    view.buttons.clear();
    view.list.replaceChildren();
    const results = FindTools(view.tools, view.search.value, view.pins, view.scope.value);
    view.count.textContent = words.count + config.space + results.length;
    let last = null;
    for (const tool of results)
    {
        const path = tool.name === tool.group ? tool.name : tool.name + words.join + tool.group;
        const group = view.pins.has(tool.key) ? words.pinned : path;
        if (group !== last)
        {
            view.list.append(El(DomTag.Heading4, classes.group, group));
            last = group;
        }
        addResult(view, tool);
    }
    if (!results.length)
    {
        const noPins = view.scope.value === config.filters.pinned && !view.pins.size;
        view.list.append(El(DomTag.Paragraph, classes.empty, noPins ? words.noPins : words.empty));
    }
    view.list.scrollTop = 0;
}

function navigate(view, event)
{
    const { actions, search } = view;
    const index = actions.indexOf(event.target);
    if (event.target !== search && index < 0)
    {
        return;
    }
    if (event.key === KeyName.Enter && event.target === search)
    {
        event.preventDefault();
        if (search.value.trim())
        {
            actions[0]?.focus();
        }
        return;
    }
    if (event.key === KeyName.ArrowUp || event.key === KeyName.ArrowDown)
    {
        event.preventDefault();
        const next = event.key === KeyName.ArrowUp ? index - 1 : index + 1;
        (actions[next] ?? search).focus();
    }
}

function scopePicker(tools)
{
    const select = El(DomTag.Select, classes.scope);
    select.setAttribute(attrs.label, words.scope);
    const menus = new Set(tools.map(tool => tool.name));
    for (const name of [...Object.values(config.filters), ...menus])
    {
        select.append(El(DomTag.Option, config.blank, name));
    }
    return select;
}

function fillFinder(box, tools)
{
    box.classList.add(classes.finder);
    const search = El(DomTag.Input, classes.search);
    search.placeholder = words.search;
    search.setAttribute(attrs.label, words.search);
    const list = El(DomTag.Div, classes.results);
    const scope = scopePicker(tools);
    const count = El(DomTag.Span, classes.count);
    count.setAttribute(attrs.live, attrs.polite);
    const view = { ...preferences(), tools, search, scope, count, list, buttons: new Map() };
    const density = El(DomTag.Button, classes.density);
    const updateDensity = () =>
    {
        list.classList.toggle(classes.compact, view.compact);
        density.textContent = view.compact ? words.roomy : words.compact;
    };
    density.addEventListener(DomEvent.Click, () =>
    {
        view.compact = !view.compact;
        updateDensity();
        save(view);
    });
    updateDensity();
    const bar = El(DomTag.Div, classes.bar);
    const controls = El(DomTag.Div, classes.bar);
    controls.append(scope, count, density);
    bar.append(search);
    box.append(bar, controls, list);
    scope.addEventListener(DomEvent.Change, () => redraw(view));
    redraw(view);
    search.addEventListener(DomEvent.Input, () => redraw(view));
    box.addEventListener(DomEvent.KeyDown, (event) => navigate(view, event));
    return {
        read: () => view.choice,
        focus: (confirm) =>
        {
            view.confirm = confirm;
            search.focus();
        },
    };
}

let workspaceSearch;

async function openFinder(build)
{
    if (workspaceSearch)
    {
        return workspaceSearch();
    }
    if (IsModalOpen() || document.querySelector(config.dialog))
    {
        return;
    }
    const choice = await CustomModal({
        title: words.title,
        text: words.instructions,
        confirm: words.close,
        cancelLabel: config.blank,
        fill: (box) => fillFinder(box, build()),
    });
    choice?.run();
}

/** Show favorites at the top of Tools, including their current disabled reasons. */
export function FinderRows(build, includePins)
{
    const rows = [{ label: words.title, hint: words.shortcut, run: () => openFinder(build) }];
    const { pins } = preferences();
    if (includePins && pins.size)
    {
        const pinned = build().filter((tool) => pins.has(tool.key));
        if (pinned.length)
        {
            rows.push({ head: words.pinned }, ...pinned);
        }
    }
    return rows;
}

/** Keep the launcher available when the menu bar is folded or hidden. */
let currentTools;

export function LaunchFinder()
{
    return openFinder(currentTools);
}

export function InstallFinder(build, search)
{
    workspaceSearch = search;
    currentTools = build;
    document.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (
            (event.ctrlKey || event.metaKey) && !event.altKey && event.shiftKey === config.shift
            && !event.defaultPrevented && event.key.toLowerCase() === config.key
        )
        {
            event.preventDefault();
            openFinder(build);
        }
    });
}
