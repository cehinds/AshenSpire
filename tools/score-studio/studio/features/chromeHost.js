// Puts the chrome features (a status bar) in the page while they are on: each one's element is
// built by the factory it names, added once, and taken out when the feature goes. Follows the
// registry through Sync(), which the caller runs after every change.
import featureTable from './features.json' with { type: 'json' };

const factories = new Map();
const FEATURE_ATTRIBUTE = featureTable.chromeAttribute;
const CHROME_HOST = featureTable.hostNames.chrome;

/** The features that live in the window's chrome (a status bar), in order. */
export function ChromeFeatures(resolved)
{
    return resolved.filter((entry) => entry.hosts?.includes(CHROME_HOST));
}

/** Names a function that builds the element of a chrome feature. */
export function RegisterChromeFactory(name, factory)
{
    factories.set(name, factory);
}

export class ChromeHost
{
    /** parent: where the elements go; getFeatures(): the resolved features now. */
    constructor({ parent, getFeatures })
    {
        this.parent = parent;
        this.getFeatures = getFeatures;
        this.elements = new Map();
    }

    Sync()
    {
        const wanted = ChromeFeatures(this.getFeatures());
        for (const [id, element] of [...this.elements])
        {
            if (!wanted.some((entry) => entry.id === id))
            {
                element.remove();
                this.elements.delete(id);
            }
        }
        for (const entry of wanted.filter((candidate) => !this.elements.has(candidate.id)))
        {
            this.#add(entry);
        }
    }

    #add(entry)
    {
        const build = factories.get(entry.content?.chromeFactory);
        const element = build?.(entry);
        if (!element)
        {
            return;
        }
        element.setAttribute(FEATURE_ATTRIBUTE, entry.id);
        this.parent.append(element);
        this.elements.set(entry.id, element);
    }
}
