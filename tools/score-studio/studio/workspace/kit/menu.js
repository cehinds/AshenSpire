// The workspace's one menu: placed under its anchor inside the frame, never over it, closed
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

// The room under the anchor, in frame pixels, down to the frame's bottom edge.
function roomBelowAnchor({ anchorBox, hostBox, zoom })
{
    const anchorBottom = (anchorBox.bottom - hostBox.top) / zoom;
    return hostBox.height / zoom - anchorBottom - menu.gapPx - menu.edgePx;
}

// The room above the anchor, in frame pixels, up to the frame's top edge.
function roomAboveAnchor({ anchorBox, hostBox, zoom })
{
    const anchorTop = (anchorBox.top - hostBox.top) / zoom;
    return anchorTop - menu.gapPx - menu.edgePx;
}

// Under the anchor and scrolling when short of room; wholly above it only when below is cramped.
function verticalPlace(input)
{
    const { anchorBox, hostBox, zoom, menuSize } = input;
    const roomBelow = roomBelowAnchor(input);
    const roomAbove = roomAboveAnchor(input);
    const below = (anchorBox.bottom - hostBox.top) / zoom + menu.gapPx;
    const flips = roomBelow < menu.minRoomBelowPx && roomAbove > roomBelow;
    if (!flips)
    {
        return {
            top: below,
            maxHeight: Math.min(menuSize.height, Math.max(roomBelow, 0)),
        };
    }
    const height = Math.min(menuSize.height, roomAbove);
    return {
        top: (anchorBox.top - hostBox.top) / zoom - menu.gapPx - height,
        maxHeight: height,
    };
}

// Left edge on the anchor's; right-aligned to it when that would run off the frame.
function horizontalPlace({ anchorBox, hostBox, zoom, menuSize })
{
    const rightLimit = hostBox.width / zoom - menuSize.width - menu.edgePx;
    const anchorLeft = (anchorBox.left - hostBox.left) / zoom;
    const anchorRight = (anchorBox.right - hostBox.left) / zoom;
    const left = anchorLeft > rightLimit
        ? anchorRight - menuSize.width
        : anchorLeft;
    return Math.max(menu.edgePx, Math.min(left, rightLimit));
}

/** Where a menu goes, in frame pixels: under its anchor, never over it; { top, left, maxHeight }. */
export function MenuPosition(input)
{
    return {
        ...verticalPlace(input),
        left: horizontalPlace(input),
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

function applyScroll(menuNode)
{
    Object.entries(menu.scrollStyle).forEach(([property, value]) =>
    {
        menuNode.style.setProperty(property, value);
    });
}

/** Puts the menu in the frame under the anchor and makes it the open menu. */
export function PlaceMenu(menuNode, anchor)
{
    const frame = KitFrame();
    installDismiss();
    menuNode.style.maxHeight = menu.naturalHeight;
    frame.append(menuNode);
    const position = MenuPosition({
        anchorBox: anchor.getBoundingClientRect(),
        hostBox: visibleBox(frame),
        zoom: KitZoom(),
        menuSize: {
            width: menuNode.offsetWidth,
            height: menuNode.offsetHeight,
        },
    });
    applyScroll(menuNode);
    menuNode.style.maxHeight = Pixels(position.maxHeight);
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
export function ShowMenu(anchor, items)
{
    CloseMenu();
    const menuNode = El(tags.div, classes.menu);
    menuNode.append(...items.map(buildEntry));
    const label = anchor.getAttribute(menu.ariaLabelAttribute);
    FoldMenuHeads(menuNode, anchor.id || label || anchor.textContent);
    PlaceMenu(menuNode, anchor);
}

/** Makes a button open (and close) a menu; items may be a function that builds them. */
export function BindMenu(button, items)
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
        ShowMenu(button, entries);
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
