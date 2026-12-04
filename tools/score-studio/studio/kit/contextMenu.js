// Shared context menu: opens on right-click or touch long-press, handles arrow keys and submenus.
// The caller resolves a press into items; the menu never knows what actions do.
import config from './contextMenu.json' with { type: 'json' };

const {
    menu: MenuConfig,
    events: Events,
    attributes: Aria,
    keys: Keys,
    touch: Touch,
    scroll: Scroll,
    placement: Placement,
    keepNativeModifier: KEEP_NATIVE_MODIFIER,
    icon: Icon,
} = config;
const ENTRY_TAG = 'button';
const BLOCK_TAG = 'div';
const SPAN_TAG = 'span';
const BUTTON_TYPE = 'button';
const FIRST_LEVEL = 0;
const CAPTURE = true;
const CLASS_SEPARATOR = ' ';

function element(
    doc,
    tag,
    className,
)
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
            left: event.clientX,
            top: event.clientY,
        };
    }
    const box = event.target.getBoundingClientRect();
    return {
        left: box.left,
        top: box.bottom,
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
    #rightEdge = null;
    #openedAt = 0;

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
            root.addEventListener(
                name,
                listener,
                CAPTURE,
            );
        }
        return () =>
        {
            for (const [name, listener] of listeners)
            {
                root.removeEventListener(
                    name,
                    listener,
                    CAPTURE,
                );
            }
        };
    }

    /** Opens at a point with resolved items; `layer` is where the popup is added. */
    Open({
        x: left,
        y: top,
        items,
        context,
        layer,
        rightEdge = null,
    })
    {
        this.Close();
        this.#openedAt = Date.now();
        this.#rightEdge = rightEdge;
        this.#context = context;
        this.#returnFocus = this.#doc.activeElement;
        this.#layer = layer || this.#doc.body;
        this.#showPopup({
            items,
            left,
            top,
            altLeft: left,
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
            this.#openedByPress = false;
            event.preventDefault();
            event.stopPropagation();
            return;
        }
        if (event[KEEP_NATIVE_MODIFIER])
        {
            return;
        }
        const point = pressPoint(event);
        const opened = this.#openFor(
            event.target,
            point.left,
            point.top,
        );
        if (opened)
        {
            event.preventDefault();
            event.stopPropagation();
        }
    }

    #openFor(
        target,
        left,
        top,
    )
    {
        const spec = this.#resolve({
            target,
            x: left,
            y: top,
        });
        if (!spec?.items?.length)
        {
            return false;
        }
        this.Open({
            x: left,
            y: top,
            items: spec.items,
            context: spec.context,
            layer: target.closest?.(MenuConfig.layerSelector),
        });
        return true;
    }

    #onPointerDown(event)
    {
        this.#cancelPress();
        this.#openedByPress = false;
        if (!Touch.pointerTypes.includes(event.pointerType))
        {
            return;
        }
        const {
            target,
            clientX,
            clientY,
        } = event;
        this.#pressStart = {
            left: clientX,
            top: clientY,
        };
        this.#pressTimer = setTimeout(() =>
        {
            const opened = this.#openFor(
                target,
                clientX,
                clientY,
            );
            if (opened)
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
            event.clientX - this.#pressStart.left,
            event.clientY - this.#pressStart.top,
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
            {
                target: this.#doc,
                name: Events.pointerDown,
                listener: event => this.#onOutside(event),
                capture: CAPTURE,
            },
            {
                target: this.#doc,
                name: Events.keyDown,
                listener: event => this.#onKey(event),
                capture: CAPTURE,
            },
            {
                target: this.#doc,
                name: Events.scroll,
                listener: () => this.#onScroll(),
                capture: CAPTURE,
            },
            {
                target: view,
                name: Events.resize,
                listener: () => this.Close(),
                capture: false,
            },
            {
                target: view,
                name: Events.blur,
                listener: () => this.Close(),
                capture: false,
            },
        ];
        for (const entry of listeners)
        {
            entry.target.addEventListener(
                entry.name,
                entry.listener,
                entry.capture,
            );
            this.#unbind.push(() => entry.target.removeEventListener(
                entry.name,
                entry.listener,
                entry.capture,
            ));
        }
    }

    // A scroll caused by the press itself (the gallery settling on the pressed tile) must not
    // close the menu that press opened.
    #onScroll()
    {
        if (Date.now() - this.#openedAt >= Scroll.graceMs)
        {
            this.Close();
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
        left,
        top,
        altLeft,
    })
    {
        const level = this.#popups.length;
        const classes = [MenuConfig.menuClass];
        if (level > FIRST_LEVEL)
        {
            classes.push(MenuConfig.submenuClass);
        }
        const popup = element(
            this.#doc,
            BLOCK_TAG,
            classes.join(CLASS_SEPARATOR),
        );
        popup.setAttribute(Aria.role, Aria.menu);
        popup.setAttribute(Aria.orientation, Aria.vertical);
        popup.append(...items.map(item => this.#entry(item, level)));
        this.#layer.append(popup);
        this.#popups.push(popup);
        this.#place(
            popup,
            left,
            top,
            altLeft,
        );
        return popup;
    }

    #place(
        popup,
        anchorLeft,
        anchorTop,
        altLeft,
    )
    {
        const view = this.#doc.defaultView;
        const margin = Placement.edgeMarginPx;
        const { width, height } = popup.getBoundingClientRect();
        const room = view.innerWidth - width - margin;
        const clamp = value => Math.max(margin, Math.min(value, room));
        const fitsRight = anchorLeft + width + margin <= view.innerWidth;
        const isFlush = this.#rightEdge !== null && popup === this.#popups[FIRST_LEVEL];
        let left = fitsRight
            ? anchorLeft
            : clamp(altLeft - width);
        if (isFlush)
        {
            left = clamp(this.#rightEdge - width);
        }
        const top = Math.max(margin, Math.min(anchorTop, view.innerHeight - height - margin));
        popup.style.left = `${left}px`;
        popup.style.top = `${top}px`;
    }

    #entry(item, level)
    {
        if (item.separator)
        {
            const line = element(
                this.#doc,
                BLOCK_TAG,
                MenuConfig.separatorClass,
            );
            line.setAttribute(Aria.role, Aria.separator);
            return line;
        }
        if (item.heading)
        {
            const heading = element(
                this.#doc,
                BLOCK_TAG,
                MenuConfig.headingClass,
            );
            heading.textContent = item.heading;
            return heading;
        }
        return this.#choice(item, level);
    }

    #choice(item, level)
    {
        const entry = element(
            this.#doc,
            ENTRY_TAG,
            MenuConfig.itemClass,
        );
        entry.type = BUTTON_TYPE;
        entry.setAttribute(Aria.role, Aria.menuItem);
        this.#fillChoice(entry, item);
        entry.dataset.itemId = item.id ?? '';
        entry.disabled = item.enabled === false;
        if (item.hint)
        {
            entry.title = item.hint;
        }
        if (item.items)
        {
            this.#markSubmenu(
                entry,
                item,
                level,
            );
            return entry;
        }
        entry.addEventListener(Events.click, () => this.#choose(item));
        entry.addEventListener(Events.pointerEnter, () => this.#closeDeeperThan(level));
        return entry;
    }

    // Plain items stay one text node; an icon or shortcut hint adds its own parts.
    #fillChoice(entry, item)
    {
        entry.classList.toggle(MenuConfig.dangerClass, Boolean(item.danger));
        if (!item.iconPath && !item.shortcut)
        {
            entry.textContent = item.label;
            return;
        }
        if (item.iconPath)
        {
            entry.append(this.#icon(item.iconPath));
        }
        const label = element(this.#doc, SPAN_TAG, MenuConfig.labelClass);
        label.textContent = item.label;
        entry.append(label);
        if (item.shortcut)
        {
            const hint = element(this.#doc, SPAN_TAG, MenuConfig.shortcutClass);
            hint.textContent = item.shortcut;
            entry.append(hint);
        }
    }

    #icon(pathData)
    {
        const svg = this.#doc.createElementNS(Icon.namespace, Icon.svgTag);
        svg.setAttribute(Icon.viewBoxAttribute, Icon.viewBox);
        svg.setAttribute(Icon.classAttribute, MenuConfig.iconClass);
        const path = this.#doc.createElementNS(Icon.namespace, Icon.pathTag);
        path.setAttribute(Icon.pathAttribute, pathData);
        svg.append(path);
        return svg;
    }

    #markSubmenu(
        entry,
        item,
        level,
    )
    {
        entry.classList.add(MenuConfig.hasSubmenuClass);
        entry.dataset.submenu = '';
        entry.setAttribute(Aria.popup, Aria.menu);
        entry.setAttribute(Aria.expanded, Aria.falsy);
        const caret = element(
            this.#doc,
            SPAN_TAG,
            MenuConfig.caretClass,
        );
        caret.textContent = MenuConfig.caret;
        entry.append(caret);
        const open = () => this.#openSubmenu(
            entry,
            item,
            level,
        );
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

    #openSubmenu(
        entry,
        item,
        level,
    )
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
            left: box.right + Placement.submenuGapPx,
            top: box.top,
            altLeft: box.left - Placement.submenuGapPx,
        });
        enabledEntries(popup)[0]?.focus();
    }

    #choose(item)
    {
        const context = this.#context;
        this.Close();
        this.#run(
            item.action,
            item.args || {},
            context,
        );
    }
}
