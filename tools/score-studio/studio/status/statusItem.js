// One status bar item: its element, what it last showed, and the events that refresh it. The
// item reads again only when one of its events is announced (once for a burst) and writes the
// page only when the value changed.
import table from './statusBar.json' with { type: 'json' };
import { CreateFromModule } from '../studioModuleRegistry.js';
import { SelectItemView } from './statusSelect.js';

const NO_VALUE = '';
const SPACER_KIND = 'spacer';
const SELECT_KIND = 'select';
const DEFAULT_KIND = 'text';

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

function createElement(context, item)
{
    const kind = table.kinds[item.kind ?? DEFAULT_KIND];
    const element = context.document.createElement(kind.tag);
    element.className = [table.itemClassName, kind.className, item.className ?? '']
        .filter(Boolean)
        .join(' ');
    element.setAttribute(table.itemAttribute, item.id);
    return element;
}

export class StatusItem
{
    constructor(context, item)
    {
        this.context = context;
        this.item = item;
        this.value = null;
        this.isQueued = false;
        this.element = createElement(context, item);
        this.stops = [];
        if (item.kind === SPACER_KIND)
        {
            return;
        }
        this.read = CreateFromModule(item.module, {
            ...context,
            item,
            options: item.options ?? {},
        });
        this.select = item.kind === SELECT_KIND
            ? new SelectItemView(context, item, this.element, this.read)
            : null;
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
        this.#paint(value);
    }

    Dispose()
    {
        this.stops.forEach((stop) => stop());
        this.stops = [];
    }

    #paint(value)
    {
        this.#tone(value);
        if (this.select)
        {
            this.select.Paint(value);
            return;
        }
        const labelKey = this.item.labelKeysByValue?.[value] ?? this.item.labelKey;
        this.element.textContent = value === NO_VALUE
            ? NO_VALUE
            : this.context.text(labelKey, { value });
    }

    #tone(value)
    {
        const tone = this.item.toneByValue?.[value] ?? this.item.tone;
        if (tone)
        {
            this.element.setAttribute(table.toneAttribute, tone);
        }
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
