// Draws the pane header's icon strip from paneActionModel rows. A menu control builds its items
// from fresh facts each time it opens; choosing one runs run(action, args).
import { StudioText } from '../studioText.js';
import {
    PaneMenuItems,
    PaneStripRows,
} from './paneActionModel.js';
import {
    KeyName,
    DomEvent,
    DomTag,
    InputType,
    DomAttr,
} from './kit/dom.js';
import { FillConfigTemplate } from './kit/studioConfig.js';
import stripConfig from './paneActionStrip.json' with { type: 'json' };

const Role = stripConfig.roles;
const FLAG = stripConfig.flags;
const MENU_KIND = stripConfig.menuKind;
const ESCAPE_KEY = KeyName.Escape;

export class PaneStrip
{
    #doc;
    #strip;
    #table;
    #getFacts;
    #run;
    #openMenu = null;

    constructor({
        doc,
        strip,
        table,
        getFacts,
        run,
    })
    {
        this.#doc = doc;
        this.#strip = strip;
        this.#table = table;
        this.#getFacts = getFacts;
        this.#run = run;
        strip.setAttribute(DomAttr.role, Role.toolbar);
        strip.setAttribute(DomAttr.ariaLabel, StudioText(table.strip.labelKey));
        doc.addEventListener(DomEvent.PointerDown, event => this.#outside(event));
        strip.addEventListener(DomEvent.KeyDown, event => this.#key(event));
    }

    #outside(event)
    {
        if (this.#openMenu && !this.#strip.contains(event.target))
        {
            this.#closeMenu();
        }
    }

    #key(event)
    {
        if (event.key !== ESCAPE_KEY || !this.#openMenu)
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        this.#closeMenu();
    }

    #closeMenu()
    {
        if (!this.#openMenu)
        {
            return;
        }
        const { popup, trigger } = this.#openMenu;
        popup.hidden = true;
        trigger.setAttribute(DomAttr.ariaExpanded, FLAG.off);
        this.#openMenu = null;
    }

    #element(tag, className)
    {
        const node = this.#doc.createElement(tag);
        node.className = className;
        return node;
    }

    #renderTrigger(row)
    {
        const classes = this.#table.strip;
        const trigger = this.#element(DomTag.Button, classes.buttonClass);
        trigger.type = InputType.button;
        trigger.id = `${classes.idPrefix}${row.id}`;
        trigger.textContent = row.caret
            ? `${row.glyph}${classes.menuCaret}`
            : row.glyph;
        trigger.title = row.title;
        trigger.setAttribute(DomAttr.ariaLabel, row.title);
        trigger.disabled = !row.enabled;
        trigger.classList.toggle(classes.litClass, row.lit);
        return trigger;
    }

    #renderItem(item)
    {
        const classes = this.#table.strip;
        if (item.separator)
        {
            const line = this.#element(DomTag.Div, classes.separatorClass);
            line.setAttribute(DomAttr.role, Role.separator);
            return line;
        }
        if (item.heading)
        {
            const heading = this.#element(DomTag.Div, classes.headingClass);
            heading.textContent = item.heading;
            return heading;
        }
        const entry = this.#element(DomTag.Button, classes.menuItemClass);
        entry.type = InputType.button;
        entry.setAttribute(DomAttr.role, Role.menuItem);
        entry.textContent = item.label;
        entry.dataset.paneAction = item.action || '';
        entry.dataset.paneItem = item.id;
        if (item.shortcut)
        {
            const keys = this.#element(DomTag.Span, classes.shortcutClass);
            keys.textContent = item.shortcut;
            entry.append(keys);
        }
        entry.disabled = !item.enabled;
        if (item.hint)
        {
            entry.title = item.hint;
        }
        entry.addEventListener(DomEvent.Click, () =>
        {
            this.#closeMenu();
            this.#run(item.action, item.args);
        });
        return entry;
    }

    #openPopup(row, trigger, popup)
    {
        const items = PaneMenuItems(this.#table, row.menu, this.#getFacts());
        popup.replaceChildren(...items.map(item => this.#renderItem(item)));
        popup.hidden = false;
        trigger.setAttribute(DomAttr.ariaExpanded, FLAG.on);
        this.#openMenu = {
            popup,
            trigger,
            row,
        };
    }

    #renderMenu(row)
    {
        const classes = this.#table.strip;
        const wrap = this.#element(DomTag.Div, classes.wrapClass);
        const trigger = this.#renderTrigger(row);
        const popup = this.#element(DomTag.Div, classes.menuClass);
        popup.setAttribute(DomAttr.role, Role.menu);
        popup.hidden = true;
        trigger.setAttribute(DomAttr.ariaHasPopup, Role.menu);
        trigger.setAttribute(DomAttr.ariaExpanded, FLAG.off);
        trigger.addEventListener(DomEvent.Click, () =>
        {
            const wasOpen = this.#openMenu?.popup === popup;
            this.#closeMenu();
            if (!wasOpen)
            {
                this.#openPopup(row, trigger, popup);
            }
        });
        wrap.append(trigger, popup);
        return wrap;
    }

    #renderButton(row)
    {
        const trigger = this.#renderTrigger(row);
        trigger.addEventListener(DomEvent.Click, () => this.#run(row.action, {}));
        return trigger;
    }

    /** Redraws every control from the current facts. */
    render()
    {
        const reopenId = this.#openMenu?.row.id;
        this.#openMenu = null;
        const rows = PaneStripRows(this.#table, this.#getFacts());
        this.#strip.replaceChildren(...rows.map(row => row.kind === MENU_KIND
            ? this.#renderMenu(row)
            : this.#renderButton(row)
        ));
        if (reopenId)
        {
            const triggerId = `${this.#table.strip.idPrefix}${reopenId}`;
            const selector = FillConfigTemplate(
                stripConfig.triggerSelectorTemplate,
                { triggerId },
            );
            this.#strip.querySelector(selector)?.click();
        }
    }
}
