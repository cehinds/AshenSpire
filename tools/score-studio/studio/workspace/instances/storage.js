// An embedded workspace has its own JS realm. Keep the original document's autosaves,
// working context and layout out of the copy, including when that copy unloads.
import config from './instance.json' with { type: 'json' };

function privateStore(seed)
{
    const values = new Map(seed);
    return {
        get length()
        {
            return values.size;
        },
        key: index => [...values.keys()][index] ?? null,
        getItem: key => values.get(String(key)) ?? null,
        setItem(key, value)
        {
            values.set(String(key), String(value));
        },
        clear()
        {
            values.clear();
        },
        removeItem(key)
        {
            values.delete(String(key));
        },
    };
}

export const PanelSession = globalThis.frameElement?.[config.flag];

if (PanelSession)
{
    for (const key of config.storage)
    {
        Object.defineProperty(
            globalThis,
            key,
            { value: privateStore(PanelSession.preferences) },
        );
    }
    document.documentElement.classList.add(config.isolated);
}

/**
 * Start the isolated panel after Studio finishes normal workspace initialization.
 * @returns {Promise<void>} Resolves when the embedded view is available.
 */
export async function ConnectPrivatePanel()
{
    const panel = await import('./child.js');
    panel.ConnectPanel();
}
