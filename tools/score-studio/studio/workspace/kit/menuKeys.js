// The open menu's keyboard: Arrow keys, Home and End move between its visible entries, Enter or
// Space runs the focused one. Tab closes an action menu; a popover with form controls keeps Tab
// for its controls and closes once focus leaves it.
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
    return [...menuNode.querySelectorAll(AvailableSelector)]
        .filter((item) => !item.closest(menu.hiddenSelector));
}

function closeWhenFocusLeaves(menuNode, close)
{
    setTimeout(() =>
    {
        if (!menuNode.contains(document.activeElement))
        {
            close();
        }
    });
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

// Home and End move the caret in a picker's search box; they are not menu navigation there.
function isTextEditingKey(event)
{
    const caretKey = event.key === KeyName.Home || event.key === KeyName.End;
    const target = event.target;
    const inField = target?.matches?.(menu.formControlSelector);
    return caretKey && Boolean(target?.isContentEditable || inField);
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
        if (menuNode.querySelector(menu.formControlSelector))
        {
            closeWhenFocusLeaves(menuNode, close);
            return false;
        }
        close();
        return true;
    }
    if (isTextEditingKey(event))
    {
        return false;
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
