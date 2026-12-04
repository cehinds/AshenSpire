// The status bar's element: a span for each item in the feature's content.items. Each item's
// module Create returns the function that reads its text; the item reads again only when one of
// its events is announced (once for a burst) and writes the page only when the value changed.
import table from './statusBar.json' with { type: 'json' };
import { CreateFromModule } from '../studioModuleRegistry.js';

const NO_VALUE = '';

function readSafely(read)
{
    try
    {
        return String(read?.() ?? NO_VALUE);
    }
    catch
    {
        return NO_VALUE;
    }
}

class StatusItem
{
    constructor(context, item)
    {
        this.context = context;
        this.item = item;
        this.value = null;
        this.isQueued = false;
        this.read = CreateFromModule(item.module, {
            ...context,
            item,
            options: item.options ?? {},
        });
        this.element = context.document.createElement(table.itemTag);
        this.element.className = table.itemClassName;
        this.element.setAttribute(table.itemAttribute, item.id);
        this.stops = (item.events ?? []).map((name) => context.onEvent(name, () => this.#queue()));
        this.Refresh();
    }

    Refresh()
    {
        const value = readSafely(this.read);
        if (value === this.value)
        {
            return;
        }
        this.value = value;
        this.element.hidden = value === NO_VALUE;
        this.element.textContent = value === NO_VALUE
            ? NO_VALUE
            : this.context.text(this.item.labelKey, { value });
    }

    Dispose()
    {
        this.stops.forEach((stop) => stop());
        this.stops = [];
    }

    // A burst of events reads once, after the code that announced them has finished.
    #queue()
    {
        if (this.isQueued)
        {
            return;
        }
        this.isQueued = true;
        queueMicrotask(() =>
        {
            this.isQueued = false;
            if (this.stops.length)
            {
                this.Refresh();
            }
        });
    }
}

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
