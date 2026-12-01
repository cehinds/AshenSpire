// The Studio's one context menu: opens on right-click and on a touch long-press, closes on
// Escape or an outside press without ever reaching a dialog, moves with the arrow keys and nests
// submenus. The caller resolves a press to items; the menu never knows what they do.
import config from './contextMenu.json' with { type: 'json' };

const {
    menu: MenuConfig,
    events: Events,
    attributes: Aria,
    keys: Keys,
    touch: Touch,
    placement: Placement,
    keepNativeModifier: KEEP_NATIVE_MODIFIER,
} = config;
const ENTRY_TAG = 'button';
const BLOCK_TAG = 'div';
const SPAN_TAG = 'span';
const BUTTON_TYPE = 'button';
const FIRST_LEVEL = 0;
const CAPTURE = true;
const CLASS_SEPARATOR = ' ';

function element(doc, tag, className)
{
    const node = doc.createElement(tag);
    node.className = className;
    return node;
}

function enabledEntries(popup)
{
    return [...popup.children].filter(node => node.matches(ENTRY_TAG) && !node.disabled);
}

function pressPoint(event)
{
    const hasPoint = event.clientX || event.clientY;
    if (hasPoint || !event.target?.getBoundingClientRect)
    {
        return {
            x: event.clientX,
            y: event.clientY,
        };
    }
    const box = event.target.getBoundingClientRect();
    return {
        x: box.left,
        y: box.bottom,
    };
}

export class ContextMenu
{
    #doc;
    #resolve;
    #run;
    #popups = [];
    #context = null;
    #returnFocus = null;
    #unbind = [];
    #pressTimer = 0;
    #swallowNextClick = false;
    #openedByPress = false;
    #pressStart = null;
    #layer = null;

    /** resolve({ target, x, y }) returns { items, context } or null; run(action, args, context). */
    constructor({
        doc,
        resolve,
        run,
    })
    {
        this.#doc = doc;
        this.#resolve = resolve;
        this.#run = run;
    }

    get IsOpen()
    {
        return this.#popups.length > 0;
    }

    /** Listens on root for right-click and long-press; returns the function that stops. */
    Attach(root)
    {
        const listeners = [
            [Events.contextMenu, event => this.#onContextMenu(event)],
            [Events.pointerDown, event => this.#onPointerDown(event)],
            [Events.pointerMove, event => this.#onPointerMove(event)],
            [Events.pointerUp, () => this.#cancelPress()],
            [Events.pointerCancel, () => this.#cancelPress()],
            [Events.click, event => this.#onClick(event)],
        ];
        for (const [name, listener] of listeners)
        {
            root.addEventListener(name, listener, CAPTURE);
        }
        return () =>
        {
            for (const [name, listener] of listeners)
            {
                root.removeEventListener(name, listener, CAPTURE);
            }
        };
    }

    /** Opens at a point with resolved items; `layer` is where the popup is added. */
    Open({
        x,
        y,
        items,
        context,
        layer,
    })
    {
        this.Close();
        this.#context = context;
        this.#returnFocus = this.#doc.activeElement;
        this.#layer = layer || this.#doc.body;
        this.#showPopup({
            items,
            x,
            y,
            altX: x,
        });
        this.#bindOpenListeners();
        enabledEntries(this.#popups[FIRST_LEVEL])[0]?.focus();
    }

    Close()
    {
        if (!this.IsOpen)
        {
            return;
        }
        const hadFocus = this.#popups.some(popup => popup.contains(this.#doc.activeElement));
        for (const popup of this.#popups)
        {
            popup.remove();
        }
        this.#popups = [];
        for (const unbind of this.#unbind)
        {
            unbind();
        }
        this.#unbind = [];
        if (hadFocus && this.#returnFocus?.isConnected)
        {
            this.#returnFocus.focus();
        }
    }

    #onContextMenu(event)
    {
        if (this.#openedByPress)
        {
            event.preventDefault();
            return;
        }
        if (event[KEEP_NATIVE_MODIFIER])
        {
            return;
        }
        const point = pressPoint(event);
        if (this.#openFor(event.target, point.x, point.y))
        {
            event.preventDefault();
        }
    }

    #openFor(target, x, y)
    {
        const spec = this.#resolve({
            target,
            x,
            y,
        });
        if (!spec?.items?.length)
        {
            return false;
        }
        this.Open({
            x,
            y,
            items: spec.items,
            context: spec.context,
            layer: target.closest?.(MenuConfig.layerSelector),
        });
        return true;
    }

    #onPointerDown(event)
    {
        this.#cancelPress();
        if (!Touch.pointerTypes.includes(event.pointerType))
        {
            return;
        }
        const { target, clientX, clientY } = event;
        this.#pressStart = {
            x: clientX,
            y: clientY,
        };
        this.#pressTimer = setTimeout(() =>
        {
            if (this.#openFor(target, clientX, clientY))
            {
                this.#swallowNextClick = true;
                this.#openedByPress = true;
            }
        }, Touch.longPressMs);
    }

    #onPointerMove(event)
    {
        if (!this.#pressTimer)
        {
            return;
        }
        const moved = Math.hypot(
            event.clientX - this.#pressStart.x,
            event.clientY - this.#pressStart.y,
        );
        if (moved > Touch.moveTolerancePx)
        {
            this.#cancelPress();
        }
    }

    #cancelPress()
    {
        clearTimeout(this.#pressTimer);
        this.#pressTimer = 0;
        this.#openedByPress = false;
    }

    #onClick(event)
    {
        if (!this.#swallowNextClick)
        {
            return;
        }
        this.#swallowNextClick = false;
        if (!this.#popups.some(popup => popup.contains(event.target)))
        {
            event.preventDefault();
            event.stopPropagation();
        }
    }

    #bindOpenListeners()
    {
        const view = this.#doc.defaultView;
        const listeners = [
            [this.#doc, Events.pointerDown, event => this.#onOutside(event), CAPTURE],
            [this.#doc, Events.keyDown, event => this.#onKey(event), CAPTURE],
            [this.#doc, Events.scroll, () => this.Close(), CAPTURE],
            [view, Events.resize, () => this.Close(), false],
            [view, Events.blur, () => this.Close(), false],
        ];
        for (const [target, name, listener, capture] of listeners)
        {
            target.addEventListener(name, listener, capture);
            this.#unbind.push(() => target.removeEventListener(name, listener, capture));
        }
    }

    #onOutside(event)
    {
        if (!this.#popups.some(popup => popup.contains(event.target)))
        {
            this.Close();
        }
    }

    #onKey(event)
    {
        if (event.key === Keys.escape || event.key === Keys.tab)
        {
            this.#consume(event);
            this.Close();
            return;
        }
        if (this.#moveWithKey(event))
        {
            this.#consume(event);
        }
    }

    // Nothing behind the menu, such as an undocked editor dialog, may see a key the menu used.
    #consume(event)
    {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
    }

    #activeLevel()
    {
        const level = this.#popups.findIndex(popup => popup.contains(this.#doc.activeElement));
        return level < FIRST_LEVEL
            ? this.#popups.length - 1
            : level;
    }

    #moveWithKey(event)
    {
        const level = this.#activeLevel();
        const entries = enabledEntries(this.#popups[level]);
        const at = entries.indexOf(this.#doc.activeElement);
        const step = {
            [Keys.down]: () => entries[(at + 1) % entries.length],
            [Keys.up]: () => entries[(at - 1 + entries.length) % entries.length],
            [Keys.home]: () => entries[FIRST_LEVEL],
            [Keys.end]: () => entries.at(-1),
        }[event.key];
        if (step)
        {
            step()?.focus();
            return true;
        }
        return this.#moveAcrossLevels(event.key, level);
    }

    #moveAcrossLevels(key, level)
    {
        const active = this.#doc.activeElement;
        if (key === Keys.right && active?.dataset?.submenu !== undefined)
        {
            active.click();
            return true;
        }
        if (key === Keys.left && level > FIRST_LEVEL)
        {
            this.#closeFrom(level);
            return true;
        }
        return false;
    }

    #closeFrom(level)
    {
        const parent = this.#popups[level - 1];
        for (const popup of this.#popups.splice(level))
        {
            popup.remove();
        }
        const open = parent.querySelector(`.${MenuConfig.openClass}`);
        open?.classList.remove(MenuConfig.openClass);
        open?.setAttribute(Aria.expanded, Aria.falsy);
        open?.focus();
    }

    #showPopup({
        items,
        x,
        y,
        altX,
    })
    {
        const level = this.#popups.length;
        const classes = [MenuConfig.menuClass];
        if (level > FIRST_LEVEL)
        {
            classes.push(MenuConfig.submenuClass);
        }
        const popup = element(this.#doc, BLOCK_TAG, classes.join(CLASS_SEPARATOR));
        popup.setAttribute(Aria.role, Aria.menu);
        popup.setAttribute(Aria.orientation, Aria.vertical);
        popup.append(...items.map(item => this.#entry(item, level)));
        this.#layer.append(popup);
        this.#popups.push(popup);
        this.#place(popup, x, y, altX);
        return popup;
    }

    #place(popup, x, y, altX)
    {
        const view = this.#doc.defaultView;
        const margin = Placement.edgeMarginPx;
        const { width, height } = popup.getBoundingClientRect();
        const fitsRight = x + width + margin <= view.innerWidth;
        const left = fitsRight
            ? x
            : Math.max(margin, Math.min(altX - width, view.innerWidth - width - margin));
        const top = Math.max(margin, Math.min(y, view.innerHeight - height - margin));
        popup.style.left = `${left}px`;
        popup.style.top = `${top}px`;
    }

    #entry(item, level)
    {
        if (item.separator)
        {
            const line = element(this.#doc, BLOCK_TAG, MenuConfig.separatorClass);
            line.setAttribute(Aria.role, Aria.separator);
            return line;
        }
        if (item.heading)
        {
            const heading = element(this.#doc, BLOCK_TAG, MenuConfig.headingClass);
            heading.textContent = item.heading;
            return heading;
        }
        return this.#choice(item, level);
    }

    #choice(item, level)
    {
        const entry = element(this.#doc, ENTRY_TAG, MenuConfig.itemClass);
        entry.type = BUTTON_TYPE;
        entry.setAttribute(Aria.role, Aria.menuItem);
        entry.textContent = item.label;
        entry.dataset.itemId = item.id ?? '';
        entry.disabled = item.enabled === false;
        if (item.hint)
        {
            entry.title = item.hint;
        }
        if (item.items)
        {
            this.#markSubmenu(entry, item, level);
            return entry;
        }
        entry.addEventListener(Events.click, () => this.#choose(item));
        entry.addEventListener(Events.pointerEnter, () => this.#closeDeeperThan(level));
        return entry;
    }

    #markSubmenu(entry, item, level)
    {
        entry.classList.add(MenuConfig.hasSubmenuClass);
        entry.dataset.submenu = '';
        entry.setAttribute(Aria.popup, Aria.menu);
        entry.setAttribute(Aria.expanded, Aria.falsy);
        const caret = element(this.#doc, SPAN_TAG, MenuConfig.caretClass);
        caret.textContent = MenuConfig.caret;
        entry.append(caret);
        const open = () => this.#openSubmenu(entry, item, level);
        entry.addEventListener(Events.click, open);
        entry.addEventListener(Events.pointerEnter, () => !entry.disabled && open());
    }

    #closeDeeperThan(level)
    {
        if (this.#popups.length > level + 1)
        {
            this.#closeFrom(level + 1);
        }
    }

    #openSubmenu(entry, item, level)
    {
        const alreadyOpen = entry.classList.contains(MenuConfig.openClass);
        if (alreadyOpen && this.#popups.length > level + 1)
        {
            return;
        }
        this.#closeDeeperThan(level);
        entry.classList.add(MenuConfig.openClass);
        entry.setAttribute(Aria.expanded, Aria.truthy);
        const box = entry.getBoundingClientRect();
        const popup = this.#showPopup({
            items: item.items,
            x: box.right + Placement.submenuGapPx,
            y: box.top,
            altX: box.left - Placement.submenuGapPx,
        });
        enabledEntries(popup)[0]?.focus();
    }

    #choose(item)
    {
        const context = this.#context;
        this.Close();
        this.#run(item.action, item.args || {}, context);
    }
}
