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

function click(id)
{
    document.getElementById(id)?.click();
}

function libraryScope()
{
    return StudioUi.cardEditorDockUi?.getView() === 'design' && ActiveDesignScope() === 'library';
}

async function component(command)
{
    SetCustomizationView('design');
    SelectDesignScope('library');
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
        case 'newComponent': return component('new');
        case 'saveComponent': return component('save');
        case 'save': return SaveStudioFiles();
        case 'saveAs':
        {
            const view = StudioUi.cardEditorDockUi?.getView();
            if (view === 'decks')
            {
                return click('menu-deck-save-as');
            }
            return SaveSelectedCardAs();
        }
        case 'play':
        {
            SetCustomizationView('play');
            return ShowPlayMode();
        }
        default:
        {
            SetCustomizationView('play');
            const scenarios = await import('./playScenarios.js');
            return scenarios.OpenPlayScenarios(item.action);
        }
    }
}

export function QuickNew()
{
    if (libraryScope()) return component('new');
    if (StudioUi.cardEditorDockUi?.getView() === 'decks') return click('menu-deck-new');
    return click(quick.sourceIds.newCard);
}

function attach(primary, spec)
{
    const group = document.createElement('span');
    group.className = 'studio-quick-split';
    const menu = document.createElement('span');
    menu.className = MenuMarkup.menuClass;
    const panel = document.createElement('span');
    panel.id = primary.id + '-actions';
    panel.className = 'studio-menu-panel';
    panel.setAttribute('role', MenuMarkup.menuRole);
    panel.hidden = true;
    const caret = document.createElement('button');
    caret.type = 'button';
    caret.className = 's-btn s-btn-sm quick-menu-caret';
    caret.textContent = '▾';
    caret.setAttribute('aria-label', spec.label);
    caret.setAttribute('aria-haspopup', MenuMarkup.menuRole);
    caret.setAttribute('aria-controls', panel.id);
    caret.setAttribute('aria-expanded', 'false');
    for (const item of spec.items)
    {
        const button = MenuItemButton(null, item.label);
        button.addEventListener(DomEvent.Click, () => run(item));
        if (item.action === 'saveComponent')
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
    for (const [key, spec] of Object.entries(table))
    {
        const primary = document.getElementById(quick.quickIds[key]);
        if (primary && !document.getElementById(primary.id + '-actions'))
        {
            attach(primary, spec);
        }
    }
}
