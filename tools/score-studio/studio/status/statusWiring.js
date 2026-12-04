// Starts the status bar: registers each provider and the bar's factory, then keeps the bar in the
// page while its feature is on. The bar reads its providers on a timer while it is in the page.
import statusTable from './statusBar.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { OnFeaturesChanged, ResolvedFeatures } from '../features/featureRegistry.js';
import { ChromeHost, RegisterChromeFactory } from '../features/chromeHost.js';
import { BuildStatusBar, RegisterStatusProvider } from './statusBar.js';
import { Provide as ProvideDraft } from './draftStatus.js';
import { Provide as ProvideLayout } from './layoutStatus.js';
import { Provide as ProvideProblems } from './problemsStatus.js';
import { Provide as ProvideZoom } from './zoomStatus.js';

const PROVIDERS = {
    draft: ProvideDraft,
    layout: ProvideLayout,
    problems: ProvideProblems,
    zoom: ProvideZoom,
};

// The timer stops itself once the bar has left the page.
function buildBar()
{
    const bar = BuildStatusBar({
        document,
        text: StudioText,
    });
    const timer = setInterval(
        () =>
        {
            if (!bar.element.parentNode)
            {
                clearInterval(timer);
                return;
            }
            bar.Refresh();
        },
        statusTable.refreshMs,
    );
    return bar.element;
}

export function Wire()
{
    for (const [name, provider] of Object.entries(PROVIDERS))
    {
        RegisterStatusProvider(name, provider);
    }
    RegisterChromeFactory(statusTable.factory, buildBar);
    const host = new ChromeHost({
        parent: document.body,
        getFeatures: ResolvedFeatures,
    });
    OnFeaturesChanged(() => host.Sync());
    host.Sync();
}
