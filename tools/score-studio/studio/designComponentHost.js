import { SearchableChoice } from './kit/searchableChoice.js';
import { ActiveDesignScope, BindDesignScope, SelectDesignScope } from './designScopes.js';
import { ReleaseDesignRules, RenderDesignRules } from './designSharedRules.js';
import { ClearDesignComponent } from './designComponentPreview.js';
import triggerConfig from './triggerBuilder.json' with { type: 'json' };
import config from './designComponents.json' with { type: 'json' };

function panelShell(container, scope)
{
    const pane = document.createElement('section');
    pane.className = config.classes.host;
    pane.dataset.designPane = scope;
    const menu = document.createElement('nav');
    menu.className = config.classes.tabs;
    const select = document.createElement('select');
    select.setAttribute('aria-label', config.scopeLabel);
    for (const [id, label] of Object.entries(config.tabs))
    {
        const option = document.createElement('option');
        option.value = id;
        option.textContent = label;
        select.append(option);
    }
    select.value = scope;
    select.addEventListener('change', () => SelectDesignScope(select.value));
    menu.append(SearchableChoice(select));
    const body = document.createElement('div');
    body.className = config.classes.content;
    pane.append(menu, body);
    container.replaceChildren(pane);
    return body;
}

export function RenderComponentHost(container, def, services)
{
    const scope = ActiveDesignScope();
    const pane = container.firstElementChild;
    const same = pane?.dataset.designPane === scope && pane.dataset.cardId === def.id;
    const cardVersion = JSON.stringify(def);
    const rulesVersion = services.rulesVersion();
    if (same && (scope !== 'card' || (pane.cardVersion === cardVersion
        && pane.rulesVersion === rulesVersion && pane.balance === services.registries.balance)))
    {
        return true;
    }
    ReleaseDesignRules();
    ClearDesignComponent();
    const body = panelShell(container, scope);
    container.firstElementChild.dataset.cardId = def.id;
    container.firstElementChild.cardVersion = cardVersion;
    container.firstElementChild.rulesVersion = rulesVersion;
    container.firstElementChild.balance = services.registries.balance;
    BindDesignScope(() =>
    {
        if (container.isConnected)
        {
            const current = services.currentCard();
            if (current)
            {
                RenderComponentHost(container, current, services);
                services.refreshFace();
            }
        }
    });
    if (scope === 'rules')
    {
        RenderDesignRules(body, def);
    }
    else if (scope === triggerConfig.paneView)
    {
        import('./triggerBuilderPane.js').then(({ RenderTriggerBuilder }) =>
        {
            if (body.isConnected)
            {
                RenderTriggerBuilder(body);
            }
        });
    }
    else if (scope === 'library')
    {
        import('./designLibraryPane.js').then(({ RenderDesignLibrary }) =>
        {
            if (body.isConnected)
            {
                RenderDesignLibrary(body, def, services);
            }
        });
    }
    else
    {
        services.thisCard(body, def);
    }
    return true;
}
