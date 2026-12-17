import config from './finder.json' with { type: 'json' };
import desk from './desk.json' with { type: 'json' };
import { KeyName } from '../../kit/dom.js';

function activate(view, target)
{
    const line = target.closest(config.row);
    for (const row of view.list.children)
    {
        row.classList.toggle(config.active, row === line);
        for (const button of row.children)
        {
            button.tabIndex = row === line
                ? 0
                : -1;
        }
    }
    view.current = line?.querySelector(config.open);
}

function move(view, event)
{
    if (event.isComposing || event.defaultPrevented)
    {
        return;
    }
    const { key, target } = event;
    const items = [...view.list.querySelectorAll(desk.first)];
    const searching = target === view.search;
    if (key === KeyName.Enter && (searching || target.matches(config.open)))
    {
        const button = searching
            ? items[0]
            : target;
        event.preventDefault();
        view.draft = event.shiftKey;
        button?.click();
        return;
    }
    if (![KeyName.ArrowDown, KeyName.ArrowUp].includes(key) || !items.length)
    {
        return;
    }
    event.preventDefault();
    const index = items.indexOf(view.current);
    const down = key === KeyName.ArrowDown;
    const next = searching
        ? (down
            ? items[0]
            : items.at(-1))
        : items[
            index + (down
                ? 1
                : -1)
        ];
    const focus = !searching && !down && index === 0
        ? view.search
        : next ?? view.search;
    focus.focus({ preventScroll: true });
    focus.scrollIntoView(config.scroll);
}

/** Give the list one active result and expose its adjacent pin and ordering controls. */
export function BindResults(view)
{
    view.search.onkeydown = view.list.onkeydown = event => move(view, event);
    view.list.addEventListener(config.focusEvent, event =>
    {
        if (event.target.closest(config.row))
        {
            activate(view, event.target);
        }
    });
}

/** Keep a keyboard selection across an asynchronous data refresh. */
export function ResetResults(view, previous)
{
    const buttons = [...view.list.querySelectorAll(desk.first)];
    const active = buttons.find(item => item.dataset.tool === previous) ?? buttons[0];
    if (active)
    {
        activate(view, active);
        if (previous)
        {
            active.focus();
        }
    }
    else if (previous)
    {
        view.search.focus();
    }
}
