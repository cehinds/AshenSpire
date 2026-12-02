import table from './quickMenus.json' with { type: 'json' };
import quick from './quickActions.json' with { type: 'json' };
import { MenuItemButton, MenuMarkup, WireStudioMenu } from './menus.js';
import { SaveStudioFiles } from './menuBuilder.js';
import { SetCustomizationView } from './views.js';
import { ActiveDesignScope } from './designScopes.js';
import { state, StudioUi } from './studioState.js';
import { ShowPlayMode } from './playView.js';
import { SaveSelectedCardAs } from './paneActionHandlers.js';
import { CardCanSave } from './cardSaveButton.js';
import {
    RegisterComponentActions,
    CurrentComponentActions,
    OnComponentActionsChange,
    RefreshComponentActions,
} from './componentActions.js';
import { DomEvent } from './kit/dom.js';

const ui = table.ui;

function click(id)
{
    document.getElementById(id)?.click();
}

function projectActions()
{
    return {
        label: ui.projectLabel,
        new: { enabled: true, run: () => click(ui.newProjectId) },
        save: { enabled: Boolean(StudioUi.projectSession), run: SaveStudioFiles },
        saveAs: { enabled: Boolean(StudioUi.projectSession), run: () => click(ui.saveProjectAsId) },
    };
}

function activeActions()
{
    return CurrentComponentActions() || projectActions();
}

function runActive(action)
{
    const command = activeActions()[action];
    if (command?.enabled)
    {
        const result = command.run();
        RefreshComponentActions();
        return result?.finally
            ? result.finally(RefreshComponentActions)
            : result;
    }
}

export function QuickSave()
{
    return runActive(ui.saveCommand);
}

async function run(item)
{
    if (item.button)
    {
        click(item.button);
        return;
    }
    switch (item.action)
    {
        case table.actions.newComponent: return runActive(ui.newCommand);
        case table.actions.saveComponent: return QuickSave();
        case table.actions.save: return QuickSave();
        case table.actions.projectSave: return SaveStudioFiles();
        case table.actions.saveAs: return runActive(ui.saveAsCommand);
        case table.actions.play:
        {
            SetCustomizationView(ui.playView);
            return ShowPlayMode();
        }
        default:
        {
            SetCustomizationView(ui.playView);
            const scenarios = await import('./playScenarios.js');
            return scenarios.OpenPlayScenarios(item.action);
        }
    }
}

export function QuickNew()
{
    return runActive(ui.newCommand);
}

const actionButtons = new Map();

function actionTitle(action, component)
{
    return ui.actionTitles[action].replace(ui.componentToken, component || ui.currentLabel);
}

function refreshActionControls()
{
    const current = activeActions();
    const primaries = [
        [quick.quickIds.newCard, ui.newCommand],
        [quick.quickIds.save, ui.saveCommand],
    ];
    for (const [id, action] of primaries)
    {
        const button = document.getElementById(id);
        if (button)
        {
            button.disabled = current[action]?.enabled !== true;
            button.title = actionTitle(action, current.label);
            button.setAttribute(ui.labelAttribute, button.title);
        }
    }
    for (const [button, action] of actionButtons)
    {
        button.disabled = current[action]?.enabled !== true;
        button.title = actionTitle(action, current.label);
    }
}

function cardActions()
{
    const view = StudioUi.cardEditorDockUi?.getView();
    const isCard = ui.cardViews.includes(view)
        && (view !== ui.designView || ActiveDesignScope() === ui.cardScope);
    if (!isCard)
    {
        return null;
    }
    const card = state.cards.find(row => row.id === state.selectedCardId);
    return {
        label: card?.name || ui.cardLabel,
        new: { enabled: true, run: () => click(quick.sourceIds.newCard) },
        save: {
            enabled: CardCanSave(card?.id) && !StudioUi.cardSaveButtonUi?.isSaving(),
            run: () => StudioUi.cardSaveButtonUi?.run(),
        },
        saveAs: { enabled: Boolean(card), run: SaveSelectedCardAs },
    };
}
function deckActions()
{
    if (StudioUi.cardEditorDockUi?.getView() !== ui.decksView)
    {
        return null;
    }
    return {
        label: ui.deckLabel,
        new: { enabled: true, run: () => click(ui.newDeckId) },
        save: { enabled: Boolean(document.getElementById(ui.saveDeckId))
            && !document.getElementById(ui.saveDeckId).disabled,
            run: () => click(ui.saveDeckId) },
        saveAs: { enabled: Boolean(document.getElementById(ui.saveDeckAsId))
            && !document.getElementById(ui.saveDeckAsId).disabled,
            run: () => click(ui.saveDeckAsId) },
    };
}

function registerShellActions()
{
    RegisterComponentActions(ui.cardLabel, cardActions);
    RegisterComponentActions(ui.deckLabel, deckActions);
}

function itemAction(item)
{
    if (item.action === table.actions.newComponent)
    {
        return ui.newCommand;
    }
    if (item.action === table.actions.saveAs)
    {
        return ui.saveAsCommand;
    }
    return [table.actions.save, table.actions.saveComponent].includes(item.action)
        ? ui.saveCommand
        : null;
}

function menuItem(item)
{
    const button = MenuItemButton(null, item.label);
    button.addEventListener(DomEvent.Click, () => run(item));
    const action = itemAction(item);
    if (action)
    {
        actionButtons.set(button, action);
    }
    return button;
}

function attach(primary, spec)
{
    const group = document.createElement(ui.groupTag);
    group.className = ui.groupClass;
    const menu = document.createElement(ui.groupTag);
    menu.className = MenuMarkup.menuClass;
    const panel = document.createElement(ui.groupTag);
    panel.id = primary.id + ui.panelSuffix;
    panel.className = ui.panelClass;
    panel.setAttribute(ui.roleAttribute, MenuMarkup.menuRole);
    panel.hidden = true;
    const caret = document.createElement(ui.buttonType);
    caret.type = ui.buttonType;
    caret.className = ui.buttonClass;
    caret.textContent = ui.caret;
    caret.setAttribute(ui.labelAttribute, spec.label);
    caret.setAttribute(ui.popupAttribute, MenuMarkup.menuRole);
    caret.setAttribute(ui.controlsAttribute, panel.id);
    caret.setAttribute(ui.expandedAttribute, ui.closed);
    panel.append(...spec.items.map(menuItem));
    caret.addEventListener(DomEvent.Click, refreshActionControls);
    caret.addEventListener(DomEvent.KeyDown, refreshActionControls);
    primary.replaceWith(group);
    group.append(primary, menu);
    menu.append(caret, panel);
    WireStudioMenu(menu);
}

export function WireQuickMenus()
{
    registerShellActions();
    OnComponentActionsChange(refreshActionControls);
    for (const [key, spec] of Object.entries(table.menus))
    {
        const primary = document.getElementById(quick.quickIds[key]);
        if (primary && !document.getElementById(primary.id + ui.panelSuffix))
        {
            attach(primary, spec);
        }
    }
    RefreshComponentActions();
}
