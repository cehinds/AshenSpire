// The workspace's one menu: placed inside the frame, flipped and clamped at its edges, closed
// by an outside click or Escape. An entry with no action is shown disabled, never faked.
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, KeyName } from '../../kit/dom.js';
import { El, Pixels } from './el.js';
import { FoldMenuHeads } from './fold.js';
import { MenuKey } from './menuKeys.js';
import { EntryTip, KitFrame, KitZoom } from './kitHost.js';
import { WorkspaceToast } from './toast.js';

const { menu, tags, textKeys } = kit;
const { classes } = menu;
const state = {
    openMenu: null,
    openAnchor: null,
    dismissInstalled: false,
};

/** The anchor of the open menu, or null when none is open. */
export function OpenMenuAnchor()
{
    return state.openAnchor;
}

// An anchor the page redrew while its menu was open has a twin with the same focus key.
function liveAnchor(anchor)
{
    if (!anchor || anchor.isConnected)
    {
        return anchor;
    }
    const key = anchor.dataset[menu.focusKeyDataKey];
    return [...document.querySelectorAll(menu.focusKeySelector)]
        .find((twin) => twin.dataset[menu.focusKeyDataKey] === key) ?? null;
}

/** Puts the focus on the control (or on its twin, when the page redrew it) once things settle. */
export function ReturnFocusTo(anchor)
{
    liveAnchor(anchor)?.focus?.();
    requestAnimationFrame(() =>
    {
        if (document.activeElement === document.body)
        {
            liveAnchor(anchor)?.focus?.();
        }
    });
}

/** Marks a menu button so the focus finds its way back to it when a redraw replaces it. */
export function MarkFocusKey(button, key)
{
    button.dataset[menu.focusKeyDataKey] = key;
    return button;
}

/** Closes the open menu and clears its anchor's open state; focus in the menu goes back to it. */
export function CloseMenu()
{
    if (!state.openMenu)
    {
        return;
    }
    const anchor = state.openAnchor;
    const hadFocus = state.openMenu.contains(document.activeElement);
    anchor?.classList.remove(classes.open);
    state.openMenu.remove();
    state.openMenu = null;
    state.openAnchor = null;
    if (hadFocus)
    {
        ReturnFocusTo(anchor);
    }
}

/** Marks the anchor as the open menu's owner, so a second click on it closes the menu. */
export function AnchorMenu(anchor)
{
    state.openAnchor = anchor;
    anchor.classList.add(classes.open);
}

/** Where a menu goes, in frame pixels: under the anchor, or above it when there is no room. */
export function MenuPosition({ anchorBox, hostBox, zoom, menuSize, alignRight })
{
    const below = (anchorBox.bottom - hostBox.top) / zoom + menu.gapPx;
    const roomBelow = hostBox.height / zoom - below;
    const above = (anchorBox.top - hostBox.top) / zoom - menuSize.height - menu.gapPx;
    const preferred = roomBelow < menuSize.height
        ? above
        : below;
    const bottomLimit = hostBox.height / zoom - menuSize.height - menu.edgePx;
    const top = Math.max(menu.edgePx, Math.min(preferred, bottomLimit));
    const left = alignRight
        ? (anchorBox.right - hostBox.left) / zoom - menuSize.width
        : (anchorBox.left - hostBox.left) / zoom;
    const rightLimit = hostBox.width / zoom - menuSize.width - menu.edgePx;
    return {
        top,
        left: Math.max(menu.edgePx, Math.min(left, rightLimit)),
    };
}

function installDismiss()
{
    if (state.dismissInstalled)
    {
        return;
    }
    state.dismissInstalled = true;
    document.addEventListener(DomEvent.Click, event =>
    {
        const insideMenu = state.openMenu?.contains(event.target);
        if (state.openMenu && !insideMenu && !event.target.closest(menu.anchorSelector))
        {
            CloseMenu();
        }
    });
    document.addEventListener(DomEvent.KeyDown, event =>
    {
        if (state.openMenu && MenuKey(event, state.openMenu, CloseMenu))
        {
            return;
        }
        if (event.key === KeyName.Escape)
        {
            CloseMenu();
        }
    });
}

// The part of the frame on screen: a frame taller than the window is cut at the window's edge.
function visibleBox(frame)
{
    const box = frame.getBoundingClientRect();
    const onScreen = (globalThis.innerHeight ?? Number.POSITIVE_INFINITY) - box.top;
    return {
        top: box.top,
        left: box.left,
        width: box.width,
        height: Math.min(box.height, onScreen),
    };
}

// A menu taller than the frame scrolls inside it instead of running off the screen.
function limitHeight(menuNode, host)
{
    const room = host.height / KitZoom() - 2 * menu.edgePx;
    menuNode.style.maxHeight = Pixels(room);
    Object.entries(menu.scrollStyle).forEach(([property, value]) =>
    {
        menuNode.style.setProperty(property, value);
    });
}

/** Puts the menu in the frame next to the anchor and makes it the open menu. */
export function PlaceMenu(menuNode, anchor, alignRight)
{
    const frame = KitFrame();
    installDismiss();
    frame.append(menuNode);
    const host = visibleBox(frame);
    limitHeight(menuNode, host);
    const position = MenuPosition({
        anchorBox: anchor.getBoundingClientRect(),
        hostBox: host,
        zoom: KitZoom(),
        menuSize: {
            width: menuNode.offsetWidth,
            height: menuNode.offsetHeight,
        },
        alignRight,
    });
    menuNode.style.top = Pixels(position.top);
    menuNode.style.left = Pixels(position.left);
    state.openMenu = menuNode;
}

function markUnavailable(item, reason)
{
    item.title = reason;
    item.setAttribute(menu.disabledAttribute, menu.disabledValue);
    Object.assign(item.style, menu.disabledStyle);
}

function buildRemoveButton(entry)
{
    const remove = El(tags.button, classes.remove, menu.removeGlyph);
    remove.title = StudioText(textKeys.deleteTip, { label: entry.label });
    remove.addEventListener(DomEvent.Click, event =>
    {
        event.stopPropagation();
        CloseMenu();
        entry.remove();
    });
    return remove;
}

function buildItem(entry)
{
    const dangerClass = entry.danger
        ? ` ${classes.danger}`
        : '';
    const item = El(tags.div, classes.item + dangerClass);
    item.setAttribute(menu.roleAttribute, menu.itemRole);
    item.tabIndex = Number(menu.itemTabIndex);
    const tip = EntryTip(entry);
    if (tip)
    {
        item.title = tip;
    }
    item.append(El(tags.span, classes.icon, entry.icon || ''), El(tags.span, '', entry.label));
    if (entry.hint)
    {
        item.append(El(tags.span, classes.hint, entry.hint));
    }
    if (entry.remove)
    {
        item.append(buildRemoveButton(entry));
    }
    return item;
}

// An entry with no action, or one that says why it cannot run now, is greyed and its click
// shows that reason in a toast instead of doing nothing.
function unavailableReason(entry)
{
    if (entry.unavailable)
    {
        return entry.unavailable;
    }
    return entry.run
        ? null
        : StudioText(textKeys.notWired);
}

function bindItem(item, entry)
{
    const reason = unavailableReason(entry);
    if (reason)
    {
        markUnavailable(item, reason);
    }
    item.addEventListener(DomEvent.Click, event =>
    {
        event.stopPropagation();
        if (reason)
        {
            WorkspaceToast(`${entry.label}: ${reason}`, null);
            return;
        }
        CloseMenu();
        entry.run();
    });
}

function buildEntry(entry)
{
    if (entry === menu.separatorEntry)
    {
        return El(tags.hr);
    }
    if (entry.head)
    {
        return El(tags.div, classes.head, entry.head);
    }
    const item = buildItem(entry);
    bindItem(item, entry);
    return item;
}

/** Opens a menu of entries ({ label, icon, hint, tip, danger, run, remove }, "-" or { head }). */
export function ShowMenu(anchor, items, alignRight)
{
    CloseMenu();
    const menuNode = El(tags.div, classes.menu);
    menuNode.append(...items.map(buildEntry));
    const label = anchor.getAttribute(menu.ariaLabelAttribute);
    FoldMenuHeads(menuNode, anchor.id || label || anchor.textContent);
    PlaceMenu(menuNode, anchor, alignRight);
}

/** Makes a button open (and close) a menu; items may be a function that builds them. */
export function BindMenu(button, items, alignRight)
{
    button.dataset[menu.anchorDataKey] = menu.anchorDataValue;
    button.addEventListener(DomEvent.Click, event =>
    {
        event.stopPropagation();
        if (state.openAnchor === button)
        {
            CloseMenu();
            return;
        }
        const entries = typeof items === 'function'
            ? items()
            : items;
        ShowMenu(button, entries, alignRight);
        AnchorMenu(button);
    });
}

/** A checkbox row for a popover: label, tri-state checked (null = mixed), optional extra node. */
export function CheckRow(label, checked, onChange, extra, tip)
{
    const row = El(tags.label, classes.item);
    row.tabIndex = Number(menu.itemTabIndex);
    if (tip)
    {
        row.title = tip;
    }
    const box = El(tags.input);
    box.type = menu.checkboxType;
    box.checked = checked === true;
    box.indeterminate = checked === null;
    box.addEventListener(DomEvent.Change, () => onChange(box.checked));
    row.append(box, El(tags.span, '', label));
    if (extra)
    {
        row.append(extra);
    }
    return row;
}
