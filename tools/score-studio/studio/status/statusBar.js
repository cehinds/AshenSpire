// The status bar's element: an item for each entry in the feature's content.items, in order.
// Each item (statusItem.js) reads again only when one of its events is announced.
import table from './statusBar.json' with { type: 'json' };
import { StatusItem } from './statusItem.js';

/** The status bar element for the feature in context.entry; its Dispose stops the items. */
export function Create(context)
{
    const bar = context.document.createElement(table.tag);
    bar.className = table.className;
    bar.setAttribute(table.ariaAttribute, context.text(table.ariaLabelKey));
    const items = context.entry.content.items.map((item) => new StatusItem(context, item));
    items.forEach((item) => bar.append(item.element));
    bar.Dispose = () => items.forEach((item) => item.Dispose());
    return bar;
}
