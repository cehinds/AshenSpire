// The gallery toolbar's "more" button: the card actions (New card, Rebalance, active deck) sit in
// a popover under it, so the row keeps the mockup's few icons. The nodes keep their ids and hooks.
import toolbarConfig from './galleryToolbar.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import { DomEvent, KeyName } from './kit/dom.js';

const {
    dom,
    more,
} = toolbarConfig;

function node(tag, className)
{
    const created = document.createElement(tag);
    created.classList.add(...className.split(dom.classSeparator));
    return created;
}

function buildButton()
{
    const button = node(dom.button, more.buttonClass);
    button.type = dom.buttonType;
    button.textContent = StudioText(more.glyphKey);
    const title = StudioText(more.titleKey);
    button.setAttribute(dom.titleAttribute, title);
    button.setAttribute(dom.ariaLabel, title);
    button.setAttribute(dom.ariaHasPopup, dom.menuPopup);
    return button;
}

function keepsOpen(target)
{
    return Boolean(target.closest(more.keepOpenSelector));
}

/** Wraps the actions node in a popover opened by a "more" icon button; returns the wrapper. */
export function BuildActionsMenu(actions)
{
    const wrap = node(dom.div, more.wrapClass);
    const button = buildButton();
    const panel = node(dom.div, more.panelClass);
    panel.hidden = true;
    panel.append(actions);
    wrap.append(
        button,
        panel,
    );
    const setOpen = (isOpen) =>
    {
        panel.hidden = !isOpen;
        button.classList.toggle(more.openClass, isOpen);
        button.setAttribute(dom.ariaExpanded, String(isOpen));
    };
    button.addEventListener(DomEvent.Click, () => setOpen(panel.hidden));
    panel.addEventListener(DomEvent.Click, (event) =>
    {
        if (event.target.closest(more.pressableSelector) && !keepsOpen(event.target))
        {
            setOpen(false);
        }
    });
    document.addEventListener(dom.pointerDown, (event) =>
    {
        if (!panel.hidden && !wrap.contains(event.target))
        {
            setOpen(false);
        }
    });
    wrap.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Escape)
        {
            setOpen(false);
            button.focus();
        }
    });
    return wrap;
}
