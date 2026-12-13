// Fills the Studio menu bar from menuCommands.json: commands, moved page buttons, headings, links.
// Each command names an action here; the action reads its ids from its own table entry.
import menuTable from './menuCommands.json' with { type: 'json' };
import { MarkHideWhenDock } from './menuHideWhenDock.js';
import { ExportGameContent } from './gameContentExport.js';
import { state, StudioUi } from './studioState.js';
import { RefreshDirtyStatus } from './history.js';
import {
    CloseMenus,
    MenuItemButton,
    MenuMarkup,
    RefreshCommandStates,
} from './menus.js';
import { BuildGalleryControls } from './galleryControls.js';
import { StudioText } from '../studioText.js';
import { GalleryKind } from '../workingContext.js';
import { StudioSaveResult } from '../studioSave.js';
import { isLocalServer } from './studioEnv.js';
import { SetCustomizationView } from './views.js';
import { SetFiltersOpen } from './filterPanel.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    KeyName,
} from './kit/dom.js';
import { DomSelectors, FillConfigTemplate } from './kit/studioConfig.js';
import { PanelSession } from './workspace/instances/storage.js';
import review from './workspace/review/review.json' with { type: 'json' };
import { Toast } from './toast.js';
import { GameWriters, RunGameWrite } from './projectWriteGuard.js';
import {
    CreateDesktopAdapter,
    FindDesktopBridge,
    SupportsNativeMenu,
} from '../desktopBridge.js';
import { CreateDesktopActions } from '../desktopCommands.js';
import { ConnectNativeMenu } from '../nativeMenuLink.js';
import { CreateWebUpdateAdapter, LoadPageVersion } from '../studioVersion.js';
import { WatchDocumentTitle } from '../documentTitle.js';
import { SharedIconRailController } from './workspace/inspector/designIconRailController.js';
import { RevealRulesPane } from './workspace/menus/rulesPaneReveal.js';
import { SaveDirtyOverlayRules } from './workspace/inspector/designOverlayActions.js';
import { SaveDirtyContentEditor } from '../contentEditor/contentEditor.js';

const GROUP_LABEL_CLASS = 'studio-menu-group-label';
const MOVED_BUTTON_CLASSES = Object.freeze([
    's-btn-primary',
    's-btn-icon',
]);
const LINK_TARGET = '_blank';
const LINK_REL = 'noopener noreferrer';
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
    // The inspector header holds the name field of whatever is selected; it draws just after.
    requestAnimationFrame(() =>
    {
        const input = document.querySelector(entry.nameInputSelector);
        input?.focus();
        input?.select();
    });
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

// Shows page nodes in a dialog's slot, then returns each to its place when the dialog closes.
function hostInDialog(entry)
{
    const dialog = document.getElementById(entry.dialogId);
    const slot = document.getElementById(entry.slotId);
    const homes = entry.moveIds
        .map(id => document.getElementById(id))
        .filter(Boolean)
        .map(node => ({
            node,
            parent: node.parentNode,
            next: node.nextSibling,
        }));
    CloseMenus();
    homes.forEach(home => slot.append(home.node));
    dialog.addEventListener(DomEvent.Close, () =>
    {
        homes.forEach(home => home.parent.insertBefore(home.node, home.next));
    }, { once: true });
    dialog.showModal();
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
    hostInDialog,
    showTab: entry => tabButton(entry.tab).click(),
    customizationView: entry => SetCustomizationView(entry.view),
    // A customize view when the pane has it, else the older workspace tab.
    viewOrTab: entry =>
    {
        if (StudioUi.cardEditorDockUi?.hasView?.(entry.view))
        {
            SetCustomizationView(entry.view);
            return;
        }
        tabButton(entry.tab).click();
    },
    revealRules: RevealRulesPane,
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
    defaultDeckRules: () => StudioUi.deckListPanelUi?.openDefaultRules(),
    deckLists: entry =>
    {
        SetCustomizationView(entry.view);
        const deckPanel = StudioUi.deckListPanelUi?.element;
        deckPanel?.querySelector(entry.focusSelector)?.focus();
    },
});

// The desktop app's actions (and Advanced settings) join the menu actions in BuildStudioMenubar.
let desktopActions = {};
const nativeCommands = menuTable.nativeCommands;

function actionFor(entry)
{
    return MenuActions[entry.action] ?? desktopActions[entry.action];
}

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
    button.addEventListener(DomEvent.Click, () => actionFor(entry)(entry));
    panel.append(button);
    if (entry.ariaKeyShortcuts)
    {
        button.setAttribute(DomAttr.ariaKeyShortcuts, entry.ariaKeyShortcuts);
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
    node.setAttribute(DomAttr.role, MenuMarkup.itemRole);
    node.textContent = StudioText(entry.labelKey);
    panel.append(node);
}

function moveLabelIntoMenu(panel, entry)
{
    const input = document.getElementById(entry.inputId);
    const label = input?.closest(DomTag.Label);
    if (!label)
    {
        return;
    }
    label.classList.add(MenuMarkup.itemClass);
    label.tabIndex = 0;
    label.setAttribute(DomAttr.role, MenuMarkup.itemRole);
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
    const rule = document.createElement(DomTag.Div);
    rule.className = menuTable.separator.className;
    rule.setAttribute(DomAttr.role, menuTable.separator.role);
    panel.append(rule);
}

// A submenu with its own entries (Git and Test under Tools); menus.js wires it like any menu.
function addNestedMenu(panel, entry)
{
    const markup = menuTable.nestedMenu;
    const wrapper = document.createElement(DomTag.Div);
    wrapper.className = MenuMarkup.menuClass;
    const button = MenuItemButton(entry.id, StudioText(entry.labelKey));
    button.setAttribute(DomAttr.ariaHasPopup, markup.popupValue);
    button.setAttribute(DomAttr.ariaExpanded, markup.expandedValue);
    button.setAttribute(DomAttr.ariaControls, entry.panelId);
    const nested = document.createElement(DomTag.Div);
    nested.id = entry.panelId;
    nested.className = markup.panelClass;
    nested.setAttribute(DomAttr.role, markup.panelRole);
    nested.hidden = true;
    wrapper.append(button, nested);
    panel.append(wrapper);
    fillPanel(nested, entry.entries);
}

function addGroupLabel(panel, entry)
{
    const heading = document.createElement(DomTag.Div);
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
    const link = document.createElement(DomTag.Anchor);
    link.id = entry.id;
    link.className = MenuMarkup.itemClass;
    link.setAttribute(DomAttr.role, MenuMarkup.itemRole);
    link.textContent = StudioText(entry.labelKey);
    link.href = entry.href;
    link.target = LINK_TARGET;
    link.rel = LINK_REL;
    panel.append(link);
}

// The Help menu's version line: filled in once the page knows its version.
let versionLine = null;

function addInfo(panel, entry)
{
    versionLine = MenuItemButton(entry.id, StudioText(entry.unknownKey));
    versionLine.disabled = true;
    versionLine.dataset.labelKey = entry.labelKey;
    panel.append(versionLine);
}

function showVersion(version)
{
    if (versionLine && version)
    {
        versionLine.textContent = StudioText(versionLine.dataset.labelKey, { version });
    }
}

// An empty hidden container that another module fills (the dock workspace's Panes list).
function addHost(panel, entry)
{
    const host = document.createElement(DomTag.Div);
    host.setAttribute(entry.hostAttribute, '');
    host.hidden = true;
    panel.append(host);
}

const EntryBuilders = Object.freeze({
    host: addHost,
    info: addInfo,
    menu: addNestedMenu,
    command: addCommand,
    move: moveIntoMenu,
    moveLabel: moveLabelIntoMenu,
    group: addGroupLabel,
    separator: addSeparator,
    submenu: moveSubmenu,
    link: addLink,
});

// desktopOnly menus and entries belong to the desktop app's native menu; an entry that needs
// the bridge shows only where the bridge exists.
let hasBridge = false;

function isInPageEntry(entry)
{
    const needsBridge = entry.requires === nativeCommands.bridgeRequirement;
    return !entry.desktopOnly && (hasBridge || !needsBridge);
}

function fillPanel(panel, entries)
{
    for (const entry of entries.filter(isInPageEntry))
    {
        EntryBuilders[entry.kind](panel, entry);
        MarkHideWhenDock(panel, entry, menuTable.hideWhenDockAttribute);
    }
}

function buildMenu(menu)
{
    fillPanel(document.getElementById(menu.panelId), menu.entries);
}

// Every entry of every menu, submenu entries included.
function flattenEntries(entries)
{
    return entries.flatMap(entry => [entry, ...flattenEntries(entry.entries ?? [])]);
}

const EntryRunners = Object.freeze({
    command: (entry, value) => actionFor(entry)(entry, value),
    choices: (entry, value) => actionFor(entry)(entry, value),
    move: entry => movedNode(entry)?.click(),
    moveLabel: entry => document.getElementById(entry.inputId)?.click(),
    submenu: entry => document.getElementById(entry.buttonId)?.click(),
});

function entryId(entry)
{
    return entry.id ?? entry.fallbackId ?? entry.inputId ?? entry.buttonId;
}

function runnableEntries()
{
    return flattenEntries(menuTable.menus.flatMap(menu => menu.entries))
        .filter(entry => EntryRunners[entry.kind] && entryId(entry));
}

function findRunnableEntry(commandId)
{
    const [id] = commandId.split(nativeCommands.choiceSeparator);
    return runnableEntries().find(entry => entryId(entry) === id);
}

/** True when the table has a runnable entry for a native command id (a choice adds ":value"). */
export function IsMenuCommand(commandId)
{
    const entry = findRunnableEntry(String(commandId));
    if (!entry)
    {
        return false;
    }
    const needsAction = nativeCommands.actionKinds.includes(entry.kind);
    return !needsAction || actionFor(entry) !== undefined;
}

/** Runs the table entry a native menu item names, as its in-page item would. */
export function RunMenuCommand(commandId)
{
    const [, value] = String(commandId).split(nativeCommands.choiceSeparator);
    const entry = findRunnableEntry(String(commandId));
    EntryRunners[entry.kind](entry, value);
}

// Each runnable entry's own hidden and disabled flags, for the native menu to follow.
function collectMenuState()
{
    const states = {};
    runnableEntries().forEach(entry =>
    {
        const node = entryNode(entry);
        if (node)
        {
            states[entryId(entry)] = {
                hidden: node.hidden,
                disabled: Boolean(node.disabled),
            };
        }
    });
    return states;
}

function entryNode(entry)
{
    if (entry.inputId)
    {
        return document.getElementById(entry.inputId)?.closest(DomTag.Label);
    }
    if (entry.buttonId)
    {
        return document.getElementById(entry.buttonId);
    }
    return movedNode(entry) ?? document.getElementById(entryId(entry));
}

// The web check needs the version this page loaded with, so it waits for the same promise.
function lazyWebAdapter(pageVersion)
{
    const ready = pageVersion.then(version => CreateWebUpdateAdapter({ pageVersion: version }));
    return {
        getInfo: async () => (await ready).getInfo(),
        checkForUpdate: async () => (await ready).checkForUpdate(),
    };
}

/**
 * Writes the game's Studio files. When the Save lands, the templates it sent become saved. A
 * project other than the default one writes them only for an explicit export to the game.
 */
export function SaveGameFiles(options = {})
{
    if (PanelSession)
    {
        Toast(review.words.privateSave);
        return Promise.resolve({ result: StudioSaveResult.Failed });
    }
    if (options.explicit)
    {
        return writeGameFiles(options);
    }
    return RunGameWrite(
        GameWriters.studioFiles,
        () => writeGameFiles(options),
    );
}

function writeGameFiles(options)
{
    const sentTemplates = StudioUi.cardTemplatesUi?.workingCopy();
    const saving = StudioUi.studioSaveUi?.save(options);
    return saving?.then(async outcome =>
    {
        markTemplatesSaved(outcome, sentTemplates);
        await ExportGameContent();
        return outcome;
    });
}

// These write the game's own files, so only the default project saves them.
function saveGameSideFiles()
{
    RunGameWrite(
        GameWriters.fileSaveSideFiles,
        () =>
        {
            StudioUi.cardIconsUi?.SaveIfDirty();
            SharedIconRailController().SaveIfDirty();
            SaveDirtyOverlayRules().catch(() => {});
        },
    );
}

/** File > Save and Ctrl+S: the open project's Save; refused until the project has opened. */
export async function SaveStudioFiles()
{
    if (PanelSession)
    {
        Toast(review.words.privateSave);
        return { result: StudioSaveResult.Failed };
    }
    saveGameSideFiles();
    // The project snapshot reads the saved rules files, so they are written first.
    const rulesSaved = await SaveDirtyContentEditor().catch(() => false);
    const session = StudioUi.projectSession;
    if (!session)
    {
        Toast(StudioText(menuTable.notReadyTextKey));
        return null;
    }
    // The Game rules editor already said what it saved; "No Studio changes" would contradict it.
    return session.Save({ quietWhenUnchanged: rulesSaved });
}

/** Fills the menu bar, then the gallery controls, then hides the old toolbar the menus replace. */
export function BuildStudioMenubar()
{
    const bridge = FindDesktopBridge();
    const adapter = bridge
        ? CreateDesktopAdapter(bridge)
        : null;
    hasBridge = Boolean(adapter);
    const pageVersion = adapter
        ? adapter.getInfo().then(info => info.version)
        : LoadPageVersion();
    pageVersion.then(showVersion);
    pageVersion.then(version => WatchDocumentTitle(
        { labelId: nativeCommands.projectLabelId, version },
    ));
    desktopActions = CreateDesktopActions(
        {
            adapter,
            updateAdapter: adapter ?? lazyWebAdapter(pageVersion),
            toast: Toast,
        },
    );
    for (const menu of menuTable.menus.filter(isInPageEntry))
    {
        buildMenu(menu);
    }
    ConnectNativeMenu(
        {
            adapter: SupportsNativeMenu(bridge)
                ? adapter
                : null,
            run: RunMenuCommand,
            isKnown: IsMenuCommand,
            menubar: document.getElementById(menuTable.menubarId),
            labelId: nativeCommands.projectLabelId,
            state: {
                settings: nativeCommands,
                refresh: RefreshCommandStates,
                collect: collectMenuState,
            },
        },
    );
    BuildGalleryControls();
    document.querySelector(menuTable.hiddenToolbarSelector).hidden = true;
}
