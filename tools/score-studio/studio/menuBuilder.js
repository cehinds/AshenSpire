// Fills the Studio menu bar from menuCommands.json: commands, moved page buttons, headings, links.
// Each command names an action here; the action reads its ids from its own table entry.
import menuTable from './menuCommands.json' with { type: 'json' };
import { ExportGameContent } from './gameContentExport.js';
import { state, StudioUi } from './studioState.js';
import { RefreshDirtyStatus } from './history.js';
import {
    CloseMenus,
    MenuItemButton,
    MenuMarkup,
} from './menus.js';
import { BuildGalleryControls } from './galleryControls.js';
import { StudioText } from '../studioText.js';
import { GalleryKind } from '../workingContext.js';
import { StudioSaveResult } from '../studioSave.js';
import { isLocalServer } from './studioEnv.js';
import { SetCustomizationView } from './views.js';
import { SetFiltersOpen } from './filterPanel.js';
import { DomEvent, KeyName } from './kit/dom.js';
import { DomSelectors, FillConfigTemplate } from './kit/studioConfig.js';
import { Toast } from './toast.js';
import { InitDesktopPanel } from '../desktopPanel.js';

const GROUP_LABEL_CLASS = 'studio-menu-group-label';
const MOVED_BUTTON_CLASSES = Object.freeze([
    's-btn-primary',
    's-btn-icon',
]);
const LINK_TARGET = '_blank';
const LINK_REL = 'noopener noreferrer';
const ARIA_KEY_SHORTCUTS = 'aria-keyshortcuts';
const ElementTag = Object.freeze({
    div: 'div',
    label: 'label',
    link: 'a',
});
const ACTIVATE_KEYS = Object.freeze([
    KeyName.Enter,
    KeyName.Space,
]);
const TEMPLATES_SAVED_RESULTS = Object.freeze([
    StudioSaveResult.Saved,
    StudioSaveResult.Unchanged,
]);

function tabButton(tab)
{
    return document.querySelector(FillConfigTemplate(DomSelectors.workspaceTab, { tab }));
}

function clickById(id)
{
    document.getElementById(id)?.click();
}

function isItemsGallery()
{
    return StudioUi.activeGallery === GalleryKind.Items;
}

// The docked pane lives in the gallery panel; show it first when Sandbox or Effects is active.
function renameCurrent(entry)
{
    tabButton(StudioUi.activeGallery)?.click();
    if (isItemsGallery())
    {
        StudioUi.cardEditorDockUi.editItem(state.selectedItemKey);
    }
    else
    {
        StudioUi.cardEditorDockUi.edit(state.selectedCardId);
    }
    const inputId = isItemsGallery()
        ? entry.itemInputId
        : entry.cardInputId;
    const input = document.getElementById(inputId);
    input.focus();
    input.select();
}

function markTemplatesSaved(outcome, sentTemplates)
{
    if (!TEMPLATES_SAVED_RESULTS.includes(outcome?.result))
    {
        return;
    }
    StudioUi.cardTemplatesUi?.markSaved(sentTemplates);
    RefreshDirtyStatus();
}

const MenuActions = Object.freeze({
    studioSave: entry =>
    {
        // Focus goes back to the File heading, as Escape and the other menu commands do.
        CloseMenus();
        document.getElementById(entry.focusId).focus();
        SaveStudioFiles();
    },
    selection: entry => StudioUi.cardSelectionUi?.[entry.method](),
    studioUi: entry => StudioUi[entry.ui]?.[entry.method](),
    // The earlier name, kept so entries written for it still run.
    projectUi: entry => StudioUi.projectUi?.[entry.method](),
    clickEach: entry =>
    {
        for (const id of entry.clickIds)
        {
            document.getElementById(id).click();
        }
    },
    clickThenFocus: entry =>
    {
        document.getElementById(entry.clickId).click();
        document.getElementById(entry.focusId).focus();
    },
    renameCurrent,
    showTab: entry => tabButton(entry.tab).click(),
    customizationView: entry => SetCustomizationView(entry.view),
    dock: () => StudioUi.cardEditorDockUi?.setDocked(true),
    undock: () =>
    {
        StudioUi.cardEditorDockUi?.setDocked(false);
        StudioUi.cardEditorDockUi?.open?.();
    },
    click: entry => clickById(entry.clickId),
    cardSize: entry =>
    {
        SetFiltersOpen(true);
        document.getElementById(entry.focusId).focus();
    },
    cardTemplates: () => StudioUi.cardTemplatesUi?.openManager(),
    deckLists: entry =>
    {
        SetCustomizationView(entry.view);
        const deckPanel = StudioUi.deckListPanelUi?.element;
        deckPanel?.querySelector(entry.focusSelector)?.focus();
    },
});

function commandLabel(entry)
{
    const key = entry.webLabelKey && !isLocalServer
        ? entry.webLabelKey
        : entry.labelKey;
    return StudioText(key);
}

function addCommand(panel, entry)
{
    const button = MenuItemButton(entry.id, commandLabel(entry));
    button.addEventListener(DomEvent.Click, () => MenuActions[entry.action](entry));
    panel.append(button);
    if (entry.ariaKeyShortcuts)
    {
        button.setAttribute(ARIA_KEY_SHORTCUTS, entry.ariaKeyShortcuts);
    }
}

function movedNode(entry)
{
    if (!entry.selector)
    {
        return document.getElementById(entry.id);
    }
    const node = document.querySelector(entry.selector);
    if (node)
    {
        node.id ||= entry.fallbackId;
    }
    return node;
}

function moveIntoMenu(panel, entry)
{
    const node = movedNode(entry);
    if (!node)
    {
        return;
    }
    node.classList.add(MenuMarkup.itemClass);
    node.classList.remove(...MOVED_BUTTON_CLASSES);
    node.setAttribute(MenuMarkup.roleAttribute, MenuMarkup.itemRole);
    node.textContent = StudioText(entry.labelKey);
    panel.append(node);
}

function moveLabelIntoMenu(panel, entry)
{
    const input = document.getElementById(entry.inputId);
    const label = input?.closest(ElementTag.label);
    if (!label)
    {
        return;
    }
    label.classList.add(MenuMarkup.itemClass);
    label.tabIndex = 0;
    label.setAttribute(MenuMarkup.roleAttribute, MenuMarkup.itemRole);
    panel.append(label);
    label.addEventListener(DomEvent.KeyDown, event =>
    {
        if (!ACTIVATE_KEYS.includes(event.key))
        {
            return;
        }
        event.preventDefault();
        input.click();
        CloseMenus();
    });
}

function addSeparator(panel)
{
    const rule = document.createElement(ElementTag.div);
    rule.className = menuTable.separator.className;
    rule.setAttribute(MenuMarkup.roleAttribute, menuTable.separator.role);
    panel.append(rule);
}

function addGroupLabel(panel, entry)
{
    const heading = document.createElement(ElementTag.div);
    heading.className = GROUP_LABEL_CLASS;
    heading.textContent = StudioText(entry.labelKey);
    panel.append(heading);
}

function moveSubmenu(panel, entry)
{
    const button = document.getElementById(entry.buttonId);
    const submenu = button?.closest(MenuMarkup.menuSelector);
    if (!submenu)
    {
        return;
    }
    panel.append(submenu);
    if (entry.labelKey)
    {
        button.textContent = StudioText(entry.labelKey);
    }
    button.classList.add(MenuMarkup.itemClass);
    button.classList.remove(...(entry.removeClasses || []));
}

function addLink(panel, entry)
{
    const link = document.createElement(ElementTag.link);
    link.id = entry.id;
    link.className = MenuMarkup.itemClass;
    link.setAttribute(MenuMarkup.roleAttribute, MenuMarkup.itemRole);
    link.textContent = StudioText(entry.labelKey);
    link.href = entry.href;
    link.target = LINK_TARGET;
    link.rel = LINK_REL;
    panel.append(link);
}

const EntryBuilders = Object.freeze({
    command: addCommand,
    move: moveIntoMenu,
    moveLabel: moveLabelIntoMenu,
    group: addGroupLabel,
    separator: addSeparator,
    submenu: moveSubmenu,
    link: addLink,
});

// Only the desktop app calls this: InitDesktopPanel adds nothing without its bridge.
function addDesktopEntry({ group: groupText, id, text, run })
{
    const panel = document.getElementById(menuTable.desktopPanel.panelId);
    const heading = document.createElement(ElementTag.div);
    heading.className = GROUP_LABEL_CLASS;
    heading.textContent = groupText;
    const button = MenuItemButton(id, text);
    button.addEventListener(DomEvent.Click, run);
    panel.append(heading, button);
}

function buildMenu(menu)
{
    const panel = document.getElementById(menu.panelId);
    for (const entry of menu.entries)
    {
        EntryBuilders[entry.kind](panel, entry);
    }
}

/** Writes the game's Studio files. When the Save lands, the templates it sent become saved. */
export function SaveGameFiles()
{
    const sentTemplates = StudioUi.cardTemplatesUi?.workingCopy();
    const saving = StudioUi.studioSaveUi?.save();
    return saving?.then(async outcome =>
    {
        markTemplatesSaved(outcome, sentTemplates);
        await ExportGameContent();
        return outcome;
    });
}

/** File > Save and Ctrl+S: the open project's Save; refused until the project has opened. */
export function SaveStudioFiles()
{
    const session = StudioUi.projectSession;
    if (!session)
    {
        Toast(StudioText(menuTable.notReadyTextKey));
        return null;
    }
    return session.Save();
}

/** Fills the menu bar, then the gallery controls, then hides the old toolbar the menus replace. */
export function BuildStudioMenubar()
{
    for (const menu of menuTable.menus)
    {
        buildMenu(menu);
    }
    InitDesktopPanel(
        {
            toast: Toast,
            addMenuEntry: addDesktopEntry,
        },
    );
    BuildGalleryControls();
    document.querySelector(menuTable.hiddenToolbarSelector).hidden = true;
}
