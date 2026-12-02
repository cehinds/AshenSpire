import { ActiveDesignScope, BindDesignScope, SelectDesignScope } from './designScopes.js';
import { ReleaseDesignRules, RenderDesignRules } from './designSharedRules.js';
import { ClearDesignComponent } from './designComponentPreview.js';
import config from './designComponents.json' with { type: 'json' };

function tabButton(scope, label, current)
{
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.dataset.designScope = scope;
    button.setAttribute('aria-pressed', String(scope === current));
    button.addEventListener('click', () => SelectDesignScope(scope));
    return button;
}

function panelShell(container, scope)
{
    const pane = document.createElement('section');
    pane.className = config.classes.host;
    pane.dataset.designPane = scope;
    const menu = document.createElement('nav');
    menu.className = config.classes.tabs;
    for (const [id, label] of Object.entries(config.tabs))
    {
        menu.append(tabButton(id, label, scope));
    }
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
    if (same && (scope !== 'card' || (pane.cardVersion === cardVersion
        && pane.balance === services.registries.balance)))
    {
        return true;
    }
    ReleaseDesignRules();
    ClearDesignComponent();
    const body = panelShell(container, scope);
    container.firstElementChild.dataset.cardId = def.id;
    container.firstElementChild.cardVersion = cardVersion;
    container.firstElementChild.balance = services.registries.balance;
    BindDesignScope(() =>
    {
        if (container.isConnected)
        {
            RenderComponentHost(container, def, services);
            services.refreshFace();
        }
    });
    if (scope === 'rules')
    {
        RenderDesignRules(body, def);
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
