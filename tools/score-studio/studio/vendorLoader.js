// Loads a vendored Score Studio library (see vendorLibraries.json) once and returns its global.
import config from './vendorLibraries.json' with { type: 'json' };
import loader from './vendorLoader.json' with { type: 'json' };

const loading = new Map();

function injectScript(source)
{
    return new Promise((resolve, reject) =>
    {
        const script = document.createElement(loader.tag);
        script.src = source;
        script.addEventListener(loader.events.load, resolve, { once: true });
        script.addEventListener(loader.events.error, reject, { once: true });
        document.head.append(script);
    });
}

/** The vendored library's global object, loaded on first use. */
export async function LoadVendor(name)
{
    const entry = config[name];
    if (!loading.has(name))
    {
        loading.set(name, injectScript(entry.file));
    }
    await loading.get(name);
    return window[entry.global];
}
