// A suggestion list under a text input's caret. The caller supplies suggest(text, caret, force)
// returning { start, end, items }; each item has insert, label, detail and title. Keys: Up and
// Down move, Enter or Tab accept, Escape closes the open list (a second Escape reaches the
// caller), Ctrl+Space opens it; a click accepts. Handled keys never reach the caller's own
// listeners, so Enter does not also submit while the list is open.
import config from './formulaSuggest.json' with { type: 'json' };
import {
    DomEvent,
    DomTag,
    KeyName,
} from '../dom.js';

const { classes: CLS } = config;
const NO_ACTIVE = -1;
const STEP = 1;

function makeNode(
    tag,
    className,
    text,
)
{
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
}

function caretOffsetPx(input, start)
{
    const canvas = document.createElement(DomTag.Canvas);
    const context = canvas.getContext(config.canvasContext);
    context.font = getComputedStyle(input).font || config.fallbackFont;
    return context.measureText(input.value.slice(0, start)).width + config.caretGapPx;
}

class CaretSuggest
{
    constructor({
        input,
        host,
        suggest,
        onAccept,
    })
    {
        this.input = input;
        this.suggest = suggest;
        this.onAccept = onAccept;
        this.list = makeNode(DomTag.Div, CLS.list, '');
        this.list.hidden = true;
        host.append(this.list);
        this.found = null;
        this.activeIndex = NO_ACTIVE;
        input.addEventListener(DomEvent.KeyDown, event => this.handleKey(event));
        input.addEventListener(DomEvent.Input, () => this.refresh(false));
    }

    isOpen()
    {
        return !this.list.hidden;
    }

    close()
    {
        this.list.hidden = true;
        this.activeIndex = NO_ACTIVE;
    }

    refresh(force)
    {
        const found = this.suggest(this.input.value, this.input.selectionStart, force);
        const items = found.items.slice(0, config.maxItems);
        this.found = {
            ...found,
            items,
        };
        if (items.length === 0)
        {
            this.close();
            return;
        }
        this.activeIndex = 0;
        this.render();
        this.list.hidden = false;
        this.list.style.left = `${caretOffsetPx(this.input, found.start)}${config.pixelUnit}`;
    }

    render()
    {
        this.list.replaceChildren(...this.found.items.map((item, index) => this.itemNode(item, index)));
    }

    itemNode(item, index)
    {
        const node = makeNode(DomTag.Div, CLS.item, '');
        node.title = item.title;
        node.classList.toggle(CLS.active, index === this.activeIndex);
        node.append(
            makeNode(DomTag.Span, CLS.label, item.label),
            makeNode(DomTag.Span, CLS.detail, item.detail),
        );
        node.addEventListener(DomEvent.MouseDown, event =>
        {
            event.preventDefault();
            this.accept(index);
        });
        return node;
    }

    move(step)
    {
        const count = this.found.items.length;
        this.activeIndex = (this.activeIndex + step + count) % count;
        this.render();
    }

    accept(index)
    {
        const item = this.found.items[index];
        const { start, end } = this.found;
        this.input.setRangeText(item.insert, start, end, config.setRangeMode);
        this.close();
        this.onAccept?.();
    }

    handleKey(event)
    {
        if (event.ctrlKey && event.key === KeyName.Space)
        {
            this.consume(event);
            this.refresh(true);
            return;
        }
        if (!this.isOpen())
        {
            return;
        }
        const moves = {
            [KeyName.ArrowDown]: STEP,
            [KeyName.ArrowUp]: -STEP,
        };
        if (event.key in moves)
        {
            this.consume(event);
            this.move(moves[event.key]);
        }
        else if (config.acceptKeys.includes(event.key))
        {
            this.consume(event);
            this.accept(this.activeIndex);
        }
        else if (event.key === KeyName.Escape)
        {
            this.consume(event);
            this.close();
        }
    }

    consume(event)
    {
        event.preventDefault();
        event.stopImmediatePropagation();
    }
}

/** Attaches the suggestion list to the input; the list node is appended to host. */
export function AttachCaretSuggest({
    input,
    host,
    suggest,
    onAccept = null,
})
{
    const behaviour = new CaretSuggest({
        input,
        host,
        suggest,
        onAccept,
    });
    return {
        isOpen: () => behaviour.isOpen(),
        close: () => behaviour.close(),
    };
}
