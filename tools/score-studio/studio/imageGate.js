// The image gate: the standard error-listener pattern. One capture-phase `error` listener on the
// document records a picture that failed and swaps in the placeholder; the art URL helper asks
// UrlFor, so a known-missing picture is never requested again until Reload forgets it.
import gate from './imageGate.json' with { type: 'json' };

const missing = new Set();

function absolute(url)
{
    return new URL(url, document.baseURI).href;
}

/** The address to use: the placeholder for a picture known to be missing, else the address. */
export function UrlFor(url)
{
    return missing.has(absolute(url))
        ? gate.placeholder
        : url;
}

/** Forgets every missing picture, so the next draw asks the server again. */
export function ForgetMissingImages()
{
    missing.clear();
}

function onFailure(event)
{
    const image = event.target;
    if (image?.tagName !== gate.imageTag || image.src === gate.placeholder)
    {
        return;
    }
    const failed = image.currentSrc || image.src;
    missing.add(failed);
    setTimeout(() =>
    {
        if (image.src === failed)
        {
            image.src = gate.placeholder;
        }
    });
}

/** Starts listening on the document once. Returns false when it already was. */
export function InstallImageGate(target = globalThis)
{
    if (missing.installed)
    {
        return false;
    }
    missing.installed = true;
    target.document.addEventListener(gate.failedEvent, onFailure, true);
    return true;
}
