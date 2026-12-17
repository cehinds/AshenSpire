// The Studio menus' behaviour: opening, closing, keyboard walking and the command states.
// menuBuilder.js fills the menus from menuCommands.json; Wire() adds the menus' own listeners.
import menuTable from './menuCommands.json' with { type: 'json' };
import { StudioUi } from './studioState.js';
import { GetFilteredCards } from './cardGallery.js';
import { StudioText } from '../studioText.js';
import { GalleryKind } from '../workingContext.js';
import { IsTextEntry } from './shortcuts.js';
import { KeyName } from './kit/dom.js';
import { BindControls } from './kit/controlBinder.js';
import { FillConfigTemplate } from './kit/studioConfig.js';
import menuBindings from './menus.json' with { type: 'json' };

const MENU_SELECTOR = menuBindings.markup.menuSelector;
const MENU_PANEL_SELECTOR = menuBindings.selectors.panel;
const MENU_BUTTON_SELECTOR = menuBindings.selectors.button;
const FOCUSABLE_SELECTOR = menuBindings.selectors.focusable;
const CLOSING_ITEM_SELECTOR = menuBindings.selectors.closingItem;
const SUBMENU_BUTTON_SELECTOR = menuBindings.selectors.submenuButton;
const BUTTON_TAG = menuBindings.dom.buttonTag;
const BUTTON_TYPE = menuBindings.dom.buttonType;
const ARIA_EXPANDED = menuBindings.dom.ariaExpanded;
const ARIA_CONTROLS = menuBindings.dom.ariaControls;
const VERTICAL_KEYS = Object.freeze([
    KeyName.ArrowDown,
    KeyName.ArrowUp,
]);
const HORIZONTAL_KEYS = Object.freeze([
    KeyName.ArrowLeft,
    KeyName.ArrowRight,
]);
const PANEL_WALK_KEYS = Object.freeze([
    KeyName.ArrowDown,
    KeyName.ArrowUp,
    KeyName.Home,
    KeyName.End,
]);
const commandStates = menuTable.commandStates;

/** The menu markup every menu builder shares: the menu class, its selector and item role. */
export const MenuMarkup = Object.freeze({ ...menuBindings.markup });

function menuParts(menu)
{
    const button = menu.querySelector(MENU_BUTTON_SELECTOR);
    const panel = document.getElementById(button.getAttribute(ARIA_CONTROLS));
    return { button, panel };
}

function isMenubarMenu(menu)
{
    return menu.parentElement?.id === menuTable.menubarId;
}

function menubarHeadings()
{
    const selector = FillConfigTemplate(
        menuBindings.selectors.menubarHeadingTemplate,
        {
            menubarId: menuTable.menubarId,
            menuSelector: MENU_SELECTOR,
            buttonTag: BUTTON_TAG,
        },
    );
    return [...document.querySelectorAll(selector)];
}

// The heading after (ArrowRight) or before (ArrowLeft) `button`, wrapping around.
function neighbourHeading(button, key)
{
    const headings = menubarHeadings();
    const index = headings.indexOf(button);
    const step = key === KeyName.ArrowRight
        ? 1
        : headings.length - 1;
    return headings[(index + step) % headings.length];
}

function setMenuOpen(parts, open)
{
    parts.panel.hidden = !open;
    parts.button.setAttribute(ARIA_EXPANDED, String(open));
}

function closeAndFocusHeading(parts)
{
    setMenuOpen(parts, false);
    parts.button.focus();
}

function onHeadingKey(event, parts)
{
    if (VERTICAL_KEYS.includes(event.key))
    {
        event.preventDefault();
        if (parts.panel.hidden)
        {
            parts.open();
        }
        const nodes = parts.focusable();
        const target = event.key === KeyName.ArrowUp
            ? nodes.at(-1)
            : nodes[0];
        target?.focus();
    }
    if (HORIZONTAL_KEYS.includes(event.key) && isMenubarMenu(parts.menu))
    {
        event.preventDefault();
        const next = neighbourHeading(parts.button, event.key);
        CloseMenus();
        next?.focus();
    }
}

function walkTarget(nodes, key)
{
    if (key === KeyName.Home)
    {
        return nodes[0];
    }
    if (key === KeyName.End)
    {
        return nodes.at(-1);
    }
    const step = key === KeyName.ArrowUp
        ? -1
        : 1;
    const index = nodes.indexOf(document.activeElement);
    return nodes[(index + step + nodes.length) % nodes.length];
}

function stopKey(event)
{
    event.preventDefault();
    event.stopPropagation();
}

function onPanelKey(event, parts)
{
    if (event.target.closest(MENU_PANEL_SELECTOR) !== parts.panel)
    {
        return;
    }
    const menubarMenu = isMenubarMenu(parts.menu);
    if (event.key === KeyName.Escape)
    {
        stopKey(event);
        closeAndFocusHeading(parts);
    }
    else if (IsTextEntry(event.target))
    {
        return;
    }
    else if (event.key === KeyName.ArrowLeft && !menubarMenu)
    {
        stopKey(event);
        closeAndFocusHeading(parts);
    }
    else if (HORIZONTAL_KEYS.includes(event.key) && menubarMenu)
    {
        stopKey(event);
        neighbourHeading(parts.button, event.key)?.click();
    }
    else if (PANEL_WALK_KEYS.includes(event.key))
    {
        event.preventDefault();
        walkTarget(parts.focusable(), event.key)?.focus();
    }
}

// Picking an action closes the menu; the path field, Load and the auto-save toggle keep it open.
function onPanelClick(event)
{
    const pickedItem = event.target.closest(CLOSING_ITEM_SELECTOR);
    if (pickedItem && !event.target.closest(SUBMENU_BUTTON_SELECTOR))
    {
        CloseMenus();
    }
}

function wireMenu(menu)
{
    const parts = {
        menu,
        ...menuParts(menu),
    };
    parts.focusable = () =>
    {
        const nodes = [...parts.panel.querySelectorAll(FOCUSABLE_SELECTOR)];
        return nodes.filter(node => node.getClientRects().length);
    };
    parts.open = () =>
    {
        const opening = parts.panel.hidden;
        CloseMenus(menu);
        setMenuOpen(parts, opening);
        if (opening)
        {
            RefreshCommandStates();
            parts.focusable()[0]?.focus();
        }
    };
    const actions = {
        open: parts.open,
        headingKey: event => onHeadingKey(event, parts),
        panelClick: onPanelClick,
        panelKey: event => onPanelKey(event, parts),
    };
    BindControls(
        menuBindings.menuBindings,
        actions,
        { targets: parts },
    );
}

function closeMenusOutside(event)
{
    if (!event.target.closest(MENU_SELECTOR))
    {
        CloseMenus();
    }
}

function setDisabled(id, disabled)
{
    const button = document.getElementById(id);
    if (button && button.disabled !== disabled)
    {
        button.disabled = disabled;
    }
}

function quickRenameText(hasSelection)
{
    if (!hasSelection)
    {
        return StudioText(commandStates.nameAllKey);
    }
    const count = StudioUi.cardSelectionUi.selectedIds().length;
    return StudioText(commandStates.nameSelectedKey, { count });
}

function refreshQuickCommands(hasSelection)
{
    const quickBalance = document.getElementById(commandStates.quickBalanceId);
    if (quickBalance)
    {
        const tipKey = hasSelection
            ? commandStates.balanceSelectedTipKey
            : commandStates.balanceAllTipKey;
        quickBalance.title = StudioText(tipKey);
    }
    const quickRename = document.getElementById(commandStates.quickRenameId);
    if (quickRename)
    {
        quickRename.textContent = quickRenameText(hasSelection);
    }
}

function refreshRemoveAdded()
{
    const remove = document.getElementById(commandStates.removeAddedId);
    const toolbar = StudioUi.cardSelectionUi?.toolbar;
    const deleteAction = toolbar?.querySelector(commandStates.selectionDeleteSelector);
    if (remove && deleteAction?.disabled && !remove.disabled)
    {
        remove.disabled = true;
    }
}

function refreshRenameCurrent()
{
    const rename = document.getElementById(commandStates.renameCurrentId);
    if (!rename)
    {
        return;
    }
    const labelKey = StudioUi.activeGallery === GalleryKind.Items
        ? commandStates.renameItemKey
        : commandStates.renameCardKey;
    rename.textContent = StudioText(labelKey);
}

/** A menu item button; `id` may be null for an item no caller looks up. */
export function MenuItemButton(id, label)
{
    const button = document.createElement(BUTTON_TAG);
    if (id)
    {
        button.id = id;
    }
    button.type = BUTTON_TYPE;
    button.className = MenuMarkup.itemClass;
    button.setAttribute(MenuMarkup.roleAttribute, MenuMarkup.itemRole);
    button.textContent = label;
    return button;
}

/** Closes every menu panel except the one holding `except`. */
export function CloseMenus(except = null)
{
    document.querySelectorAll(MENU_SELECTOR).forEach(menu =>
    {
        if (menu === except || (except && menu.contains(except)))
        {
            return;
        }
        setMenuOpen(menuParts(menu), false);
    });
}

/** Whether any menu panel is open, for Escape. */
export function AnyMenuOpen()
{
    return [...document.querySelectorAll(MENU_PANEL_SELECTOR)].some(panel => !panel.hidden);
}

/** Enables the selection commands and relabels the ones that follow the gallery. */
export function RefreshCommandStates()
{
    const cardsGallery = StudioUi.activeGallery === GalleryKind.Cards;
    const hasSelection = cardsGallery && Boolean(StudioUi.cardSelectionUi?.selectedIds().length);
    for (const id of commandStates.selectionCommandIds)
    {
        setDisabled(id, !hasSelection);
    }
    setDisabled(commandStates.selectVisibleId, !cardsGallery || !GetFilteredCards().length);
    refreshQuickCommands(hasSelection);
    refreshRemoveAdded();
    refreshRenameCurrent();
}

/** Opens, closes and walks every menu, and closes them on a click or focus outside. */
export function Wire()
{
    document.querySelectorAll(MENU_SELECTOR).forEach(wireMenu);
    BindControls(menuBindings.pageBindings, { closeOutside: closeMenusOutside });
}
