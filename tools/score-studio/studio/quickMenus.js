import table from './quickMenus.json' with { type: 'json' };
import quick from './quickActions.json' with { type: 'json' };
import { MenuItemButton, MenuMarkup, WireStudioMenu } from './menus.js';
import { SaveStudioFiles } from './menuBuilder.js';
import { SetCustomizationView } from './views.js';
import { ActiveDesignScope, SelectDesignScope } from './designScopes.js';
import { StudioUi } from './studioState.js';
import { ShowPlayMode } from './playView.js';
import { SaveSelectedCardAs } from './paneActionHandlers.js';
import { DomEvent } from './kit/dom.js';

const ui = table.ui;

function click(id)
{
    document.getElementById(id)?.click();
}

function libraryScope()
{
    return StudioUi.cardEditorDockUi?.getView() === ui.designView && ActiveDesignScope() === ui.libraryScope;
}

async function component(command)
{
    SetCustomizationView(ui.designView);
    SelectDesignScope(ui.libraryScope);
    const library = await import('./designLibraryPane.js');
    return library.OpenDesignLibraryAction(command);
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
        case table.actions.newComponent: return component(ui.newCommand);
        case table.actions.saveComponent: return component(ui.saveCommand);
        case table.actions.save: return SaveStudioFiles();
        case table.actions.saveAs:
        {
            const view = StudioUi.cardEditorDockUi?.getView();
            if (view === ui.decksView)
            {
                return click(ui.saveDeckAsId);
            }
            return SaveSelectedCardAs();
        }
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
    if (libraryScope())
    {
        return component(ui.newCommand);
    }
    if (StudioUi.cardEditorDockUi?.getView() === ui.decksView)
    {
        return click(ui.newDeckId);
    }
    return click(quick.sourceIds.newCard);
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
    for (const item of spec.items)
    {
        const button = MenuItemButton(null, item.label);
        button.addEventListener(DomEvent.Click, () => run(item));
        if (item.action === table.actions.saveComponent)
        {
            const update = () => { button.disabled = !libraryScope(); };
            caret.addEventListener(DomEvent.Click, update);
            caret.addEventListener(DomEvent.KeyDown, update);
        }
        panel.append(button);
    }
    primary.replaceWith(group);
    group.append(primary, menu);
    menu.append(caret, panel);
    WireStudioMenu(menu);
}

export function WireQuickMenus()
{
    for (const [key, spec] of Object.entries(table.menus))
    {
        const primary = document.getElementById(quick.quickIds[key]);
        if (primary && !document.getElementById(primary.id + ui.panelSuffix))
        {
            attach(primary, spec);
        }
    }
}
