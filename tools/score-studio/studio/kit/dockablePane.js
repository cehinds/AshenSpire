// A Visual-Studio-style dockable pane: one DOM node that moves between a split inside a host
// column, the left, the right, a bottom drawer and a floating window. Dragging its title shows
// ghost drop zones; splitters resize every docked mode; the layout is kept in this browser.
import dockConfig from './dockablePane.json' with { type: 'json' };
import {
    ClampSize,
    HitTestZone,
    NormalizeLayout,
    ZoneGhostRect,
} from './dockGeometry.js';
import { BeginPointerDrag } from './pointerDrag.js';
import { DockSplitter } from './dockSplitter.js';
import { VsMenu } from './vsMenu.js';
import {
    RenderMenuHead,
    RenderMenuItem,
} from './vsMenuParts.js';
import { Render } from '../../dialogKit.js';
import {
    ReadStoredJson,
    WriteStoredJson,
} from '../studioEnv.js';

const {
    attributes: Attribute,
    classes: Classes,
    css: Css,
    cssVariables: CssVariable,
    events: Events,
    keys: Keys,
    layoutKeys: LayoutKey,
    tags: Tags,
    values: Values,
} = dockConfig;
const Mode = Object.fromEntries(dockConfig.modes.map(mode => [mode, mode]));
const ISOLATED_PIXELS = 1;

function sizeText(mode, size)
{
    const bounds = dockConfig.sizes[mode];
    return bounds.unit === dockConfig.fractionUnit
        ? String(size * Css.fractionPercent) + Css.percent
        : String(size) + Css.px;
}

function renderGrip(text)
{
    const grip = Render({
        tag: Tags.grip,
        type: Values.buttonType,
        className: Classes.grip,
        textContent: text.grip,
        title: text.gripTip,
    });
    grip.setAttribute(Attribute.ariaLabel, text.gripTip);
    grip.setAttribute(Attribute.ariaHasPopup, Values.menuPopup);
    grip.setAttribute(Attribute.ariaExpanded, Values.false);
    return grip;
}

export class DockablePane
{
    /** options: { text, content, splitColumn(): Element|null, onModeChange(mode) } */
    constructor(options)
    {
        this.options = options;
        this.text = options.text;
        this.layout = NormalizeLayout(ReadStoredJson(dockConfig.storageName, null));
        this.splitter = new DockSplitter(this.#splitterHost(), this.text.splitterTip);
        this.#buildPane();
        this.#buildGhost();
        this.escapeListener = event => this.#closeFloatingOnEscape(event);
        document.addEventListener(Events.keyDown, this.escapeListener);
    }

    get Element()
    {
        return this.pane;
    }

    get Mode()
    {
        return this.layout[LayoutKey.mode];
    }

    /** Puts the pane where the stored layout says; call once the page is built. */
    Mount()
    {
        document.addEventListener(Events.keyDown, this.escapeListener);
        if (this.options.content.parentNode !== this.body)
        {
            this.body.append(this.options.content);
        }
        this.#mount();
    }

    SetMode(mode)
    {
        if (!dockConfig.modes.includes(mode))
        {
            return;
        }
        const previous = this.Mode;
        if (previous !== Mode.floating)
        {
            this.layout[LayoutKey.lastDocked] = previous;
        }
        this.layout[LayoutKey.mode] = mode;
        this.#mount();
        this.#save();
        this.options.onModeChange?.(mode);
    }

    #workspace()
    {
        return document.querySelector(dockConfig.dom.workspaceSelector);
    }

    #splitterHost()
    {
        return {
            measure: mode => this.#measureRect(mode),
            current: mode => this.layout[LayoutKey.sizes][mode],
            apply: (mode, size) => this.#applySize(mode, size),
            commit: (mode, size) => this.#commitSize(mode, size),
            reset: mode => this.#commitSize(mode, dockConfig.sizes[mode].default),
        };
    }

    #measureRect(mode)
    {
        if (mode === Mode.splitBottom)
        {
            return this.#splitRect();
        }
        return mode === Mode.bottomDrawer
            ? document.documentElement.getBoundingClientRect()
            : this.#workspace().getBoundingClientRect();
    }

    // The split shares the space under the host's header: from its content top to its bottom.
    #splitRect()
    {
        const column = this.options.splitColumn();
        const content = column.querySelector(dockConfig.dom.splitContentSelector);
        const top = (content || column).getBoundingClientRect().top;
        const bottom = column.getBoundingClientRect().bottom;
        return {
            top,
            bottom,
            height: bottom - top,
        };
    }

    #applySize(mode, size)
    {
        const clamped = ClampSize(size, dockConfig.sizes[mode]);
        this.pane.style.setProperty(CssVariable.size, sizeText(mode, clamped));
        this.pane.style.setProperty(CssVariable.grow, String(clamped));
    }

    #commitSize(mode, size)
    {
        const clamped = ClampSize(size, dockConfig.sizes[mode]);
        this.layout[LayoutKey.sizes][mode] = clamped;
        this.#applySize(mode, clamped);
        this.splitter.Refresh();
        this.#save();
    }

    #save()
    {
        WriteStoredJson(dockConfig.storageName, this.layout);
    }

    #buildPane()
    {
        const grip = renderGrip(this.text);
        const menu = Render({
            tag: Tags.menu,
            className: Classes.menu,
        });
        const gripWrap = Render(
            {
                tag: Tags.block,
                className: Classes.titleWrap,
            },
            [
                grip,
                menu,
                Render({
                    tag: Tags.title,
                    className: Classes.title,
                    textContent: this.text.title,
                }),
            ],
        );
        this.closeButton = this.#renderClose();
        this.head = Render(
            {
                tag: Tags.head,
                className: Classes.head,
                title: this.text.headTip,
            },
            [
                gripWrap,
                this.closeButton,
            ],
        );
        this.body = Render(
            {
                tag: Tags.block,
                className: Classes.body,
            },
            [this.options.content],
        );
        this.pane = Render(
            {
                tag: Tags.pane,
                className: Classes.pane,
                id: this.options.id,
            },
            [
                this.head,
                this.body,
            ],
        );
        this.pane.setAttribute(Attribute.ariaLabel, this.text.title);
        this.menuController = new VsMenu({
            root: gripWrap,
            menu,
            triggers: [grip],
            onOpen: () => this.#renderMenu(menu),
        });
        this.head.addEventListener(Events.pointerDown, event => this.#startTitleDrag(event));
    }

    #renderClose()
    {
        const close = Render({
            tag: Tags.close,
            type: Values.buttonType,
            className: Classes.close,
            textContent: this.text.closeGlyph,
            title: this.text.closeTip,
            hidden: true,
        });
        close.setAttribute(Attribute.ariaLabel, this.text.closeTip);
        close.addEventListener(Events.click, () => this.#closeFloating());
        return close;
    }

    #renderMenu(menu)
    {
        const items = dockConfig.modes.map(mode => RenderMenuItem({
            label: this.text.modes[mode],
            selected: mode === this.Mode,
            onPick: () =>
            {
                this.menuController.Close();
                this.SetMode(mode);
            },
        }));
        menu.replaceChildren(RenderMenuHead(this.text.menuHead), ...items);
    }

    #buildGhost()
    {
        this.ghost = Render({
            tag: Tags.ghost,
            className: Classes.ghost,
            hidden: true,
        });
        document.body.append(this.ghost);
    }

    #startTitleDrag(event)
    {
        if (event.target.closest(dockConfig.dom.noDragSelector))
        {
            return;
        }
        BeginPointerDrag({
            event,
            thresholdPx: dockConfig.dragThresholdPx,
            onMove: point => this.#showGhost(point),
            onCommit: (point) =>
            {
                this.ghost.hidden = true;
                this.SetMode(this.#zoneAt(point));
            },
            onCancel: () =>
            {
                this.ghost.hidden = true;
            },
        });
    }

    #workspaceRect()
    {
        const rect = this.#workspace().getBoundingClientRect();
        return {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
        };
    }

    #zoneAt(point)
    {
        return HitTestZone(point, this.#workspaceRect());
    }

    #showGhost(point)
    {
        const zone = this.#zoneAt(point);
        const rect = ZoneGhostRect(zone, this.#workspaceRect());
        this.ghost.hidden = false;
        this.ghost.textContent = this.text.zones[zone];
        for (const [side, value] of Object.entries(rect))
        {
            this.ghost.style[side] = String(value) + Css.px;
        }
    }

    #unmount()
    {
        this.splitter.element.remove();
        this.floatShell?.remove();
        this.backdrop?.remove();
        this.floatShell = null;
        this.backdrop = null;
        this.resizeObserver?.disconnect();
        document.body.classList.remove(dockConfig.dom.bodyClassFloating);
    }

    #effectiveMode()
    {
        const hasColumn = Boolean(this.options.splitColumn?.());
        return this.Mode === Mode.splitBottom && !hasColumn
            ? dockConfig.splitFallbackMode
            : this.Mode;
    }

    #mount()
    {
        this.#unmount();
        const mode = this.#effectiveMode();
        this.pane.setAttribute(Attribute.mode, this.Mode);
        this.closeButton.hidden = mode !== Mode.floating;
        if (mode === Mode.floating)
        {
            this.#mountFloating();
            return;
        }
        this.splitter.Configure(mode);
        this.#applySize(mode, this.layout[LayoutKey.sizes][mode]);
        this.#mountDocked(mode);
    }

    #mountDocked(mode)
    {
        const workspace = this.#workspace();
        const pieces = [
            this.splitter.element,
            this.pane,
        ];
        if (mode === Mode.splitBottom)
        {
            this.options.splitColumn().append(...pieces);
        }
        else if (mode === Mode.dockLeft)
        {
            workspace.prepend(...pieces.reverse());
        }
        else if (mode === Mode.fullRight)
        {
            workspace.append(...pieces);
        }
        else
        {
            workspace.after(...pieces);
        }
    }

    #mountFloating()
    {
        const sizes = this.layout[LayoutKey.sizes];
        this.backdrop = Render({
            tag: Tags.backdrop,
            className: Classes.backdrop,
        });
        this.floatShell = Render(
            {
                tag: Tags.float,
                className: Classes.float,
            },
            [this.pane],
        );
        this.floatShell.setAttribute(Attribute.role, dockConfig.roles.dialog);
        this.floatShell.setAttribute(Attribute.ariaModal, Values.modalOff);
        this.floatShell.setAttribute(Attribute.ariaLabel, this.text.title);
        this.floatShell.style.setProperty(
            CssVariable.floatWidth,
            sizeText(dockConfig.floatingWidthKey, sizes[dockConfig.floatingWidthKey]),
        );
        this.floatShell.style.setProperty(
            CssVariable.floatHeight,
            sizeText(dockConfig.floatingHeightKey, sizes[dockConfig.floatingHeightKey]),
        );
        this.backdrop.addEventListener(Events.click, () => this.#closeFloating());
        document.body.append(this.backdrop, this.floatShell);
        document.body.classList.add(dockConfig.dom.bodyClassFloating);
        this.#observeFloatingSize();
    }

    #observeFloatingSize()
    {
        this.resizeObserver = new ResizeObserver(() =>
        {
            const box = this.floatShell.getBoundingClientRect();
            this.#storeFloatingSize(dockConfig.floatingWidthKey, box.width);
            this.#storeFloatingSize(dockConfig.floatingHeightKey, box.height);
        });
        this.resizeObserver.observe(this.floatShell);
    }

    #storeFloatingSize(key, measured)
    {
        const clamped = ClampSize(Math.round(measured), dockConfig.sizes[key]);
        if (measured > ISOLATED_PIXELS && clamped !== this.layout[LayoutKey.sizes][key])
        {
            this.layout[LayoutKey.sizes][key] = clamped;
            this.#save();
        }
    }

    #closeFloating()
    {
        if (this.Mode === Mode.floating)
        {
            this.SetMode(this.layout[LayoutKey.lastDocked]);
        }
    }

    #closeFloatingOnEscape(event)
    {
        const isEscape = event.key === Keys.escape;
        if (isEscape && !event.defaultPrevented && this.Mode === Mode.floating)
        {
            this.#closeFloating();
        }
    }

    /** Takes the pane out of the page, for a host that shows it somewhere else. */
    Detach()
    {
        document.removeEventListener(Events.keyDown, this.escapeListener);
        this.#unmount();
        this.pane.remove();
    }

    /** Brings the pane into view and focuses its first control. */
    Reveal()
    {
        const first = this.pane.querySelector(dockConfig.dom.focusSelector);
        first?.focus();
    }
}
