// The keyboard for an open menu: Arrow keys and Home/End move between its entries, Enter and
// Space pick the focused one, and a menu opened from the keyboard starts on its first entry.
import kit from '../config/kit.json' with { type: 'json' };
import { DomEvent, KeyName } from '../../kit/dom.js';

const { menu, menuKeys } = kit;
const FIRST_ENTRY = 0;
const STEP = 1;
const NOT_FOUND = -1;
const PICK_KEYS = new Set([KeyName.Enter, KeyName.Space]);

function entriesOf(menuNode)
{
    return [...menuNode.querySelectorAll(menuKeys.entrySelector)]
        .filter((entry) => !entry.closest(menuKeys.hiddenSelector));
}

function focusTargetOf(entry)
{
    return entry.querySelector(menuKeys.controlSelector) ?? entry;
}

function currentEntry(entries)
{
    const focused = document.activeElement;
    return entries.findIndex((entry) => entry === focused || entry.contains(focused));
}

function targetIndex(key, from, count)
{
    if (key === KeyName.Home)
    {
        return FIRST_ENTRY;
    }
    if (key === KeyName.End)
    {
        return count - STEP;
    }
    const delta = key === KeyName.ArrowDown
        ? STEP
        : -STEP;
    return from === NOT_FOUND
        ? FIRST_ENTRY
        : (from + delta + count) % count;
}

// A plain entry picks on Enter or Space; a checkbox row toggles on Enter (Space already does).
function pickFocused(entries, event)
{
    const focused = document.activeElement;
    const isEntry = entries.includes(focused);
    const isCheckbox = focused?.type === menu.checkboxType;
    if (isEntry || (isCheckbox && event.key === KeyName.Enter))
    {
        event.preventDefault();
        focused.click();
    }
}

function onMenuKey(menuNode, event)
{
    const entries = entriesOf(menuNode);
    if (entries.length === FIRST_ENTRY)
    {
        return;
    }
    if (menuKeys.moveKeys.includes(event.key))
    {
        event.preventDefault();
        const index = targetIndex(event.key, currentEntry(entries), entries.length);
        focusTargetOf(entries[index]).focus();
        return;
    }
    if (PICK_KEYS.has(event.key))
    {
        pickFocused(entries, event);
    }
}

// Tabbing out of the menu to another control closes it; a click inside never does.
function leaveOnFocusOut(menuNode, event, onLeave)
{
    const next = event.relatedTarget;
    if (next && !menuNode.contains(next))
    {
        onLeave();
    }
}

function isKeyboardOpened(anchor)
{
    try
    {
        return anchor.matches(menuKeys.keyboardFocusSelector);
    }
    catch
    {
        return false;
    }
}

/** Gives each entry its role and, unless it holds a control, a place in the arrow-key order. */
export function MarkMenuEntries(menuNode)
{
    entriesOf(menuNode).forEach((entry) =>
    {
        if (!entry.querySelector(menuKeys.controlSelector))
        {
            entry.tabIndex = menuKeys.tabIndex;
        }
        entry.setAttribute(menuKeys.roleAttribute, menuKeys.entryRole);
    });
}

/** The position of the entry that holds the focus, or -1; read before a menu is refilled. */
export function FocusedEntryIndex(menuNode)
{
    return currentEntry(entriesOf(menuNode));
}

/** Puts the focus on the entry at the position (the last one when the menu got shorter). */
export function FocusEntryAt(menuNode, index)
{
    const entries = entriesOf(menuNode);
    if (index === NOT_FOUND || entries.length === FIRST_ENTRY)
    {
        return;
    }
    focusTargetOf(entries[Math.min(index, entries.length - STEP)]).focus();
}

/** Makes the menu's entries reachable by arrow keys; a menu opened by key starts on the first. */
export function EnableMenuKeys(menuNode, anchor, onLeave)
{
    MarkMenuEntries(menuNode);
    menuNode.addEventListener(DomEvent.KeyDown, (event) => onMenuKey(menuNode, event));
    menuNode.addEventListener(
        menuKeys.focusOutEvent,
        (event) => leaveOnFocusOut(menuNode, event, onLeave),
    );
    if (isKeyboardOpened(anchor))
    {
        FocusEntryAt(menuNode, FIRST_ENTRY);
    }
}

/** True when the focus is inside the node, so closing it should give the focus back. */
export function HoldsFocus(node)
{
    const focused = document.activeElement;
    return Boolean(focused) && node.contains(focused);
}
