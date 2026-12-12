// The Visual-Studio-style dropdown behind the topbar's branch and run controls and the dock
// kit's "Dock to" menu: open and close, one open at a time, Escape, outside press and arrows.
import { DismissGroup, SurfaceKinds } from './floatingSurface.js';
import menuConfig from './vsMenu.json' with { type: 'json' };
import { On, DomEvent } from './dom.js';

const {
    attributes: Attribute,
    keys: Keys,
    values: Values,
} = menuConfig;
const FIRST = 0;
const STEP = 1;

let openMenu = null;

function stepFocus(menuElement, direction)
{
    const focusable = [...menuElement.querySelectorAll(menuConfig.focusSelector)];
    if (!focusable.length)
    {
        return;
    }
    const index = focusable.indexOf(document.activeElement);
    const next = (index + direction + focusable.length) % focusable.length;
    focusable[next].focus();
}

export class VsMenu
{
    /** `root` holds the triggers and the menu; `menu` is the hidden panel. */
    constructor({
        root,
        menu,
        triggers,
        onOpen = null,
    })
    {
        this.root = root;
        this.menu = menu;
        this.triggers = triggers;
        this.onOpen = onOpen;
        this.menu.hidden = true;
        triggers.forEach(trigger => On(
            trigger,
            DomEvent.Click,
            event => this.#toggleFrom(event),
        ));
        On(document, DomEvent.PointerDown, event => this.#closeOnOutside(event));
        On(this.root, DomEvent.KeyDown, event => this.#handleKey(event));
    }

    get IsOpen()
    {
        return !this.menu.hidden;
    }

    Open()
    {
        if (openMenu && openMenu !== this)
        {
            openMenu.Close();
        }
        this.onOpen?.();
        this.releaseLeave?.();
        this.releaseLeave = DismissGroup(SurfaceKinds.menu, () => this.Close()).Bind(this.root);
        this.menu.hidden = false;
        openMenu = this;
        this.#markTriggers(Values.true);
    }

    Close()
    {
        this.releaseLeave?.();
        this.releaseLeave = null;
        this.menu.hidden = true;
        if (openMenu === this)
        {
            openMenu = null;
        }
        this.#markTriggers(Values.false);
    }

    #markTriggers(expanded)
    {
        this.triggers.forEach(trigger => trigger.setAttribute(Attribute.ariaExpanded, expanded));
    }

    #toggleFrom(event)
    {
        event.stopPropagation();
        if (this.IsOpen)
        {
            this.Close();
            return;
        }
        this.Open();
        stepFocus(this.menu, STEP);
    }

    #closeOnOutside(event)
    {
        if (this.IsOpen && !this.root.contains(event.target))
        {
            this.Close();
        }
    }

    #handleKey(event)
    {
        if (!this.IsOpen)
        {
            return;
        }
        if (event.key === Keys.escape)
        {
            event.stopPropagation();
            this.Close();
            this.triggers[FIRST].focus();
            return;
        }
        const direction = event.key === Keys.arrowDown
            ? STEP
            : -STEP;
        if (event.key === Keys.arrowDown || event.key === Keys.arrowUp)
        {
            event.preventDefault();
            stepFocus(this.menu, direction);
        }
    }
}
