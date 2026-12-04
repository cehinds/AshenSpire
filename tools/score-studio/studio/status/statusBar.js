// The status bar's element: one span for each item in statusBar.json, filled by its provider.
// No Studio imports, so it runs in tests; the providers are registered by name.
import statusTable from './statusBar.json' with { type: 'json' };

const providers = new Map();

/** Names a function(options) that returns the text of one status item, or '' for none. */
export function RegisterStatusProvider(name, provider)
{
    providers.set(name, provider);
}

function readValue(item)
{
    try
    {
        return String(providers.get(item.provider)?.(item.options ?? {}) ?? '');
    }
    catch
    {
        return '';
    }
}

function makeItem(document, item)
{
    const element = document.createElement(statusTable.itemTag);
    element.className = statusTable.itemClassName;
    element.setAttribute(statusTable.itemAttribute, item.id);
    return element;
}

function showItem(element, item, text)
{
    const value = readValue(item);
    element.hidden = !value;
    element.textContent = value
        ? text(item.labelKey, { value })
        : '';
}

/** { element, Refresh() }: the bar for these items, read once now and again on Refresh. */
export function BuildStatusBar({ document, text, items = statusTable.items })
{
    const element = document.createElement(statusTable.tag);
    element.className = statusTable.className;
    element.setAttribute(statusTable.ariaAttribute, text(statusTable.ariaLabelKey));
    const parts = items.map((item) => ({ item, element: makeItem(document, item) }));
    parts.forEach((part) => element.append(part.element));
    const Refresh = () => parts.forEach((part) => showItem(part.element, part.item, text));
    Refresh();
    return { element, Refresh };
}
