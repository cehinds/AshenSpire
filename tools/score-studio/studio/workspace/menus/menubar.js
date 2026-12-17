import copies from '../instances/instance.json' with { type: 'json' };
import { PanelSession } from '../instances/storage.js';
import { InstallQuickControls } from '../quickControls/index.js';
import { Documents } from '../documents/host.js';
import surfaces from '../documents/documents.json' with { type: 'json' };
import { Appearance, ReadPreferences } from '../documents/controls.js';
import {
    OpenBalance,
    OpenCreation,
    OpenExtensions,
    OpenPreferences,
} from '../documents/editors.js';
// The workspace menu bar (A2): File Edit View Content Debug Git Tools Window Help. Each
// row runs a Studio command through RunMenuCommand (menuMap.json says which); the rows come from
// menuModel.js, and what is off right now follows the command's own button.
import { ExtensionCommands } from '../systems/registry.js';
import library from '../settingsLibrary/library.json' with { type: 'json' };
import desk from '../desk/desk.json' with { type: 'json' };
import { InstallDesk, OpenWorkspace, RefreshDesk } from '../desk/desk.js';
import { OpenWorkshop, StudioTool, WorkshopLabel } from '../../../workshop/bridge.js';
import topbar from '../config/topbar.json' with { type: 'json' };
import { ActiveBindings } from '../keys/preferences.js';
import keyEditor from '../keys/preferences.json' with { type: 'json' };
import review from '../review/review.json' with { type: 'json' };
import menuMap from './menuMap.json' with { type: 'json' };
import author from '../authoring.json' with { type: 'json' };
import systems from '../systems/systems.json' with { type: 'json' };
import { CollectTools } from './toolIndex.js';
import { FinderRows, InstallFinder } from './toolFinder.js';
import { StudioText } from '../../../studioText.js';
import { DeployText, Words } from '../../deployText.js';
import { OpenPublish } from '../../deployNavigation.js';
import { IsMenuCommand, RunMenuCommand } from '../../menuBuilder.js';
import { RefreshCommandStates } from '../../menus.js';
import { DebugRows, EnsureDebugButton, MenuHeadsNow } from '../debug/debugMenu.js';
import { KitFrame } from '../kit/kitHost.js';
import { FetchFromOrigin, ManageBranches } from '../topbar/branchMenu.js';
import { BindStateMenu } from '../topbar/stateMenu.js';
import { ApplyMenuVisibility, MenuBarRows, ShowRows } from './menuChrome.js';
import { CommandLabelKey, IsInfoEntry, LinkHref } from './menuCommandIndex.js';
import { BuildMenuRows, BuildMergedRows } from './menuModel.js';
import { ViewMenuItems } from '../status/viewScale.js';
import { ContentMenuActions } from './contentMenuActions.js';
import { PaneRow } from './windowPanes.js';
import { LayoutRows } from './windowLayouts.js';

const { ids } = topbar;
const LINK_TARGET = '_blank';
const LINK_FEATURES = 'noopener';
const PUBLISH_COMMAND = 'menu-studio-publish';
const sectionProviders = new Map();

function commandState(id)
{
    if (!IsInfoEntry(id) && !IsMenuCommand(id))
    {
        return null;
    }
    const node = document.getElementById(id);
    return {
        label: node?.textContent?.trim() || StudioText(CommandLabelKey(id)),
        hidden: Boolean(node?.hidden),
        disabled: Boolean(node?.disabled),
        reason: node?.disabled && node.title?.trim(),
    };
}

function linkState(id)
{
    return {
        label: StudioText(CommandLabelKey(id)),
        href: LinkHref(id),
    };
}

function clickRow(entry)
{
    return {
        label: StudioText(entry.labelKey),
        run: () => document.getElementById(entry.arg)?.click(),
    };
}

const ACTIONS = {
    keyboardSettings: () => ({
        label: keyEditor.title,
        run: async () => (await import('../keys/editor.js')).OpenShortcuts(),
    }),
    reviewChanges: () =>
        PanelSession
            ? null
            : ({
                label: review.words.title,
                run: async () => (await import('../review/review.js')).OpenReview(),
            }),
    worldPresets: () => ({
        label: surfaces.words.profiles,
        run: async () => (await import('../documents/profiles.js')).OpenPresets(),
    }),
    createObject: () => ({ label: surfaces.words.creation, run: OpenCreation }),
    independentPanel: () =>
        PanelSession
            ? null
            : ({
                label: copies.words.title,
                run: async () => (await import('../instances/instance.js')).OpenPanelCopy(),
            }),
    inspectObjects: () => ({
        label: surfaces.words.inspect,
        run: async () => (await import('../documents/compare.js')).OpenComparison(),
    }),
    extensionDesigner: () => ({ label: surfaces.words.extensions, run: OpenExtensions }),
    balanceSheet: () => ({ label: surfaces.words.balance, run: OpenBalance }),
    workspaceAppearance: () => ({ label: surfaces.words.preferences, run: OpenPreferences }),
    workspaceDesk: () => ({ label: desk.title, run: OpenWorkspace }),
    settingsLibrary: () => ({
        label: library.title,
        run: async () => (await import('../settingsLibrary/library.js')).OpenSettingsLibrary(),
    }),
    projectHealth: () => ({
        label: desk.health,
        run: async () => (await import('../health/projectHealth.js')).OpenProjectHealth(),
    }),
    workshop: () => ({
        label: WorkshopLabel,
        run: () =>
            OpenWorkshop(
                ACTIONS,
                undefined,
                RefreshDesk,
            ),
    }),
    projectSystems: entry => StudioTool(entry.action, {
        label: systems.words.title,
        run: async () => (await import('../systems/settingsEditor.js')).OpenSettings(),
    }),
    cardTuning: entry => StudioTool(entry.action, {
        label: systems.words.tune,
        run: async () => (await import('../systems/cardTuning.js')).OpenTuning(),
    }),
    ruleLab: entry => StudioTool(entry.action, {
        label: author.words.lab,
        run: async () => (await import('../ruleLab.js')).OpenRuleLab(),
    }),
    worldStyles: entry => StudioTool(entry.action, {
        label: author.words.world,
        run: async () => (await import('../worldStyles.js')).OpenWorldStyles(),
    }),
    pane: PaneRow,
    clickId: clickRow,
    ...ContentMenuActions,
    manageBranches: () => ({
        label: DeployText(Words.topbar.manageBranches),
        run: ManageBranches,
    }),
    fetch: () => ({
        label: DeployText(Words.topbar.fetchSync),
        run: FetchFromOrigin,
    }),
    publish: () => ({
        label: StudioText(CommandLabelKey(PUBLISH_COMMAND)),
        run: OpenPublish,
    }),
};

function provided(name)
{
    return (sectionProviders.get(name) ?? []).flatMap((provider) => provider());
}

// Sections only other areas fill (View > Toolbars): their rows are whatever registers.
function providedSections()
{
    return Object.fromEntries(
        menuMap.providedSections.map((name) => [name, () => provided(name)]),
    );
}

const SECTIONS = {
    findTools: () => FinderRows(availableTools, false),
    pinnedTools: () => FinderRows(availableTools, true),
    view: () => [...ViewMenuItems(), ...provided('view')],
    layouts: LayoutRows,
    show: ShowRows,
    debug: DebugRows,
    menuBar: MenuBarRows,
    ...providedSections(),
};

function shortcut(entry)
{
    const action = keyEditor.menuActions[entry.command ?? entry.action];
    return action && ActiveBindings().find(binding => binding.action === action)?.keys;
}

const DEPS = {
    shortcut,
    text: (key) => StudioText(key),
    command: commandState,
    runCommand: RunMenuCommand,
    link: linkState,
    openLink: (href) =>
        window.open(
            href,
            LINK_TARGET,
            LINK_FEATURES,
        ),
    actions: ACTIONS,
    sections: SECTIONS,
};

/** Adds rows to a menu's named section (the View menu's zoom and text size come this way). */
export function RegisterMenuSection(name, provider)
{
    const list = sectionProviders.get(name) ?? [];
    sectionProviders.set(name, [...list, provider]);
}

/** The rows of one menu, built from Studio's command states as they are right now. */
export function MenuRowsFor(name)
{
    RefreshCommandStates();
    return BuildMenuRows(menuMap.menus[name], DEPS);
}

function availableTools()
{
    RefreshCommandStates();
    return CollectTools(menuMap.menus, (entry) => BuildMenuRows([entry], DEPS), DEPS.text)
        .concat(ExtensionCommands());
}

function mergedRows()
{
    RefreshCommandStates();
    return BuildMergedRows(menuMap.menus, MenuHeadsNow(menuMap.heads), DEPS);
}

/** Binds the menu buttons and the burger, applies the hidden menus and the layout keys. */
export function InstallMenubar()
{
    const frame = KitFrame();
    Appearance(frame, ReadPreferences());
    Documents(frame).Tools(ACTIONS);
    InstallQuickControls(frame);
    EnsureDebugButton(frame);
    import('../creation/index.js').then(module => module.InstallCreationLinks());
    InstallFinder(availableTools, () => OpenWorkspace(true));
    frame.querySelectorAll(ids.menuButtons).forEach((button) =>
    {
        const name = button.textContent.trim();
        BindStateMenu(button, () => MenuRowsFor(name));
    });
    BindStateMenu(frame.querySelector(`#${ids.burger}`), mergedRows);
    ApplyMenuVisibility();
    InstallDesk(
        frame,
        availableTools,
        id =>
            OpenWorkshop(
                ACTIONS,
                id,
                RefreshDesk,
            ),
    );
}
