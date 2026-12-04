// The open menu's keyboard: Arrow keys, Home and End move between its entries, Enter or Space
// runs the focused one, and Tab closes the menu (focus moves on as usual).
import kit from '../config/kit.json' with { type: 'json' };
import { KeyName } from '../../kit/dom.js';

const { menu } = kit;
const FIRST = 0;
const STEP = 1;
const NONE = -1;
const ItemSelector = `.${menu.classes.item.split(' ').join('.')}`;
const AvailableSelector = `${ItemSelector}:not([${menu.disabledAttribute}])`;

function availableItems(menuNode)
{
    return [...menuNode.querySelectorAll(AvailableSelector)];
}

function targetIndex(key, items, current)
{
    const last = items.length - STEP;
    if (key === KeyName.Home)
    {
        return FIRST;
    }
    if (key === KeyName.End)
    {
        return last;
    }
    if (key === KeyName.ArrowDown)
    {
        return current === NONE
            ? FIRST
            : Math.min(last, current + STEP);
    }
    return current === NONE
        ? last
        : Math.max(FIRST, current - STEP);
}

function isMoveKey(key)
{
    return [
        KeyName.ArrowDown,
        KeyName.ArrowUp,
        KeyName.Home,
        KeyName.End,
    ].includes(key);
}

function focusedItem(menuNode, items)
{
    return items.find((item) => item === document.activeElement && menuNode.contains(item));
}

/** Handles one key for the open menu; returns true when the menu used it or closed on it. */
export function MenuKey(event, menuNode, close)
{
    if (event.defaultPrevented)
    {
        return false;
    }
    if (event.key === KeyName.Tab)
    {
        close();
        return true;
    }
    const items = availableItems(menuNode);
    const focused = focusedItem(menuNode, items);
    if (focused && (event.key === KeyName.Enter || event.key === KeyName.Space))
    {
        event.preventDefault();
        focused.click();
        return true;
    }
    if (!isMoveKey(event.key) || !items.length)
    {
        return false;
    }
    event.preventDefault();
    items[targetIndex(event.key, items, items.indexOf(focused))].focus();
    return true;
}
