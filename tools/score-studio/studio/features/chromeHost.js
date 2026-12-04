// Puts the chrome features (a status bar) in the page while they are on: each one's element is
// made by its module's Create(context), added once, and taken out and disposed when the feature
// goes. A feature with requiresDock is in the page only while the dock workspace is on.
import featureTable from './features.json' with { type: 'json' };
import { IsDockOn, OnDockModeChange } from '../dock/dockWorkspace.js';
import { CreateFromModule } from '../studioModuleRegistry.js';
import { FeatureContext } from './featureContext.js';
import { OnFeaturesChanged, ResolvedFeatures } from './featureRegistry.js';

const FEATURE_ATTRIBUTE = featureTable.chromeAttribute;
const CHROME_HOST = featureTable.hostNames.chrome;

/** The features that live in the window's chrome (a status bar), in order. */
export function ChromeFeatures(resolved)
{
    return resolved.filter((entry) => entry.hosts?.includes(CHROME_HOST));
}

export class ChromeHost
{
    /** parent: where the elements go; getFeatures(): the resolved features; isDockOn(): bool. */
    constructor({ parent, getFeatures, isDockOn })
    {
        this.parent = parent;
        this.getFeatures = getFeatures;
        this.isDockOn = isDockOn;
        this.elements = new Map();
    }

    Sync()
    {
        const dockOn = this.isDockOn();
        const wanted = ChromeFeatures(this.getFeatures())
            .filter((entry) => dockOn || !entry.requiresDock);
        for (const id of [...this.elements.keys()])
        {
            if (!wanted.some((entry) => entry.id === id))
            {
                this.#remove(id);
            }
        }
        for (const entry of wanted.filter((candidate) => !this.elements.has(candidate.id)))
        {
            this.#add(entry);
        }
    }

    #remove(id)
    {
        const element = this.elements.get(id);
        element.Dispose?.();
        element.remove();
        this.elements.delete(id);
    }

    #add(entry)
    {
        const element = CreateFromModule(entry.module, FeatureContext(entry));
        if (!element)
        {
            return;
        }
        element.setAttribute(FEATURE_ATTRIBUTE, entry.id);
        this.parent.append(element);
        this.elements.set(entry.id, element);
    }
}

/** Starts the host at boot: follows the feature registry and the dock being on or off. */
export function Wire()
{
    const host = new ChromeHost({
        parent: document.body,
        getFeatures: ResolvedFeatures,
        isDockOn: IsDockOn,
    });
    const sync = () => host.Sync();
    OnFeaturesChanged(sync);
    OnDockModeChange(sync);
    sync();
}
