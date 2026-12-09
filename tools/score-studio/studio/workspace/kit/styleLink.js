// Adds a kit stylesheet to the page once, by its file name beside the module that asks.
const REL = 'stylesheet';
const TAG = 'link';

/** Loads `fileName` (next to `moduleUrl`) the first time it is asked for. */
export function EnsureStyles(moduleUrl, fileName)
{
    const href = String(new URL(fileName, moduleUrl));
    if (document.head.querySelector(`${TAG}[href="${href}"]`))
    {
        return;
    }
    const link = document.createElement(TAG);
    link.rel = REL;
    link.href = href;
    document.head.append(link);
}
